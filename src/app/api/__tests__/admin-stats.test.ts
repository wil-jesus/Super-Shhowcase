const mockGetServerSession = jest.fn();
const mockQueryRaw = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => mockQueryRaw(...args),
  },
}));

import { GET } from "@/app/api/admin/stats/route";

describe("GET /api/admin/stats", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
    mockQueryRaw.mockResolvedValue([
      { role: "CLIENT", total: 7, demoMusicians: 0, realMusicians: 0 },
      { role: "MUSICIAN", total: 28, demoMusicians: 15, realMusicians: 13 },
      { role: "ADMIN", total: 2, demoMusicians: 0, realMusicians: 0 },
    ]);
  });

  it("retorna as contagens agrupadas no banco em uma consulta", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      clients: 7,
      musicians: 28,
      admins: 2,
      demoMusicians: 15,
      realMusicians: 13,
    });
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
  });

  it.each(["CLIENT", "MUSICIAN"])("nega acesso a %s", async (role) => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user", role } });

    const response = await GET();

    expect(response.status).toBe(403);
    expect(mockQueryRaw).not.toHaveBeenCalled();
  });
});
