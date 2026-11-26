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
});
