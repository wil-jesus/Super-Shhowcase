const mockGetServerSession = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockMpPaymentFindUnique = jest.fn();
const mockMpPaymentFindFirst = jest.fn();
const mockMpPaymentCreate = jest.fn();
const mockMpPaymentUpdate = jest.fn();
const mockTxBookingUpdateMany = jest.fn();
const mockTxBookingFindUnique = jest.fn();
const mockTxFeeChargeCreate = jest.fn();
const mockNotifyUser = jest.fn();
const mockOrderCreate = jest.fn();
const mockCardTokenCreate = jest.fn();
const mockSavedCardFindUnique = jest.fn();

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
    mercadoPagoSavedCard: {
      findUnique: (...args: unknown[]) => mockSavedCardFindUnique(...args),
    },
    $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
  },
}));
jest.mock("mercadopago", () => ({
  MercadoPagoConfig: jest.fn(),
  Order: jest
    .fn()
    .mockImplementation(() => ({ create: (...args: unknown[]) => mockOrderCreate(...args) })),
  CardToken: jest
    .fn()
    .mockImplementation(() => ({ create: (...args: unknown[]) => mockCardTokenCreate(...args) })),
  WebhookSignatureValidator: { validate: jest.fn() },
}));

import { POST } from "@/app/api/bookings/[id]/pay-card/route";

