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
jest.mock("@/lib/prisma", () => ({
  prisma: {
    booking: { findUnique: (...args: unknown[]) => mockBookingFindUnique(...args) },
    $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
  },
}));

import { PATCH } from "@/app/api/bookings/[id]/route";

describe("booking payment claim", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "client-user", role: "CLIENT" },
    });
    mockBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "PENDING_PAYMENT",
      value: 250,
      musicianId: "musician-1",
      client: { userId: "client-user" },
      musician: { userId: "musician-user", stageName: "Banda Teste" },
      event: { title: "Festa" },
    });
    mockTransactionBookingUpdateMany.mockResolvedValue({ count: 1 });
    mockTransactionBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "PAYMENT_CLAIMED",
    });
    mockNotifyUser.mockResolvedValue(undefined);
  });

  it("grava a confirmação do cliente e notifica o músico após a transição", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/bookings/booking-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PAYMENT_CLAIMED" }),
      }),
      { params: { id: "booking-1" } }
    );

    expect(response.status).toBe(200);
    expect(mockTransactionBookingUpdateMany).toHaveBeenCalledWith({
      where: { id: "booking-1", status: "PENDING_PAYMENT" },
      data: {
        status: "PAYMENT_CLAIMED",
        paymentClaimedAt: expect.any(Date),
      },
    });
    expect(mockNotifyUser).toHaveBeenCalledWith({
      userId: "musician-user",
      type: "PAYMENT_CLAIMED",
      title: "Confirme o recebimento",
      body: 'O cliente informou que pagou "Festa". Confirme o recebimento.',
      bookingId: "booking-1",
    });
  });

  it("não notifica se a transição concorrente não atualizar a contratação", async () => {
    mockTransactionBookingUpdateMany.mockResolvedValue({ count: 0 });

    const response = await PATCH(
      new Request("http://localhost/api/bookings/booking-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PAYMENT_CLAIMED" }),
      }),
      { params: { id: "booking-1" } }
    );

    expect(response.status).toBe(409);
    expect(mockNotifyUser).not.toHaveBeenCalled();
  });
});
