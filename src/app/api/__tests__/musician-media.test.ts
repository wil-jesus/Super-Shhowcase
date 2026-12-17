const mockGetServerSession = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockMusicianUpdate = jest.fn();
const mockMediaCreate = jest.fn();
const mockUploadFiles = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: {
      findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args),
      update: (...args: unknown[]) => mockMusicianUpdate(...args),
    },
    media: { create: (...args: unknown[]) => mockMediaCreate(...args) },
  },
}));
jest.mock("uploadthing/server", () => ({
  UTApi: jest.fn().mockImplementation(() => ({ uploadFiles: mockUploadFiles })),
}));

import { POST } from "@/app/api/musicians/[id]/media/route";

describe("POST /api/musicians/[id]/media", () => {
  const originalUploadThingToken = process.env.UPLOADTHING_TOKEN;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.UPLOADTHING_TOKEN = "test-token";
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockMusicianFindUnique.mockResolvedValue({ id: "musician-1", userId: "musician-user" });
    mockUploadFiles.mockResolvedValue({ data: { url: "https://cdn.example/media-key" } });
    mockMediaCreate.mockImplementation(async ({ data }: { data: Record<string, string> }) => ({
      id: "media-1",
      ...data,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    }));
  });

  afterAll(() => {
    if (originalUploadThingToken === undefined) {
      delete process.env.UPLOADTHING_TOKEN;
    } else {
      process.env.UPLOADTHING_TOKEN = originalUploadThingToken;
    }
  });

  it("uploads valid files in a batch and reports an invalid file without aborting", async () => {
    const formData = new FormData();
    formData.append("file", new File(["audio"], "demo.mp3", { type: "audio/mpeg" }));
    formData.append("file", new File(["bad"], "document.pdf", { type: "application/pdf" }));
    formData.append("type", "AUDIO");

    const response = await POST(
      new Request("http://localhost/api/musicians/musician-1/media", {
        method: "POST",
        body: formData,
      }),
      { params: { id: "musician-1" } }
    );
    const payload = await response.json();

    expect(response.status).toBe(207);
    expect(payload.results).toHaveLength(2);
    expect(payload.results[0].media).toMatchObject({ type: "AUDIO" });
    expect(payload.results[1]).toMatchObject({
      fileName: "document.pdf",
      error: "Formato de arquivo não permitido",
    });
    expect(mockUploadFiles).toHaveBeenCalledTimes(1);
    expect(mockMediaCreate).toHaveBeenCalledTimes(1);
  });

  it("continues after an upload error and reports the failure by file", async () => {
    mockUploadFiles
      .mockResolvedValueOnce({ data: null, error: "upload failed" })
      .mockResolvedValueOnce({ data: { url: "https://cdn.example/second-key" } });

    const formData = new FormData();
    formData.append("file", new File(["one"], "one.png", { type: "image/png" }));
    formData.append("file", new File(["two"], "two.png", { type: "image/png" }));
    formData.append("type", "IMAGE");

    const response = await POST(
      new Request("http://localhost/api/musicians/musician-1/media", {
        method: "POST",
        body: formData,
      }),
      { params: { id: "musician-1" } }
    );
    const payload = await response.json();

    expect(response.status).toBe(207);
    expect(payload.results[0]).toMatchObject({
      fileName: "one.png",
      error: "Falha ao hospedar o arquivo",
    });
    expect(payload.results[1].media.url).toBe("https://cdn.example/second-key");
    expect(mockUploadFiles).toHaveBeenCalledTimes(2);
    expect(mockMediaCreate).toHaveBeenCalledTimes(1);
  });

  it("sets the first uploaded image as the avatar when the musician has no photo", async () => {
    mockMusicianFindUnique.mockResolvedValue({
      id: "musician-1",
      userId: "musician-user",
      photoUrl: null,
    });

    const formData = new FormData();
    formData.append("file", new File(["pic"], "photo.png", { type: "image/png" }));
    formData.append("type", "IMAGE");

    const response = await POST(
      new Request("http://localhost/api/musicians/musician-1/media", {
        method: "POST",
        body: formData,
      }),
      { params: { id: "musician-1" } }
    );

    expect(response.status).toBe(201);
    expect(mockMusicianUpdate).toHaveBeenCalledWith({
      where: { id: "musician-1" },
      data: { photoUrl: "https://cdn.example/media-key" },
    });
  });

  it("still uploads the media when setting the avatar fails", async () => {
    mockMusicianFindUnique.mockResolvedValue({
      id: "musician-1",
      userId: "musician-user",
      photoUrl: null,
    });
    mockMusicianUpdate.mockRejectedValue(new Error("db down"));

    const formData = new FormData();
    formData.append("file", new File(["pic"], "photo.png", { type: "image/png" }));
    formData.append("type", "IMAGE");

    const response = await POST(
      new Request("http://localhost/api/musicians/musician-1/media", {
        method: "POST",
        body: formData,
      }),
      { params: { id: "musician-1" } }
    );

    expect(response.status).toBe(201);
    expect(mockMediaCreate).toHaveBeenCalledTimes(1);
  });
});
