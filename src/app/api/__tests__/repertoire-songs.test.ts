const mockGetServerSession = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockFolderFindFirst = jest.fn();
const mockSongFindMany = jest.fn();
const mockSongCount = jest.fn();
const mockSongCreate = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: { findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args) },
    repertoireFolder: { findFirst: (...args: unknown[]) => mockFolderFindFirst(...args) },
    repertoireSong: {
      findMany: (...args: unknown[]) => mockSongFindMany(...args),
      count: (...args: unknown[]) => mockSongCount(...args),
      create: (...args: unknown[]) => mockSongCreate(...args),
    },
  },
}));

import { GET, POST } from "@/app/api/repertorio/songs/route";

function assertResponse(response: Response | undefined): asserts response is Response {
  if (!response) throw new Error("Route returned no response");
}

describe("Repertoire song API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockMusicianFindUnique.mockResolvedValue({ id: "musician-1" });
    mockFolderFindFirst.mockResolvedValue({ id: "folder-1" });
    mockSongFindMany.mockResolvedValue([]);
    mockSongCount.mockResolvedValue(1);
    mockSongCreate.mockResolvedValue({
      id: "song-1",
      title: "Canção",
      artist: null,
      musicalKey: null,
      content: "",
      folderId: "folder-1",
      position: 1,
      deletedAt: null,
    });
  });

  it("lists only the musician's active songs in the requested folder", async () => {
    const response = await GET(
      new Request("http://localhost/api/repertorio/songs?folderId=folder-1")
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockSongFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { musicianId: "musician-1", deletedAt: null, folderId: "folder-1" },
        orderBy: [{ position: "asc" }, { title: "asc" }],
      })
    );
  });

  it("lists only trashed songs when requested", async () => {
    const response = await GET(
      new Request("http://localhost/api/repertorio/songs?trash=1&folderId=folder-1")
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockSongFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { musicianId: "musician-1", deletedAt: { not: null } },
      })
    );
  });

  it("creates a song in a folder owned by the session musician", async () => {
    const response = await POST(
      new Request("http://localhost/api/repertorio/songs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: " Canção ",
          folderId: "folder-1",
        }),
      })
    );
    assertResponse(response);

    expect(response.status).toBe(201);
    expect(mockFolderFindFirst).toHaveBeenCalledWith({
      where: { id: "folder-1", musicianId: "musician-1" },
      select: { id: true },
    });
    expect(mockSongCreate).toHaveBeenCalledWith({
      data: {
        title: "Canção",
        content: "",
        folderId: "folder-1",
        musicianId: "musician-1",
        position: 1,
      },
      select: {
        id: true,
        title: true,
        artist: true,
        musicalKey: true,
        content: true,
        folderId: true,
        position: true,
        deletedAt: true,
        playbackUrl: true,
        playbackName: true,
        playbackSizeBytes: true,
      },
    });
  });

  it("rejects a folder that does not belong to the session musician", async () => {
    mockFolderFindFirst.mockResolvedValue(null);
    const response = await POST(
      new Request("http://localhost/api/repertorio/songs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Canção", folderId: "other-folder" }),
      })
    );
    assertResponse(response);

    expect(response.status).toBe(400);
    expect(mockSongCount).not.toHaveBeenCalled();
    expect(mockSongCreate).not.toHaveBeenCalled();
  });

  it("rejects an empty folder identifier", async () => {
    const response = await POST(
      new Request("http://localhost/api/repertorio/songs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Canção", folderId: "" }),
      })
    );
    assertResponse(response);

    expect(response.status).toBe(400);
    expect(mockFolderFindFirst).not.toHaveBeenCalled();
    expect(mockSongCreate).not.toHaveBeenCalled();
  });
});
