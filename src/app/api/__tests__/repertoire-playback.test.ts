const mockGetServerSession = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockSongFindFirst = jest.fn();
const mockSongUpdateMany = jest.fn();
const mockUploadFiles = jest.fn();
const mockDeleteFiles = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: { findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args) },
    repertoireSong: {
      findFirst: (...args: unknown[]) => mockSongFindFirst(...args),
      updateMany: (...args: unknown[]) => mockSongUpdateMany(...args),
    },
  },
}));
jest.mock("uploadthing/server", () => ({
  UTApi: jest.fn().mockImplementation(() => ({
    uploadFiles: mockUploadFiles,
    deleteFiles: mockDeleteFiles,
  })),
}));

import { DELETE, GET, POST } from "@/app/api/repertorio/songs/[id]/playback/route";

function assertResponse(response: Response | undefined): asserts response is Response {
  if (!response) throw new Error("Route returned no response");
}

describe("Repertoire song playback API", () => {
  const originalToken = process.env.UPLOADTHING_TOKEN;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.UPLOADTHING_TOKEN = "test-token";
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockMusicianFindUnique.mockResolvedValue({ id: "musician-1" });
    mockSongFindFirst.mockResolvedValue({
      id: "song-1",
      deletedAt: null,
      playbackUrl: null,
      playbackName: null,
      playbackSizeBytes: null,
    });
    mockSongUpdateMany.mockResolvedValue({ count: 1 });
    mockUploadFiles.mockResolvedValue({ data: { url: "https://utfs.io/f/playback-key" } });
    mockDeleteFiles.mockResolvedValue({ success: true, deletedCount: 1 });
  });

  afterAll(() => {
    if (originalToken === undefined) delete process.env.UPLOADTHING_TOKEN;
    else process.env.UPLOADTHING_TOKEN = originalToken;
    global.fetch = originalFetch;
  });

  function postPlayback(file: File) {
    const formData = new FormData();
    formData.append("file", file);
    return POST(
      new Request("http://localhost/api/repertorio/songs/song-1/playback", {
        method: "POST",
        body: formData,
      }),
      { params: { id: "song-1" } }
    );
  }

  it("uploads an MP3 and stores its URL, name and size on the song", async () => {
    const response = await postPlayback(new File(["audio"], "base.mp3", { type: "audio/mpeg" }));
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockUploadFiles).toHaveBeenCalledTimes(1);
    expect(mockSongUpdateMany).toHaveBeenCalledWith({
      where: { id: "song-1", musicianId: "musician-1", deletedAt: null },
      data: {
        playbackUrl: "https://utfs.io/f/playback-key",
        playbackName: "base.mp3",
        playbackSizeBytes: 5,
      },
    });
  });

  it("rejects a non-audio file without uploading it", async () => {
    const response = await postPlayback(new File(["text"], "letra.txt", { type: "text/plain" }));
    assertResponse(response);

    expect(response.status).toBe(400);
    const payload = await response.json();
    expect(payload.error).toContain("MP3 ou WAV");
    expect(mockUploadFiles).not.toHaveBeenCalled();
    expect(mockSongUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects a file larger than 16 MB without uploading it", async () => {
    const big = new File([new ArrayBuffer(16 * 1024 * 1024 + 1)], "longo.mp3", {
      type: "audio/mpeg",
    });
    const response = await postPlayback(big);
    assertResponse(response);

    expect(response.status).toBe(400);
    expect(mockUploadFiles).not.toHaveBeenCalled();
  });

  it("rejects the upload for a trashed song", async () => {
    mockSongFindFirst.mockResolvedValue({
      id: "song-1",
      deletedAt: "2026-12-30T00:00:00.000Z",
      playbackUrl: null,
      playbackName: null,
      playbackSizeBytes: null,
    });
    const response = await postPlayback(new File(["audio"], "base.mp3", { type: "audio/mpeg" }));
    assertResponse(response);

    expect(response.status).toBe(409);
    expect(mockUploadFiles).not.toHaveBeenCalled();
  });

  it("returns 404 when the song belongs to another musician", async () => {
    mockSongFindFirst.mockResolvedValue(null);
    const response = await postPlayback(new File(["audio"], "base.mp3", { type: "audio/mpeg" }));
    assertResponse(response);

    expect(response.status).toBe(404);
    expect(mockUploadFiles).not.toHaveBeenCalled();
  });

  it("removes the previous hosted file when replacing the playback", async () => {
    mockSongFindFirst
      .mockResolvedValueOnce({
        id: "song-1",
        deletedAt: null,
        playbackUrl: "https://utfs.io/f/old-key",
        playbackName: "antiga.mp3",
        playbackSizeBytes: 10,
      })
      .mockResolvedValue({
        id: "song-1",
        title: "Canção",
        artist: null,
        musicalKey: null,
        content: "",
        folderId: null,
        position: 0,
        deletedAt: null,
        playbackUrl: "https://utfs.io/f/playback-key",
        playbackName: "base.mp3",
        playbackSizeBytes: 5,
      });
    const response = await postPlayback(new File(["audio"], "base.mp3", { type: "audio/mpeg" }));
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockDeleteFiles).toHaveBeenCalledWith("old-key");
  });

  it("downloads the stored playback as an attachment for the owner", async () => {
    mockSongFindFirst.mockResolvedValue({
      id: "song-1",
      deletedAt: null,
      playbackUrl: "https://utfs.io/f/playback-key",
      playbackName: "base.mp3",
      playbackSizeBytes: 5,
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      body: new ReadableStream(),
      headers: new Headers({ "content-type": "audio/mpeg", "content-length": "5" }),
    }) as unknown as typeof fetch;

    const response = await GET(
      new Request("http://localhost/api/repertorio/songs/song-1/playback"),
      {
        params: { id: "song-1" },
      }
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toContain("attachment");
    expect(response.headers.get("Content-Disposition")).toContain("base.mp3");
    expect(global.fetch).toHaveBeenCalledWith("https://utfs.io/f/playback-key");
  });

  it("returns 404 on download when the song has no playback", async () => {
    const response = await GET(
      new Request("http://localhost/api/repertorio/songs/song-1/playback"),
      {
        params: { id: "song-1" },
      }
    );
    assertResponse(response);

    expect(response.status).toBe(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("removes the playback fields and the hosted file", async () => {
    mockSongFindFirst.mockResolvedValue({
      id: "song-1",
      deletedAt: null,
      playbackUrl: "https://utfs.io/f/playback-key",
      playbackName: "base.mp3",
      playbackSizeBytes: 5,
    });
    const response = await DELETE(
      new Request("http://localhost/api/repertorio/songs/song-1/playback", { method: "DELETE" }),
      { params: { id: "song-1" } }
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockSongUpdateMany).toHaveBeenCalledWith({
      where: { id: "song-1", musicianId: "musician-1", deletedAt: null },
      data: { playbackUrl: null, playbackName: null, playbackSizeBytes: null },
    });
    expect(mockDeleteFiles).toHaveBeenCalledWith("playback-key");
  });

  it("returns 404 when removing a playback that does not exist", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/repertorio/songs/song-1/playback", { method: "DELETE" }),
      { params: { id: "song-1" } }
    );
    assertResponse(response);

    expect(response.status).toBe(404);
    expect(mockSongUpdateMany).not.toHaveBeenCalled();
  });

  it("requires a logged-in musician", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const response = await postPlayback(new File(["audio"], "base.mp3", { type: "audio/mpeg" }));
    assertResponse(response);

    expect(response.status).toBe(401);
    expect(mockUploadFiles).not.toHaveBeenCalled();
  });
});
