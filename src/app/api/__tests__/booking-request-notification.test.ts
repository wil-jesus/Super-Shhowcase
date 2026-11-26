const mockGetServerSession = jest.fn();
const mockClientFindUnique = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockBookingFindMany = jest.fn();
const mockAvailabilityFindFirst = jest.fn();
const mockEventCreate = jest.fn();
const mockBookingCreate = jest.fn();
const mockNotifyUser = jest.fn();
const mockCheckMusicianFeeDelinquency = jest.fn();

const transaction = {
  booking: {
    findMany: (...args: unknown[]) => mockBookingFindMany(...args),
    create: (...args: unknown[]) => mockBookingCreate(...args),
  },
  availability: { findFirst: (...args: unknown[]) => mockAvailabilityFindFirst(...args) },
  event: { create: (...args: unknown[]) => mockEventCreate(...args) },
};

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/notifications", () => ({
  notifyUser: (...args: unknown[]) => mockNotifyUser(...args),
}));
jest.mock("@/lib/email", () => ({
  bookingNotificationEmail: jest.fn(() => ({ subject: "Nova solicitação", html: "<p>Booking</p>" })),
}));
jest.mock("@/lib/fee-delinquency", () => ({
  checkMusicianFeeDelinquency: (...args: unknown[]) => mockCheckMusicianFeeDelinquency(...args),
  FEE_DELINQUENCY_MESSAGE: "Taxas pendentes",
}));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findUnique: (...args: unknown[]) => mockClientFindUnique(...args) },
    musician: { findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args) },
    $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
  },
}));

import { POST } from "@/app/api/bookings/route";

describe("booking request notification", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "client-user", role: "CLIENT" },
    });
    mockClientFindUnique.mockResolvedValue({ id: "client-1" });
    mockMusicianFindUnique.mockResolvedValue({
      id: "musician-1",
      userId: "musician-user",
      stageName: "Banda Teste",
    });
    mockCheckMusicianFeeDelinquency.mockResolvedValue(false);
    mockBookingFindMany.mockResolvedValue([]);
    mockAvailabilityFindFirst.mockResolvedValue(null);
    mockEventCreate.mockResolvedValue({ id: "event-1" });
    mockBookingCreate.mockResolvedValue({ id: "booking-1", status: "REQUESTED" });
    mockNotifyUser.mockResolvedValue(undefined);
  });

  it("cria a solicitação e inclui o bookingId na notificação do músico", async () => {
    const response = await POST(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          musicianId: "musician-1",
          eventTitle: "Festa",
          eventDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          durationHours: 3,
          locationLat: -23.55,
          locationLng: -46.63,
          value: 500,
        }),
      })
    );

    expect(response.status).toBe(201);
    expect(mockNotifyUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "musician-user",
        type: "NEW_REQUEST",
        bookingId: "booking-1",
      })
    );
  });
});
