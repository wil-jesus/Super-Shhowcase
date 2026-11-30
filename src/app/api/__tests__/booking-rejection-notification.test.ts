const mockGetServerSession = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockTransactionBookingUpdateMany = jest.fn();
const mockTransactionBookingFindUnique = jest.fn();
const mockNotifyUser = jest.fn();

const transaction = {
  booking: {
    updateMany: (...args: unknown[]) => mockTransactionBookingUpdateMany(...args),
    findUnique: (...args: unknown[]) => mockTransactionBookingFindUnique(...args),
  },
  feeCharge: { create: jest.fn() },
  user: { findMany: jest.fn() },
  notification: { createMany: jest.fn() },
};

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/notifications", () => ({
  notifyAdmins: jest.fn(),
  notifyUser: (...args: unknown[]) => mockNotifyUser(...args),
}));
jest.mock("@/lib/email", () => ({
  decisionEmail: jest.fn(() => ({ subject: "Decisão", html: "<p>Decisão</p>" })),
}));
jest.mock("@/lib/fee-delinquency", () => ({
  checkMusicianFeeDelinquency: jest.fn(),
  FEE_DELINQUENCY_MESSAGE: "Taxas pendentes",
}));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    booking: { findUnique: (...args: unknown[]) => mockBookingFindUnique(...args) },
    $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
  },
}));

import { PATCH } from "@/app/api/bookings/[id]/route";

describe("booking rejection notification", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "REQUESTED",
      value: 500,
      musicianId: "musician-1",
      client: { userId: "client-user" },
      musician: { userId: "musician-user", stageName: "Banda Teste" },
      event: { title: "Festa" },
    });
    mockTransactionBookingUpdateMany.mockResolvedValue({ count: 1 });
    mockTransactionBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "REJECTED",
    });
    mockNotifyUser.mockResolvedValue(undefined);
  });

  it("notifica o cliente com o motivo opcional da recusa", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/bookings/booking-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "REJECTED",
          reason: "Indisponível na data.",
        }),
      }),
      { params: { id: "booking-1" } }
    );

    expect(response.status).toBe(200);
    expect(mockNotifyUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "client-user",
        type: "REJECTED",
        body: 'Banda Teste recusou sua solicitação para "Festa". Motivo: Indisponível na data.',
        bookingId: "booking-1",
      })
    );
  });

  it("rejeita motivos acima do limite", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/bookings/booking-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REJECTED", reason: "x".repeat(1001) }),
      }),
      { params: { id: "booking-1" } }
    );

    expect(response.status).toBe(400);
    expect(mockTransactionBookingUpdateMany).not.toHaveBeenCalled();
    expect(mockNotifyUser).not.toHaveBeenCalled();
  });
});
