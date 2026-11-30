export type SocialPlatform = "youtube" | "instagram";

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
