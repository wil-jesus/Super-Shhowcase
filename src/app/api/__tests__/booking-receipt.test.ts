const mockGetServerSession = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockMediaCreate = jest.fn();
const mockUploadFiles = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    booking: { findUnique: (...args: unknown[]) => mockBookingFindUnique(...args) },
    media: { create: (...args: unknown[]) => mockMediaCreate(...args) },
  },
}));
jest.mock("uploadthing/server", () => ({
  UTApi: jest.fn().mockImplementation(() => ({
    uploadFiles: (...args: unknown[]) => mockUploadFiles(...args),
  })),
}));

import { POST } from "@/app/api/bookings/[id]/receipt/route";
import { GET as GET_BOOKING } from "@/app/api/bookings/[id]/route";

describe("booking payment receipt", () => {
  const originalUploadToken = process.env.UPLOADTHING_TOKEN;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.UPLOADTHING_TOKEN = "test-upload-token";
  });

  afterAll(() => {
    if (originalUploadToken === undefined) delete process.env.UPLOADTHING_TOKEN;
    else process.env.UPLOADTHING_TOKEN = originalUploadToken;
  });

  it("accepts a client's proof and exposes it in the musician booking view", async () => {
    const file = new File(["fake receipt"], "receipt.pdf", { type: "application/pdf" });
    const receiptUrl = "https://uploads.example.test/fake-receipt.pdf";
    mockGetServerSession
      .mockResolvedValueOnce({ user: { id: "client-user", role: "CLIENT" } })
      .mockResolvedValueOnce({ user: { id: "musician-user", role: "MUSICIAN" } });
    mockBookingFindUnique
      .mockResolvedValueOnce({
        id: "booking-1",
        status: "PENDING_PAYMENT",
        client: { userId: "client-user" },
        musician: { id: "musician-1" },
      })
      .mockResolvedValueOnce({
        id: "booking-1",
        event: { id: "event-1", title: "Evento teste" },
        musician: {
          id: "musician-1",
          userId: "musician-user",
          stageName: "Músico teste",
          media: [{ id: "receipt-1", url: receiptUrl, createdAt: new Date() }],
        },
        client: { id: "client-1", userId: "client-user", user: { name: "Cliente teste" } },
        payment: null,
        reviews: [],
      });
    mockUploadFiles.mockResolvedValue({ data: { url: receiptUrl } });
    mockMediaCreate.mockResolvedValue({
      id: "receipt-1",
      url: receiptUrl,
      createdAt: new Date(),
    });

    const formData = new FormData();
    formData.set("file", file);
    const uploadResponse = await POST(
      new Request("http://localhost/api/bookings/booking-1/receipt", {
        method: "POST",
        body: formData,
      }),
      { params: { id: "booking-1" } }
    );

    expect(uploadResponse.status).toBe(201);
    const uploadedFile = mockUploadFiles.mock.calls[0][0] as File;
    expect(uploadedFile).toBeInstanceOf(File);
    expect(uploadedFile.name).toBe("receipt.pdf");
    expect(uploadedFile.type).toBe("application/pdf");
    expect(mockMediaCreate).toHaveBeenCalledWith({
      data: {
        musicianId: "musician-1",
        type: "PAYMENT_RECEIPT:booking-1",
        url: receiptUrl,
      },
      select: { id: true, url: true, createdAt: true },
    });

    const bookingResponse = await GET_BOOKING(
      new Request("http://localhost/api/bookings/booking-1"),
      { params: { id: "booking-1" } }
    );
    const booking = await bookingResponse.json();

    expect(bookingResponse.status).toBe(200);
    expect(booking.receipt).toMatchObject({ id: "receipt-1", url: receiptUrl });
  });

  it("rejects a receipt upload from a user other than the booking client", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "other-user", role: "CLIENT" } });
    mockBookingFindUnique.mockResolvedValue({
      id: "booking-1",
      status: "PENDING_PAYMENT",
      client: { userId: "client-user" },
      musician: { id: "musician-1" },
    });

    const response = await POST(
      new Request("http://localhost/api/bookings/booking-1/receipt", { method: "POST" }),
      { params: { id: "booking-1" } }
    );

    expect(response.status).toBe(403);
    expect(mockUploadFiles).not.toHaveBeenCalled();
    expect(mockMediaCreate).not.toHaveBeenCalled();
  });
});
