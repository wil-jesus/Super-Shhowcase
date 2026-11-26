const mockGetServerSession = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockFolderFindMany = jest.fn();
const mockFolderCount = jest.fn();
const mockFolderCreate = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: { findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args) },
    repertoireFolder: {
      findMany: (...args: unknown[]) => mockFolderFindMany(...args),
      count: (...args: unknown[]) => mockFolderCount(...args),
      create: (...args: unknown[]) => mockFolderCreate(...args),
    },
  },
}));

import { GET, POST } from "@/app/api/repertorio/folders/route";

function assertResponse(response: Response | undefined): asserts response is Response {
  if (!response) throw new Error("Route returned no response");
}

describe("Repertoire folder API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockMusicianFindUnique.mockResolvedValue({ id: "musician-1" });
    mockFolderFindMany.mockResolvedValue([]);
    mockFolderCount.mockResolvedValue(2);
    mockFolderCreate.mockResolvedValue({
      id: "folder-1",
      name: "Ensaios",
      color: "VIOLET",
    });
  });

  it("lists only the session musician's folders and counts active songs", async () => {
    const response = await GET();
    assertResponse(response);

    expect(response.status).toBe(200);
    expect(mockFolderFindMany).toHaveBeenCalledWith({
      where: { musicianId: "musician-1" },
      orderBy: { position: "asc" },
      select: {
        id: true,
        name: true,
        color: true,
        _count: { select: { songs: { where: { deletedAt: null } } } },
      },
    });
  });

  it("creates a folder with the next position for the session musician", async () => {
    const response = await POST(
      new Request("http://localhost/api/repertorio/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "  Ensaios  ", color: "VIOLET" }),
      })
    );
    assertResponse(response);
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload).toEqual({ folder: { id: "folder-1", name: "Ensaios", color: "VIOLET" } });
    expect(mockFolderCount).toHaveBeenCalledWith({ where: { musicianId: "musician-1" } });
    expect(mockFolderCreate).toHaveBeenCalledWith({
      data: { name: "Ensaios", color: "VIOLET", musicianId: "musician-1", position: 2 },
      select: { id: true, name: true, color: true },
    });
  });

  it("rejects malformed or invalid folder input", async () => {
    const response = await POST(
      new Request("http://localhost/api/repertorio/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: " ", color: "ORANGE" }),
      })
    );
    assertResponse(response);

    expect(response.status).toBe(400);
    expect(mockFolderCount).not.toHaveBeenCalled();
    expect(mockFolderCreate).not.toHaveBeenCalled();
  });

  it("blocks non-musicians before accessing folder data", async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: "client-user", role: "CLIENT" },
    });

    const response = await GET();
    assertResponse(response);

    expect(response.status).toBe(403);
    expect(mockFolderFindMany).not.toHaveBeenCalled();
  });
});
