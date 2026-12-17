import { normalizeSocialUrl } from "@/lib/social-links";

describe("normalizeSocialUrl", () => {
  it("converts YouTube watch and short links into embed URLs", () => {
    expect(
      normalizeSocialUrl("https://www.youtube.com/watch?v=abcdefghijk", "youtube")
    ).toEqual({ valid: true, url: "https://www.youtube.com/embed/abcdefghijk" });
    expect(normalizeSocialUrl("youtu.be/abcdefghijk", "youtube")).toEqual({
      valid: true,
      url: "https://www.youtube.com/embed/abcdefghijk",
    });
  });

  it("normalizes Instagram URLs to HTTPS", () => {
    expect(normalizeSocialUrl("http://instagram.com/artist", "instagram")).toEqual({
      valid: true,
      url: "https://instagram.com/artist",
    });
  });

  it("rejects unrelated domains and malformed video identifiers", () => {
    expect(normalizeSocialUrl("https://youtube.com.evil.example/watch?v=abcdefghijk", "youtube"))
      .toEqual({ valid: false });
    expect(normalizeSocialUrl("https://youtube.com/watch?v=short", "youtube"))
      .toEqual({ valid: false });
    expect(normalizeSocialUrl("javascript:alert(1)", "instagram")).toEqual({ valid: false });
  });

  it("allows clearing an optional URL", () => {
    expect(normalizeSocialUrl("  ", "youtube")).toEqual({ valid: true, url: null });
  });

  it("normalizes WhatsApp numbers into wa.me links and rejects invalid ones", () => {
    expect(normalizeSocialUrl("wa.me/5521999999999", "whatsapp")).toEqual({
      valid: true,
      url: "https://wa.me/5521999999999",
    });
    expect(
      normalizeSocialUrl("https://api.whatsapp.com/send?phone=5521999999999", "whatsapp"),
    ).toEqual({ valid: true, url: "https://wa.me/5521999999999" });
    expect(normalizeSocialUrl("wa.me/abc", "whatsapp")).toEqual({ valid: false });
    expect(normalizeSocialUrl("https://instagram.com/artist", "whatsapp")).toEqual({
      valid: false,
    });
  });

  it("accepts any valid https website and Spotify links", () => {
    expect(normalizeSocialUrl("meusite.com.br", "website")).toEqual({
      valid: true,
      url: "https://meusite.com.br/",
    });
    expect(
      normalizeSocialUrl("https://open.spotify.com/artist/abc123", "spotify"),
    ).toEqual({ valid: true, url: "https://open.spotify.com/artist/abc123" });
    expect(normalizeSocialUrl("https://youtube.com/watch?v=abcdefghijk", "spotify")).toEqual({
      valid: false,
    });
    expect(normalizeSocialUrl("javascript:alert(1)", "website")).toEqual({ valid: false });
  });
});
