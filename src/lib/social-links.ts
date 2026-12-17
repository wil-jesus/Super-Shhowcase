export type SocialPlatform = "youtube" | "instagram" | "whatsapp" | "website" | "spotify";

type SocialUrlResult =
  | { valid: true; url: string | null }
  | { valid: false };

function isDomainOrSubdomain(hostname: string, domain: string) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function normalizeSocialUrl(value: unknown, platform: SocialPlatform): SocialUrlResult {
  if (value === null || (typeof value === "string" && value.trim() === "")) {
    return { valid: true, url: null };
  }
  if (typeof value !== "string") return { valid: false };

  const rawUrl = value.trim();
  const withProtocol = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    return { valid: false };
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.port
  ) {
    return { valid: false };
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");

  if (platform === "whatsapp") {
    // Aceita wa.me/<número> ou api.whatsapp.com/send?phone=<número>.
    // Números inválidos (letras, curto demais) são rejeitados.
    const phone =
      hostname === "wa.me"
        ? url.pathname.split("/").filter(Boolean)[0]
        : isDomainOrSubdomain(hostname, "whatsapp.com")
          ? url.searchParams.get("phone")
          : null;
    if (!phone || !/^\+?\d{10,15}$/.test(phone)) return { valid: false };
    return { valid: true, url: `https://wa.me/${phone.replace(/^\+/, "")}` };
  }

  if (platform === "website") {
    // Qualquer site https válido (sem credenciais, sem porta).
    return { valid: true, url: url.toString() };
  }

  if (platform === "spotify") {
    if (!isDomainOrSubdomain(hostname, "spotify.com")) return { valid: false };
    return { valid: true, url: url.toString() };
  }

  const youtubeDomain = isDomainOrSubdomain(hostname, "youtube.com");
  if (platform === "youtube") {
    if (!youtubeDomain && hostname !== "youtu.be") return { valid: false };

    if (hostname === "youtu.be") {
      const videoId = url.pathname.split("/").filter(Boolean)[0];
      if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return { valid: false };
      return { valid: true, url: `https://www.youtube.com/embed/${videoId}` };
    }

    if (url.pathname === "/watch") {
      const videoId = url.searchParams.get("v");
      if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return { valid: false };
      return { valid: true, url: `https://www.youtube.com/embed/${videoId}` };
    }
  } else if (!isDomainOrSubdomain(hostname, "instagram.com")) {
    return { valid: false };
  }

  url.protocol = "https:";
  url.hostname = hostname;
  url.hash = "";
  return { valid: true, url: url.toString() };
}
