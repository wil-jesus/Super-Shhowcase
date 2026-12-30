const mockGetServerSession = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockFeeChargeFindMany = jest.fn();
const mockMpPaymentFindMany = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: { findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args) },
    feeCharge: { findMany: (...args: unknown[]) => mockFeeChargeFindMany(...args) },
    mercadoPagoPayment: { findMany: (...args: unknown[]) => mockMpPaymentFindMany(...args) },
  },
}));

import { GET } from "@/app/api/fees/route";

describe("GET /api/fees — financeiro do músico com repasse de cartão", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({ user: { id: "musician-user" } });
    mockMusicianFindUnique.mockResolvedValue({ id: "musician-1" });
    mockFeeChargeFindMany.mockResolvedValue([
      { id: "fee-1", amount: 100, status: "PENDING", booking: null },
      { id: "fee-2", amount: 30, status: "PAID", booking: null },
      { id: "fee-3", amount: 30, status: "REFUNDED", booking: null },
    ]);
    mockMpPaymentFindMany.mockResolvedValue([
      {
        id: "mp-1",
        status: "APPROVED",
        amount: 500,
        gatewayFee: 22.4,
        platformShare: 28.66,
        musicianShare: 448.94,
        booking: { id: "booking-1", value: 500, event: { title: "Festa" } },
      },
      {
        id: "mp-2",
        status: "REFUNDED",
        amount: 200,
        gatewayFee: 8.96,
        platformShare: 11.46,
        musicianShare: 179.58,
        booking: { id: "booking-2", value: 200, event: { title: "Show" } },
      },
    ]);
  });

  it("responde 401 sem sessão", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(401);
  });

  it("responde 403 sem perfil de músico", async () => {
    mockMusicianFindUnique.mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(403);
  });

  it("devolve as taxas do Pix e o repasse dos cartões, sem misturar os dois", async () => {
    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(200);
    // Taxa estornada não conta como pendente nem como paga.
    // toReceive é 0 aqui porque nenhuma cobrança do mock tem uma contratação PAID.
    expect(payload.totals).toEqual({ pending: 100, paid: 30, toReceive: 0 });
    expect(payload.charges).toHaveLength(3);
    expect(payload.cardPayments).toHaveLength(2);
    // Só o pagamento aprovado conta como repasse a receber.
    expect(payload.cardTotals).toEqual({
      musicianShare: 448.94,
      platformShare: 28.66,
      gatewayFee: 22.4,
      refundedMusicianShare: 179.58,
    });
    expect(mockMpPaymentFindMany).toHaveBeenCalledWith({
      where: {
        booking: { musicianId: "musician-1" },
        status: { in: ["APPROVED", "REFUNDED"] },
      },
      orderBy: { createdAt: "desc" },
      include: expect.objectContaining({ booking: expect.anything() }),
    });
  });
});
