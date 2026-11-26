const mockGetServerSession = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockReviewCreate = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    booking: { findUnique: (...args: unknown[]) => mockBookingFindUnique(...args) },
    review: { create: (...args: unknown[]) => mockReviewCreate(...args) },
  },
}));

import { POST } from "@/app/api/reviews/route";

describe("POST /api/reviews", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue({
      user: { id: "client-user", role: "CLIENT" },
    });
    mockBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "COMPLETED",
      client: { userId: "client-user" },
      musician: { userId: "musician-user" },
      event: { date: new Date("2020-01-01T10:00:00.000Z"), durationHours: 2 },
    });
    mockReviewCreate.mockResolvedValue({ id: "review-1" });
  });

  it("allows only the hiring client after a completed event has ended", async () => {
    const response = await POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: "booking-1", rating: 5 }),
      })
    );

    expect(response.status).toBe(201);
    expect(mockReviewCreate).toHaveBeenCalledWith({
      data: {
        bookingId: "booking-1",
        reviewerId: "client-user",
        revieweeId: "musician-user",
        type: "CLIENT_TO_MUSICIAN",
        rating: 5,
        comment: null,
      },
    });
  });

  it("rejects musicians before loading a booking", async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });

    const response = await POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: "booking-1", rating: 5 }),
      })
    );

    expect(response.status).toBe(403);
    expect(mockBookingFindUnique).not.toHaveBeenCalled();
  });

  it("rejects a completed booking whose event has not ended", async () => {
    mockBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "COMPLETED",
      client: { userId: "client-user" },
      musician: { userId: "musician-user" },
      event: { date: new Date(Date.now() + 60_000), durationHours: 2 },
    });

    const response = await POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: "booking-1", rating: 5 }),
      })
    );

    expect(response.status).toBe(400);
    expect(mockReviewCreate).not.toHaveBeenCalled();
  });

  it("rejects a client who did not hire the musician", async () => {
    mockBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "COMPLETED",
      client: { userId: "another-client" },
      musician: { userId: "musician-user" },
      event: { date: new Date("2020-01-01T10:00:00.000Z"), durationHours: 2 },
    });

    const response = await POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: "booking-1", rating: 5 }),
      })
    );

    expect(response.status).toBe(403);
    expect(mockReviewCreate).not.toHaveBeenCalled();
  });
});