describe("pay-card", () => {
  const booking = {
    id: "booking-1",
    status: "PENDING_PAYMENT",
    value: 500,
    musicianId: "musician-1",
    client: { userId: "client-user" },
    musician: { userId: "musician-user", stageName: "Banda Teste" },
    event: { title: "Festa" },
  };

  const body = {
    cardToken: "tok_teste",
    paymentMethodId: "visa",
    installments: 1,
    payerEmail: "cliente@teste.com",
    idempotencyKey: "chave-1",
  };

  const approvedOrder = {
    id: "ORD01J49MMW3SSBK5PSV3DFR32959",
    status: "processed",
    status_detail: "accredited",
    external_reference: "booking-1",
    total_amount: "500.00",
    transactions: {
      payments: [
        {
          id: "PAY01J67CQQH5904WDBVZEM4JMEP3",
          amount: "500.00",
          paid_amount: "500.00",
          status: "processed",
          status_detail: "accredited",
          payment_method: { id: "visa", type: "credit_card", installments: 1 },
        },
      ],
    },
  };

  function post(bodyOverride: Record<string, unknown> = {}) {
    return POST(
      new Request("http://localhost/api/bookings/booking-1/pay-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, ...bodyOverride }),
      }),
      { params: { id: "booking-1" } }
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.MERCADOPAGO_ACCESS_TOKEN = "TEST-token";
    mockGetServerSession.mockResolvedValue({ user: { id: "client-user", role: "CLIENT" } });
    mockBookingFindUnique.mockResolvedValue(booking);
    mockMpPaymentFindUnique.mockResolvedValue(null);
    mockMpPaymentFindFirst.mockResolvedValue(null);
    mockSavedCardFindUnique.mockResolvedValue(null);
    mockCardTokenCreate.mockResolvedValue({ id: "tok_do_cartao_salvo" });
    mockMpPaymentCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "mp-1",
      ...data,
    }));
    mockTxBookingUpdateMany.mockResolvedValue({ count: 1 });
    mockTxBookingFindUnique.mockResolvedValue({ ...booking, status: "PAID" });
    mockNotifyUser.mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete process.env.MERCADOPAGO_ACCESS_TOKEN;
  });

  it("responde 503 sem o Access Token configurado", async () => {
    delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    const response = await post();
    expect(response.status).toBe(503);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("responde 401 sem sessão", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const response = await post();
    expect(response.status).toBe(401);
  });

  it("responde 400 sem token do cartão", async () => {
    const response = await post({ cardToken: "" });
    expect(response.status).toBe(400);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("responde 403 para quem não é o cliente da contratação", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "outra-pessoa", role: "CLIENT" } });
    const response = await post();
    expect(response.status).toBe(403);
  });

  it("responde 409 quando a contratação não está aguardando pagamento", async () => {
    mockBookingFindUnique.mockResolvedValue({ ...booking, status: "PAID" });
    const response = await post();
    expect(response.status).toBe(409);
  });

  it("cria a order no Mercado Pago e vira PAID quando aprovado", async () => {
    mockOrderCreate.mockResolvedValue(approvedOrder);

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockOrderCreate).toHaveBeenCalledWith({
      body: expect.objectContaining({
        type: "online",
        external_reference: "booking-1",
        total_amount: "500.00",
        capture_mode: "automatic",
        processing_mode: "automatic",
        transactions: {
          payments: [
            {
              amount: "500.00",
              payment_method: {
                id: "visa",
                type: "credit_card",
                token: "tok_teste",
                installments: 1,
              },
            },
          ],
        },
        payer: { email: "cliente@teste.com" },
      }),
      requestOptions: { idempotencyKey: "chave-1" },
    });
    expect(mockMpPaymentCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        bookingId: "booking-1",
        mpPaymentId: "ORD01J49MMW3SSBK5PSV3DFR32959",
        status: "APPROVED",
        paymentMethod: "card",
        amount: 500,
        gatewayFee: 22.4,
        platformShare: 28.66,
        musicianShare: 448.94,
        idempotencyKey: "chave-1",
      }),
    });
    expect(mockTxBookingUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "booking-1", status: "PENDING_PAYMENT" } })
    );
    expect(payload.booking.status).toBe("PAID");
  });

  it("responde 202 quando o pagamento fica em análise e não muda o booking", async () => {
    mockOrderCreate.mockResolvedValue({
      ...approvedOrder,
      status: "processing",
      status_detail: "pending_review_manual",
      transactions: {
        payments: [
          {
            ...approvedOrder.transactions.payments[0],
            status: "processing",
            status_detail: "pending_review_manual",
          },
        ],
      },
    });

    const response = await post();
    expect(response.status).toBe(202);
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
    expect(mockTxFeeChargeCreate).not.toHaveBeenCalled();
  });

  it("a cobrança manual não usa o fluxo de credencial guardada (só o aceite automático usa)", async () => {
    mockOrderCreate.mockResolvedValue(approvedOrder);

    const response = await post();
    expect(response.status).toBe(200);
    const body = mockOrderCreate.mock.calls[0][0].body as Record<string, unknown>;
    const payments = (body.transactions as { payments: Record<string, unknown>[] }).payments;
    expect(payments[0].stored_credential).toBeUndefined();
    expect(body.payer).toEqual({ email: "cliente@teste.com" });
  });

  it("responde 409 quando já existe um pagamento com cartão em análise", async () => {
    mockMpPaymentFindFirst.mockResolvedValue({
      id: "mp-1",
      bookingId: "booking-1",
      status: "IN_PROCESS",
    });

    const response = await post();
    expect(response.status).toBe(409);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("responde 402 quando o cartão é rejeitado", async () => {
    mockOrderCreate.mockResolvedValue({
      ...approvedOrder,
      status: "failed",
      status_detail: "card_insufficient_amount",
      transactions: {
        payments: [
          {
            ...approvedOrder.transactions.payments[0],
            status: "failed",
            status_detail: "card_insufficient_amount",
          },
        ],
      },
    });

    const response = await post();
    expect(response.status).toBe(402);
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
  });

  it("não cobra duas vezes com a mesma idempotencyKey", async () => {
    mockMpPaymentFindUnique.mockResolvedValue({
      id: "mp-1",
      bookingId: "booking-1",
      status: "APPROVED",
      idempotencyKey: "chave-1",
    });

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.alreadyProcessed).toBe(true);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("cobra com um cartão salvo, gerando o token na hora", async () => {
    mockSavedCardFindUnique.mockResolvedValue({
      id: "saved-1",
      userId: "client-user",
      mpCustomerId: "cust-1",
      mpCardId: "card-mp-1",
      paymentMethodId: "visa",
      issuerId: 123,
    });
    mockOrderCreate.mockResolvedValue(approvedOrder);

    const response = await post({ cardToken: "", savedCardId: "saved-1" });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockCardTokenCreate).toHaveBeenCalledWith({
      body: { card_id: "card-mp-1", customer_id: "cust-1" },
    });
    expect(mockOrderCreate).toHaveBeenCalledWith({
      body: expect.objectContaining({
        transactions: {
          payments: [
            {
              amount: "500.00",
              payment_method: {
                id: "visa",
                type: "credit_card",
                token: "tok_do_cartao_salvo",
                installments: 1,
              },
            },
          ],
        },
      }),
      requestOptions: { idempotencyKey: "chave-1" },
    });
    expect(payload.booking.status).toBe("PAID");
  });

  it("responde 404 quando o cartão salvo não é do cliente", async () => {
    mockSavedCardFindUnique.mockResolvedValue({
      id: "saved-1",
      userId: "outra-pessoa",
      mpCustomerId: "cust-1",
      mpCardId: "card-mp-1",
      paymentMethodId: "visa",
      issuerId: 123,
    });

    const response = await post({ cardToken: "", savedCardId: "saved-1" });
    expect(response.status).toBe(404);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("responde 502 quando a geração do token do cartão salvo falha", async () => {
    mockSavedCardFindUnique.mockResolvedValue({
      id: "saved-1",
      userId: "client-user",
      mpCustomerId: "cust-1",
      mpCardId: "card-mp-1",
      paymentMethodId: "visa",
      issuerId: 123,
    });
    mockCardTokenCreate.mockRejectedValue(new Error("timeout"));

    const response = await post({ cardToken: "", savedCardId: "saved-1" });
    expect(response.status).toBe(502);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("envia o CPF como payer.identification na order quando informado", async () => {
    mockOrderCreate.mockResolvedValue(approvedOrder);

    const response = await post({ payerIdentification: "111.222.333-44" });
    expect(response.status).toBe(200);
    const body = mockOrderCreate.mock.calls[0][0].body as Record<string, unknown>;
    expect(body.payer).toEqual({
      email: "cliente@teste.com",
      identification: { type: "CPF", number: "11122233344" },
    });
  });

  it("responde 400 quando o CPF do pagador tem tamanho inválido", async () => {
    const response = await post({ payerIdentification: "123" });
    expect(response.status).toBe(400);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("responde 502 com errorCode quando o Mercado Pago falha com causa", async () => {
    mockOrderCreate.mockRejectedValue({
      status: 400,
      code: "invalid_card",
      message: "Requisição inválida",
      cause: [{ code: "205", description: "Parâmetro inválido" }],
    });

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(502);
    expect(payload.errorCode).toBe("invalid_card");
    expect(payload.causeCodes).toEqual(["205"]);
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
  });

  it("responde 502 sem errorCode quando o Mercado Pago falha sem causa", async () => {
    mockOrderCreate.mockRejectedValue(new Error("timeout"));
    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(502);
    expect(payload.errorCode).toBeNull();
    expect(payload.causeCodes).toEqual([]);
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
  });

  it("responde 502 quando o Mercado Pago falha", async () => {
    mockOrderCreate.mockRejectedValue(new Error("timeout"));
    const response = await post();
    expect(response.status).toBe(502);
    expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
  });
});
