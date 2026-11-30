const mockGetServerSession = jest.fn();
const mockFeeChargeAggregate = jest.fn();
const mockUserCount = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    user: { count: (...args: unknown[]) => mockUserCount(...args) },
    musician: { count: jest.fn().mockResolvedValue(0) },
    client: { count: jest.fn().mockResolvedValue(0) },
    booking: { count: jest.fn().mockResolvedValue(0) },
    payment: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      count: jest.fn().mockResolvedValue(0),
    },
    verification: { count: jest.fn().mockResolvedValue(0) },
    report: { count: jest.fn().mockResolvedValue(0) },
    feeCharge: {
      count: jest.fn().mockResolvedValue(0),
      aggregate: (...args: unknown[]) => mockFeeChargeAggregate(...args),
    },
  },
}));

import { GET } from "@/app/api/admin/metrics/route";

describe("GET /api/admin/metrics fee aggregates", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserCount.mockResolvedValue(0);
    mockGetServerSession.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
    mockFeeChargeAggregate.mockImplementation(({ where }: { where: { status: string } }) =>
      Promise.resolve({ _sum: { amount: where.status === "PAID" ? 42 : 75 } })
    );
  });

  it("agrega receita paga no mês corrente e o total pendente no banco", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.fees).toEqual({ paidThisMonth: 42, pendingAmount: 75 });
    const paidCall = mockFeeChargeAggregate.mock.calls.find(
      ([{ where }]: [{ where: { status: string } }]) => where.status === "PAID"
    );
    const pendingCall = mockFeeChargeAggregate.mock.calls.find(
      ([{ where }]: [{ where: { status: string } }]) => where.status === "PENDING"
    );

    expect(paidCall?.[0]).toMatchObject({
      where: {
        status: "PAID",
        paidAt: { gte: expect.any(Date), lt: expect.any(Date) },
      },
      _sum: { amount: true },
    });
    expect(pendingCall?.[0]).toEqual({
      where: { status: "PENDING" },
      _sum: { amount: true },
    });
  });

  it("nega acesso a usuários sem papel ADMIN", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "client", role: "CLIENT" } });

    const response = await GET();

    expect(response.status).toBe(403);
    expect(mockFeeChargeAggregate).not.toHaveBeenCalled();
  });

  it("registra o erro real e sinaliza timeouts do banco", async () => {
    const timeoutError = Object.assign(
      new Error("Timed out fetching a new connection from the connection pool."),
      { code: "P2024" },
    );
    const logError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockUserCount.mockRejectedValueOnce(timeoutError);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({ error: "Banco demorou a responder" });
    expect(logError).toHaveBeenCalledWith("[admin/metrics] erro ao carregar métricas:", timeoutError);
    logError.mockRestore();
  });
});
