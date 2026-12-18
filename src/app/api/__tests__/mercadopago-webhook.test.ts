const mockGetServerSession = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockMpPaymentFindUnique = jest.fn();
const mockMpPaymentFindFirst = jest.fn();
const mockMpPaymentCreate = jest.fn();
const mockMpPaymentUpdate = jest.fn();
const mockFeeChargeUpdateMany = jest.fn();
const mockTxBookingUpdateMany = jest.fn();
const mockTxBookingFindUnique = jest.fn();
const mockTxFeeChargeCreate = jest.fn();
const mockNotifyUser = jest.fn();
const mockPaymentGet = jest.fn();
const mockRefundTotal = jest.fn();
const mockValidateSignature = jest.fn();

const transaction = {
  booking: {
    updateMany: (...args: unknown[]) => mockTxBookingUpdateMany(...args),
    findUnique: (...args: unknown[]) => mockTxBookingFindUnique(...args),
  },
  feeCharge: { create: (...args: unknown[]) => mockTxFeeChargeCreate(...args) },
  mercadoPagoPayment: { update: (...args: unknown[]) => mockMpPaymentUpdate(...args) },
};

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/notifications", () => ({
  notifyUser: (...args: unknown[]) => mockNotifyUser(...args),
  notifyAdmins: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    booking: { findUnique: (...args: unknown[]) => mockBookingFindUnique(...args) },
    mercadoPagoPayment: {
      findUnique: (...args: unknown[]) => mockMpPaymentFindUnique(...args),
      findFirst: (...args: unknown[]) => mockMpPaymentFindFirst(...args),
      create: (...args: unknown[]) => mockMpPaymentCreate(...args),
      update: (...args: unknown[]) => mockMpPaymentUpdate(...args),
    },
    feeCharge: {
      updateMany: (...args: unknown[]) => mockFeeChargeUpdateMany(...args),
    },
    $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
  },
}));
jest.mock("mercadopago", () => ({
  MercadoPagoConfig: jest.fn(),
  Payment: jest
    .fn()
    .mockImplementation(() => ({ get: (...args: unknown[]) => mockPaymentGet(...args) })),
  PaymentRefund: jest.fn().mockImplementation(() => ({
    total: (...args: unknown[]) => mockRefundTotal(...args),
  })),
  WebhookSignatureValidator: {
    validate: (...args: unknown[]) => mockValidateSignature(...args),
  },
}));

import { POST } from "@/app/api/webhooks/mercadopago/route";

describe("webhook mercadopago", () => {
  const booking = {
    id: "booking-1",
    status: "PENDING_PAYMENT",
    value: 500,
    musicianId: "musician-1",
    client: { userId: "client-user" },
    musician: { userId: "musician-user", stageName: "Banda Teste" },
    event: { title: "Festa" },
  };

  function post(query = "type=payment&data.id=987654321", headers: Record<string, string> = {}) {
    return POST(
      new Request(`http://localhost/api/webhooks/mercadopago?${query}`, {
        method: "POST",
        headers: {
          "x-signature": "ts=1700000000,v1=abc",
          "x-request-id": "req-1",
          ...headers,
        },
      })
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.MERCADOPAGO_WEBHOOK_SECRET = "segredo-do-webhook";
    process.env.MERCADOPAGO_ACCESS_TOKEN = "TEST-token";
    mockValidateSignature.mockImplementation(() => undefined);
    mockBookingFindUnique.mockResolvedValue(booking);
    mockTxBookingUpdateMany.mockResolvedValue({ count: 1 });
    mockTxBookingFindUnique.mockResolvedValue({ ...booking, status: "PAID" });
    mockNotifyUser.mockResolvedValue(undefined);
    mockPaymentGet.mockResolvedValue({
      id: 987654321,
      status: "approved",
      status_detail: "accredited",
      payment_method_id: "visa",
      external_reference: "booking-1",
      fee_details: [{ type: "mercadopago_fee", amount: 22.4 }],
    });
    mockMpPaymentFindUnique.mockResolvedValue({
      id: "mp-1",
      bookingId: "booking-1",
      status: "PENDING",
      gatewayFee: 22.4,
    });
  });

  afterEach(() => {
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
    delete process.env.MERCADOPAGO_ACCESS_TOKEN;
  });

  it("responde 401 com assinatura inválida e não processa nada", async () => {
    mockValidateSignature.mockImplementation(() => {
      throw new Error("invalid signature");
    });
    const response = await post();
    expect(response.status).toBe(401);
    expect(mockPaymentGet).not.toHaveBeenCalled();
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
  });

  it("ignora notificações que não são de pagamento", async () => {
    const response = await post("type=merchant_order&data.id=123");
    expect(response.status).toBe(200);
    expect(mockPaymentGet).not.toHaveBeenCalled();
  });

  it("confirma o pagamento aprovado: booking PAID e FeeCharge PAID", async () => {
    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.bookingPaid).toBe(true);
    expect(mockPaymentGet).toHaveBeenCalledWith({ id: "987654321" });
    expect(mockTxBookingUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "booking-1", status: "PENDING_PAYMENT" } })
    );
    expect(mockTxFeeChargeCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ bookingId: "booking-1", amount: 30, status: "PAID" }),
    });
  });

  it("notificação repetida de pagamento já aprovado não duplica nada", async () => {
    mockMpPaymentFindUnique.mockResolvedValue({
      id: "mp-1",
      bookingId: "booking-1",
      status: "APPROVED",
      gatewayFee: 22.4,
    });

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.alreadyProcessed).toBe(true);
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
    expect(mockTxFeeChargeCreate).not.toHaveBeenCalled();
  });

  it("pagamento rejeitado só atualiza o registro, sem mexer no booking", async () => {
    mockPaymentGet.mockResolvedValue({
      id: 987654321,
      status: "rejected",
      status_detail: "cc_rejected_insufficient_amount",
      payment_method_id: "visa",
      external_reference: "booking-1",
      fee_details: [],
    });

    const response = await post();
    expect(response.status).toBe(200);
    expect(mockMpPaymentUpdate).toHaveBeenCalledWith({
      where: { id: "mp-1" },
      data: expect.objectContaining({ status: "REJECTED" }),
    });
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
  });

  it("recria o registro pelo external_reference quando a notificação chega primeiro", async () => {
    mockMpPaymentFindUnique.mockResolvedValue(null);
    mockMpPaymentCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "mp-1",
      ...data,
    }));

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.bookingPaid).toBe(true);
    expect(mockMpPaymentCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        bookingId: "booking-1",
        mpPaymentId: "987654321",
        idempotencyKey: "webhook-987654321",
      }),
    });
    expect(mockTxBookingUpdateMany).toHaveBeenCalled();
  });

  it("pagamento aprovado de contratação cancelada é estornado, não confirmado", async () => {
    mockBookingFindUnique.mockResolvedValue({ ...booking, status: "CANCELLED" });
    mockMpPaymentFindFirst.mockResolvedValue({
      id: "mp-1",
      bookingId: "booking-1",
      mpPaymentId: "987654321",
      status: "APPROVED",
    });
    mockRefundTotal.mockResolvedValue({ id: 1, status: "approved" });

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.bookingCancelled).toBe(true);
    expect(payload.cardRefund).toBe("refunded");
    expect(mockRefundTotal).toHaveBeenCalledWith({ payment_id: "987654321" });
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
    expect(mockTxFeeChargeCreate).not.toHaveBeenCalled();
  });
});
