const mockGetServerSession = jest.fn();
const mockQueryRaw = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => mockQueryRaw(...args),
    notification: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  },
}));

import { GET } from "@/app/api/notifications/route";

describe("GET /api/notifications", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockQueryRaw.mockResolvedValue([
      {
        unreadCount: 3,
        notifications: [
          {
            id: "notification-1",
            type: "MESSAGE",
            title: "Nova mensagem",
            body: "Você recebeu uma mensagem",
            read: false,
            readAt: null,
            createdAt: "2026-11-18T18:00:00.000Z",
            bookingId: null,
          },
        ],
      },
    ]);
  });

  it("returns latest notifications and unread count with one bounded query", async () => {
    const response = await GET(
      new Request("http://localhost/api/notifications?unread=true&limit=5")
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      unreadCount: 3,
      notifications: [
        expect.objectContaining({ id: "notification-1", read: false }),
      ],
    });
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
    expect(mockQueryRaw.mock.calls[0]).toEqual(
      expect.arrayContaining(["musician-user", true, 5])
    );
  });

  it("returns an empty list and zero count for a user with no notifications", async () => {
    mockQueryRaw.mockResolvedValue([{ unreadCount: 0, notifications: [] }]);

    const response = await GET(new Request("http://localhost/api/notifications"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ unreadCount: 0, notifications: [] });
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
  });
});
