const mockGetServerSession = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockFolderFindFirst = jest.fn();
const mockSongFindFirst = jest.fn();
const mockSongUpdateMany = jest.fn();
const mockSongDeleteMany = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: { findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args) },
    repertoireFolder: { findFirst: (...args: unknown[]) => mockFolderFindFirst(...args) },
    repertoireSong: {
      findFirst: (...args: unknown[]) => mockSongFindFirst(...args),
      updateMany: (...args: unknown[]) => mockSongUpdateMany(...args),
      deleteMany: (...args: unknown[]) => mockSongDeleteMany(...args),
    },
  },
}));

import { DELETE, PATCH } from "@/app/api/repertorio/songs/[id]/route";

function assertResponse(response: Response | undefined): asserts response is Response {
  if (!response) throw new Error("Route returned no response");
}

describe("Repertoire song item API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockMusicianFindUnique.mockResolvedValue({ id: "musician-1" });
    mockFolderFindFirst.mockResolvedValue({ id: "folder-1" });
    mockSongFindFirst.mockResolvedValue({ id: "song-1", deletedAt: null });
    mockSongUpdateMany.mockResolvedValue({ count: 1 });
    mockSongDeleteMany.mockResolvedValue({ count: 1 });
  });

  it("updates a song's position only for the session musician", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/repertorio/songs/song-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: 3 }),
      }),
      { params: { id: "song-1" } }
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockSongUpdateMany).toHaveBeenCalledWith({
      where: { id: "song-1", musicianId: "musician-1", deletedAt: null },
      data: { position: 3 },
    });
  });

  it("blocks access to another musician's song", async () => {
    mockSongFindFirst.mockResolvedValue(null);
    const response = await PATCH(
      new Request("http://localhost/api/repertorio/songs/other-song", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: 1 }),
      }),
      { params: { id: "other-song" } }
    );
    assertResponse(response);

    expect(response.status).toBe(404);
    expect(mockSongFindFirst).toHaveBeenCalledWith({
      where: { id: "other-song", musicianId: "musician-1" },
      select: { id: true, deletedAt: true },
    });
    expect(mockSongUpdateMany).not.toHaveBeenCalled();
  });

  it("restores only a trashed song", async () => {
    mockSongFindFirst.mockResolvedValue({ id: "song-1", deletedAt: new Date() });
    const response = await PATCH(
      new Request("http://localhost/api/repertorio/songs/song-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      }),
      { params: { id: "song-1" } }
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockSongUpdateMany).toHaveBeenCalledWith({
      where: { id: "song-1", musicianId: "musician-1", deletedAt: { not: null } },
      data: { deletedAt: null },
    });
  });

  it("soft-deletes active songs", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/repertorio/songs/song-1", { method: "DELETE" }),
      { params: { id: "song-1" } }
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockSongUpdateMany).toHaveBeenCalledWith({
      where: { id: "song-1", musicianId: "musician-1", deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
    expect(mockSongDeleteMany).not.toHaveBeenCalled();
  });

  it("permanently deletes only a song already in the trash", async () => {
    mockSongFindFirst.mockResolvedValue({ id: "song-1", deletedAt: new Date() });
    const response = await DELETE(
      new Request("http://localhost/api/repertorio/songs/song-1?permanent=1", {
        method: "DELETE",
      }),
      { params: { id: "song-1" } }
    );
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockSongDeleteMany).toHaveBeenCalledWith({
      where: { id: "song-1", musicianId: "musician-1", deletedAt: { not: null } },
    });
  });

  it("blocks permanent deletion of an active song", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/repertorio/songs/song-1?permanent=1", {
        method: "DELETE",
      }),
      { params: { id: "song-1" } }
    );
    assertResponse(response);

    expect(response.status).toBe(409);
    expect(mockSongDeleteMany).not.toHaveBeenCalled();
  });
});
