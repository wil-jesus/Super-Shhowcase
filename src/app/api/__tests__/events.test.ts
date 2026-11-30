const mockGetServerSession = jest.fn();
const mockClientFindUnique = jest.fn();
const mockEventFindMany = jest.fn();
const mockEventCount = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findUnique: (...args: unknown[]) => mockClientFindUnique(...args) },
    event: {
      findMany: (...args: unknown[]) => mockEventFindMany(...args),
      count: (...args: unknown[]) => mockEventCount(...args),
    },
  },
}));

import { GET } from "@/app/api/events/route";

describe("GET /api/events authorization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
    mockClientFindUnique.mockResolvedValue(null);
    mockEventFindMany.mockResolvedValue([]);
    mockEventCount.mockResolvedValue(0);
  });

  it("allows an authenticated ADMIN session", async () => {
    const response = await GET(new Request("http://localhost/api/events?page=1&limit=3"));

    expect(response.status).toBe(200);
    expect(mockEventFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, skip: 0, take: 3 }),
    );
  });

  it("does not query events without a session", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const response = await GET(new Request("http://localhost/api/events?page=1&limit=3"));

    expect(response.status).toBe(401);
    expect(mockEventFindMany).not.toHaveBeenCalled();
  });
});
