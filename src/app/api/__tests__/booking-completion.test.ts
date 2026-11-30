const mockGetServerSession = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockTransactionBookingUpdateMany = jest.fn();
const mockTransactionBookingFindUnique = jest.fn();

const mockTransaction = {
  booking: {
    updateMany: (...args: unknown[]) => mockTransactionBookingUpdateMany(...args),
    findUnique: (...args: unknown[]) => mockTransactionBookingFindUnique(...args),
  },
};

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    booking: { findUnique: (...args: unknown[]) => mockBookingFindUnique(...args) },
    $transaction: (callback: (tx: typeof mockTransaction) => unknown) => callback(mockTransaction),
  },
}));

import { PATCH } from "@/app/api/bookings/[id]/route";

const makeBooking = (date: Date) => ({
  id: "booking-1",
  status: "PAID",
  clientConfirmedAt: null,
  musicianConfirmedAt: null,
  musicianId: "musician-1",
  client: { userId: "client-user" },
  musician: { userId: "musician-user", stageName: "Músico" },
  event: { title: "Evento", date, durationHours: 3 },
});

describe("booking completion eligibility", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({ user: { id: "client-user", role: "CLIENT" } });
    mockBookingFindUnique.mockResolvedValue(makeBooking(new Date(Date.now() + 60 * 60 * 1000)));
    mockTransactionBookingUpdateMany.mockResolvedValue({ count: 1 });
    mockTransactionBookingFindUnique.mockResolvedValue({ id: "booking-1", status: "PAID" });
  });

  it("does not allow confirmation until the event duration has ended", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/bookings/booking-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: { id: "booking-1" } }
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toBe("A confirmação do serviço fica disponível após o término do evento");
    expect(mockTransactionBookingUpdateMany).not.toHaveBeenCalled();
  });

  it("records the first confirmation but only completes after the counterpart confirms", async () => {
    mockBookingFindUnique.mockResolvedValue(makeBooking(new Date(Date.now() - 4 * 60 * 60 * 1000)));

    const response = await PATCH(
      new Request("http://localhost/api/bookings/booking-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: { id: "booking-1" } }
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.awaitingCounterpart).toBe(true);
    expect(mockTransactionBookingUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "booking-1", status: "PAID" },
        data: expect.objectContaining({
          clientConfirmedAt: expect.any(Date),
          musicianConfirmedAt: null,
        }),
      })
    );
    expect(mockTransactionBookingUpdateMany.mock.calls[0][0].data.status).toBeUndefined();
  });

  it("sets COMPLETED and completedAt when the second party confirms", async () => {
    const clientConfirmedAt = new Date(Date.now() - 60 * 60 * 1000);
    mockGetServerSession.mockResolvedValue({ user: { id: "musician-user", role: "MUSICIAN" } });
    mockBookingFindUnique.mockResolvedValue({
      ...makeBooking(new Date(Date.now() - 4 * 60 * 60 * 1000)),
      clientConfirmedAt,
    });
    mockTransactionBookingFindUnique.mockResolvedValue({ id: "booking-1", status: "COMPLETED" });

    const response = await PATCH(
      new Request("http://localhost/api/bookings/booking-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: { id: "booking-1" } }
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.awaitingCounterpart).toBe(false);
    expect(mockTransactionBookingUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "booking-1", status: "PAID" },
        data: expect.objectContaining({
          status: "COMPLETED",
          clientConfirmedAt,
          musicianConfirmedAt: expect.any(Date),
          completedAt: expect.any(Date),
        }),
      })
    );
  });
});
