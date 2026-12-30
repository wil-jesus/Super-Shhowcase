import { createHmac } from "node:crypto";

const mockNotifyUser = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockBookingUpdateMany = jest.fn();
const mockTxBookingUpdateMany = jest.fn();
const mockTxBookingFindUnique = jest.fn();
const mockTxFeeChargeCreate = jest.fn();
const mockTxMpPaymentUpdate = jest.fn();
const mockMpPaymentFindFirst = jest.fn();
const mockMpPaymentCreate = jest.fn();
const mockMpPaymentUpdate = jest.fn();
const mockFeeChargeUpdateMany = jest.fn();
const mockCustomerCreate = jest.fn();
const mockCustomerCreateCard = jest.fn();
const mockCustomerRemoveCard = jest.fn();
const mockCardTokenCreate = jest.fn();
const mockOrderCreate = jest.fn();
const mockOrderGet = jest.fn();
const mockOrderRefund = jest.fn();
const mockSavedCardFindFirst = jest.fn();
const mockSavedCardUpsert = jest.fn();
const mockSavedCardFindMany = jest.fn();
const mockSavedCardFindUnique = jest.fn();
const mockSavedCardDelete = jest.fn();

const transaction = {
  booking: {
    updateMany: (...args: unknown[]) => mockTxBookingUpdateMany(...args),
    findUnique: (...args: unknown[]) => mockTxBookingFindUnique(...args),
  },
  feeCharge: { create: (...args: unknown[]) => mockTxFeeChargeCreate(...args) },
  mercadoPagoPayment: { update: (...args: unknown[]) => mockTxMpPaymentUpdate(...args) },
};

jest.mock("@/lib/prisma", () => ({
  prisma: {
    booking: {
      findUnique: (...args: unknown[]) => mockBookingFindUnique(...args),
      updateMany: (...args: unknown[]) => mockBookingUpdateMany(...args),
    },
    mercadoPagoPayment: {
      findFirst: (...args: unknown[]) => mockMpPaymentFindFirst(...args),
      create: (...args: unknown[]) => mockMpPaymentCreate(...args),
      update: (...args: unknown[]) => mockMpPaymentUpdate(...args),
    },
    feeCharge: {
      updateMany: (...args: unknown[]) => mockFeeChargeUpdateMany(...args),
    },
    mercadoPagoSavedCard: {
      findFirst: (...args: unknown[]) => mockSavedCardFindFirst(...args),
      upsert: (...args: unknown[]) => mockSavedCardUpsert(...args),
      findMany: (...args: unknown[]) => mockSavedCardFindMany(...args),
      findUnique: (...args: unknown[]) => mockSavedCardFindUnique(...args),
      delete: (...args: unknown[]) => mockSavedCardDelete(...args),
    },
    $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
  },
}));
jest.mock("@/lib/notifications", () => ({
  notifyUser: (...args: unknown[]) => mockNotifyUser(...args),
  notifyAdmins: jest.fn(),
}));
jest.mock("mercadopago", () => {
  const actual = jest.requireActual("mercadopago");
  return {
    ...actual,
    Customer: jest.fn().mockImplementation(() => ({
      create: (...args: unknown[]) => mockCustomerCreate(...args),
      createCard: (...args: unknown[]) => mockCustomerCreateCard(...args),
      removeCard: (...args: unknown[]) => mockCustomerRemoveCard(...args),
    })),
    CardToken: jest.fn().mockImplementation(() => ({
      create: (...args: unknown[]) => mockCardTokenCreate(...args),
    })),
    Order: jest.fn().mockImplementation(() => ({
      create: (...args: unknown[]) => mockOrderCreate(...args),
      get: (...args: unknown[]) => mockOrderGet(...args),
      refund: (...args: unknown[]) => mockOrderRefund(...args),
    })),
  };
});

import {
  calculateCardSplit,
  calculateCardSplitWithGatewayFee,
  confirmApprovedCardPayment,
  createCardPaymentCharge,
  createTokenForSavedCard,
  ensureMercadoPagoCustomer,
  extractMercadoPagoErrorDetails,
  formatOrderAmount,
  getFirstOrderPayment,
  getMercadoPagoDiagnosticContext,
  listSavedCards,
  mapMercadoPagoStatus,
  refundApprovedCardPayment,
  removeSavedCard,
  saveMercadoPagoCard,
  tryAutoChargeOnAccept,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/mercadopago";

describe("mercadopago lib", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNotifyUser.mockResolvedValue(undefined);
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
  });

  describe("calculateCardSplit", () => {
    it("divide R$ 500: gateway R$ 22,40, plataforma R$ 28,66, músico R$ 448,94", () => {
      expect(calculateCardSplit(500)).toEqual({
        gross: 500,
        gatewayFee: 22.4,
        netAfterGateway: 477.6,
        platformShare: 28.66,
        musicianShare: 448.94,
      });
    });

    it("divide R$ 1000 com a mesma regra", () => {
      expect(calculateCardSplit(1000)).toEqual({
        gross: 1000,
        gatewayFee: 44.8,
        netAfterGateway: 955.2,
        platformShare: 57.31,
        musicianShare: 897.89,
      });
    });

    it("rejeita valor zero ou inválido", () => {
      expect(() => calculateCardSplit(0)).toThrow(RangeError);
      expect(() => calculateCardSplit("abc")).toThrow(RangeError);
    });
  });

  describe("calculateCardSplitWithGatewayFee", () => {
    it("usa a taxa real do gateway quando informada", () => {
      expect(calculateCardSplitWithGatewayFee(500, 2000)).toEqual({
        gross: 500,
        gatewayFee: 20,
        netAfterGateway: 480,
        platformShare: 28.8,
        musicianShare: 451.2,
      });
    });
  });

  describe("mapMercadoPagoStatus", () => {
    it("mapeia os status da Orders API", () => {
      expect(mapMercadoPagoStatus("processed")).toBe("APPROVED");
      expect(mapMercadoPagoStatus("processing")).toBe("IN_PROCESS");
      expect(mapMercadoPagoStatus("created")).toBe("PENDING");
      expect(mapMercadoPagoStatus("action_required")).toBe("PENDING");
      expect(mapMercadoPagoStatus("failed")).toBe("REJECTED");
      expect(mapMercadoPagoStatus("canceled")).toBe("CANCELLED");
      expect(mapMercadoPagoStatus("refunded")).toBe("REFUNDED");
      expect(mapMercadoPagoStatus(undefined)).toBe("PENDING");
      expect(mapMercadoPagoStatus("desconhecido")).toBe("PENDING");
    });
  });

  describe("formatOrderAmount", () => {
    it("formata o valor como string decimal com 2 casas", () => {
      expect(formatOrderAmount(500)).toBe("500.00");
      expect(formatOrderAmount(199.9)).toBe("199.90");
    });
  });

  describe("getFirstOrderPayment", () => {
    it("devolve o primeiro pagamento da order e null sem pagamentos", () => {
      const payment = { id: "PAY01", status: "processed" };
      expect(getFirstOrderPayment({ transactions: { payments: [payment] } })).toEqual(payment);
      expect(getFirstOrderPayment({})).toBeNull();
      expect(getFirstOrderPayment(null)).toBeNull();
    });
  });

  describe("verifyMercadoPagoWebhookSignature", () => {
    const secret = "segredo-do-webhook";
    const dataId = "123456789";
    const requestId = "req-1";
    const ts = "1700000000";

    function sign(manifest: string) {
      return createHmac("sha256", secret).update(manifest).digest("hex");
    }

    it("aceita uma assinatura válida", () => {
      process.env.MERCADOPAGO_WEBHOOK_SECRET = secret;
      const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
      const v1 = sign(manifest);
      expect(
        verifyMercadoPagoWebhookSignature({
          xSignature: `ts=${ts},v1=${v1}`,
          xRequestId: requestId,
          dataId,
        })
      ).toBe(true);
    });

    it("valida o id da order em minúsculas no manifesto (ORD... em maiúsculas)", () => {
      process.env.MERCADOPAGO_WEBHOOK_SECRET = secret;
      const orderId = "ORD01J49MMW3SSBK5PSV3DFR32959";
      // O Mercado Pago assina o manifesto com o id em minúsculas.
      const manifest = `id:${orderId.toLowerCase()};request-id:${requestId};ts:${ts};`;
      const v1 = sign(manifest);
      expect(
        verifyMercadoPagoWebhookSignature({
          xSignature: `ts=${ts},v1=${v1}`,
          xRequestId: requestId,
          dataId: orderId,
        })
      ).toBe(true);
    });

    it("rejeita assinatura adulterada", () => {
      process.env.MERCADOPAGO_WEBHOOK_SECRET = secret;
      expect(
        verifyMercadoPagoWebhookSignature({
          xSignature: `ts=${ts},v1=${"0".repeat(64)}`,
          xRequestId: requestId,
          dataId,
        })
      ).toBe(false);
    });

    it("rejeita sem segredo configurado ou sem header", () => {
      process.env.MERCADOPAGO_WEBHOOK_SECRET = secret;
      expect(
        verifyMercadoPagoWebhookSignature({ xSignature: null, xRequestId: requestId, dataId })
      ).toBe(false);
      delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
      const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
      expect(
        verifyMercadoPagoWebhookSignature({
          xSignature: `ts=${ts},v1=${sign(manifest)}`,
          xRequestId: requestId,
          dataId,
        })
      ).toBe(false);
    });
  });

  describe("confirmApprovedCardPayment", () => {
    const booking = {
      id: "booking-1",
      status: "PENDING_PAYMENT",
      value: 500,
      musicianId: "musician-1",
      client: { userId: "client-user" },
      musician: { userId: "musician-user", stageName: "Banda Teste" },
      event: { title: "Festa" },
    };

    beforeEach(() => {
      mockBookingFindUnique.mockResolvedValue(booking);
      mockTxBookingUpdateMany.mockResolvedValue({ count: 1 });
      mockTxBookingFindUnique.mockResolvedValue({ ...booking, status: "PAID" });
    });

    it("vira PAID com a taxa de 6% e a FeeCharge já nasce PAID", async () => {
      const updated = await confirmApprovedCardPayment({
        bookingId: "booking-1",
        mercadoPagoPaymentId: "mp-1",
        gatewayFeeCents: 2240,
      });

      expect(updated).toEqual({ ...booking, status: "PAID" });
      expect(mockTxBookingUpdateMany).toHaveBeenCalledWith({
        where: { id: "booking-1", status: "PENDING_PAYMENT" },
        data: {
          status: "PAID",
          paidAt: expect.any(Date),
          feeRate: 6,
          platformFee: 30,
          netAmount: 470,
        },
      });
      expect(mockTxFeeChargeCreate).toHaveBeenCalledWith({
        data: {
          musicianId: "musician-1",
          bookingId: "booking-1",
          amount: 30,
          status: "PAID",
          paidAt: expect.any(Date),
        },
      });
      expect(mockTxMpPaymentUpdate).toHaveBeenCalledWith({
        where: { id: "mp-1" },
        data: {
          status: "APPROVED",
          gatewayFee: 22.4,
          platformShare: 28.66,
          musicianShare: 448.94,
        },
      });
      expect(mockNotifyUser).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "client-user", type: "PAID", bookingId: "booking-1" })
      );
    });

    it("não faz nada quando o booking já saiu de PENDING_PAYMENT (webhook repetido)", async () => {
      mockTxBookingUpdateMany.mockResolvedValue({ count: 0 });

      const updated = await confirmApprovedCardPayment({
        bookingId: "booking-1",
        mercadoPagoPaymentId: "mp-1",
        gatewayFeeCents: 2240,
      });

      expect(updated).toBeNull();
      expect(mockTxFeeChargeCreate).not.toHaveBeenCalled();
      expect(mockTxMpPaymentUpdate).not.toHaveBeenCalled();
      expect(mockNotifyUser).not.toHaveBeenCalled();
    });
  });

  describe("cartão salvo (tokenização)", () => {
    const user = { userId: "user-1", email: "cliente@teste.com", name: "Maria Silva" };

    beforeEach(() => {
      process.env.MERCADOPAGO_ACCESS_TOKEN = "TEST-token";
      mockSavedCardFindFirst.mockResolvedValue(null);
      mockCustomerCreate.mockResolvedValue({ id: "cust-1" });
      mockCustomerCreateCard.mockResolvedValue({
        id: "card-mp-1",
        last_four_digits: "5682",
        payment_method: { id: "visa", name: "Visa" },
        issuer: { id: 123 },
        expiration_month: 11,
        expiration_year: 2030,
      });
      mockSavedCardUpsert.mockImplementation(
        async ({ create }: { create: Record<string, unknown> }) => ({ id: "saved-1", ...create })
      );
    });

    afterEach(() => {
      delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    });

    describe("ensureMercadoPagoCustomer", () => {
      it("reaproveita o customer de um cartão já salvo", async () => {
        mockSavedCardFindFirst.mockResolvedValue({ mpCustomerId: "cust-existente" });

        const customerId = await ensureMercadoPagoCustomer(user);

        expect(customerId).toBe("cust-existente");
        expect(mockCustomerCreate).not.toHaveBeenCalled();
      });

      it("cria o customer com e-mail e nome quando não há cartão salvo", async () => {
        const customerId = await ensureMercadoPagoCustomer(user);

        expect(customerId).toBe("cust-1");
        expect(mockCustomerCreate).toHaveBeenCalledWith({
          body: { email: "cliente@teste.com", first_name: "Maria", last_name: "Silva" },
        });
      });
    });

    describe("saveMercadoPagoCard", () => {
      it("salva o cartão e devolve só os dados de exibição (nunca o número)", async () => {
        const card = await saveMercadoPagoCard({ ...user, cardToken: "tok_teste" });

        expect(mockCustomerCreateCard).toHaveBeenCalledWith({
          customerId: "cust-1",
          body: { token: "tok_teste" },
        });
        expect(mockSavedCardUpsert).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { mpCardId: "card-mp-1" },
            create: expect.objectContaining({
              userId: "user-1",
              mpCustomerId: "cust-1",
              mpCardId: "card-mp-1",
              lastFourDigits: "5682",
              paymentMethodId: "visa",
              brand: "Visa",
              issuerId: 123,
              isDefault: true,
            }),
          })
        );
        expect(card).toEqual({
          id: "saved-1",
          lastFourDigits: "5682",
          paymentMethodId: "visa",
          brand: "Visa",
          expirationMonth: 11,
          expirationYear: 2030,
          isDefault: true,
        });
        expect(JSON.stringify(card)).not.toContain("tok_teste");
      });

      it("o segundo cartão salvo não vira padrão", async () => {
        mockSavedCardFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "saved-0" });

        await saveMercadoPagoCard({ ...user, cardToken: "tok_teste" });

        expect(mockSavedCardUpsert).toHaveBeenCalledWith(
          expect.objectContaining({
            create: expect.objectContaining({ isDefault: false }),
          })
        );
      });
    });

    describe("listSavedCards", () => {
      it("lista os cartões do usuário com os dados de exibição", async () => {
        mockSavedCardFindMany.mockResolvedValue([
          {
            id: "saved-1",
            lastFourDigits: "5682",
            paymentMethodId: "visa",
            brand: "Visa",
            expirationMonth: 11,
            expirationYear: 2030,
            isDefault: true,
          },
        ]);

        const cards = await listSavedCards("user-1");

        expect(mockSavedCardFindMany).toHaveBeenCalledWith({
          where: { userId: "user-1" },
          orderBy: { createdAt: "desc" },
        });
        expect(cards).toHaveLength(1);
        expect(cards[0].lastFourDigits).toBe("5682");
      });
    });

    describe("removeSavedCard", () => {
      it("remove no Mercado Pago e no banco", async () => {
        mockSavedCardFindUnique.mockResolvedValue({
          id: "saved-1",
          userId: "user-1",
          mpCustomerId: "cust-1",
          mpCardId: "card-mp-1",
        });
        mockCustomerRemoveCard.mockResolvedValue({});
        mockSavedCardDelete.mockResolvedValue({});

        expect(await removeSavedCard({ userId: "user-1", savedCardId: "saved-1" })).toBe(true);
        expect(mockCustomerRemoveCard).toHaveBeenCalledWith({
          customerId: "cust-1",
          cardId: "card-mp-1",
        });
        expect(mockSavedCardDelete).toHaveBeenCalledWith({ where: { id: "saved-1" } });
      });

      it("não remove cartão de outro usuário", async () => {
        mockSavedCardFindUnique.mockResolvedValue({
          id: "saved-1",
          userId: "outra-pessoa",
          mpCustomerId: "cust-1",
          mpCardId: "card-mp-1",
        });

        expect(await removeSavedCard({ userId: "user-1", savedCardId: "saved-1" })).toBe(false);
        expect(mockCustomerRemoveCard).not.toHaveBeenCalled();
        expect(mockSavedCardDelete).not.toHaveBeenCalled();
      });

      it("apaga o registro local mesmo se o Mercado Pago falhar", async () => {
        mockSavedCardFindUnique.mockResolvedValue({
          id: "saved-1",
          userId: "user-1",
          mpCustomerId: "cust-1",
          mpCardId: "card-mp-1",
        });
        mockCustomerRemoveCard.mockRejectedValue(new Error("404 no Mercado Pago"));
        mockSavedCardDelete.mockResolvedValue({});

        expect(await removeSavedCard({ userId: "user-1", savedCardId: "saved-1" })).toBe(true);
        expect(mockSavedCardDelete).toHaveBeenCalled();
      });
    });

    describe("createTokenForSavedCard", () => {
      it("gera um token a partir do cartão salvo", async () => {
        mockCardTokenCreate.mockResolvedValue({ id: "tok_do_cartao_salvo" });

        const token = await createTokenForSavedCard({ customerId: "cust-1", cardId: "card-mp-1" });

        expect(token).toBe("tok_do_cartao_salvo");
        expect(mockCardTokenCreate).toHaveBeenCalledWith({
          body: { card_id: "card-mp-1", customer_id: "cust-1" },
        });
      });

      it("falha sem token na resposta", async () => {
        mockCardTokenCreate.mockResolvedValue({});

        await expect(
          createTokenForSavedCard({ customerId: "cust-1", cardId: "card-mp-1" })
        ).rejects.toThrow();
      });
    });
  });

  describe("createCardPaymentCharge (cobrança compartilhada, Orders API)", () => {
    const input = {
      bookingId: "booking-1",
      amount: 500,
      eventTitle: "Festa",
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

    beforeEach(() => {
      process.env.MERCADOPAGO_ACCESS_TOKEN = "TEST-token";
      mockOrderCreate.mockResolvedValue(approvedOrder);
      mockMpPaymentCreate.mockImplementation(
        async ({ data }: { data: Record<string, unknown> }) => ({ id: "mp-1", ...data })
      );
    });

    afterEach(() => {
      delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    });

    it("cria a order (online, automatic) e registra o split R$ 500 -> 22,40 / 28,66 / 448,94", async () => {
      const charge = await createCardPaymentCharge(input);

      expect(charge.status).toBe("APPROVED");
      expect(mockOrderCreate).toHaveBeenCalledWith({
        body: expect.objectContaining({
          type: "online",
          external_reference: "booking-1",
          total_amount: "500.00",
          capture_mode: "automatic",
          processing_mode: "automatic",
          description: "Showcase — Festa",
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
      const body = mockOrderCreate.mock.calls[0][0].body as Record<string, unknown>;
      const payments = (body.transactions as { payments: Record<string, unknown>[] }).payments;
      expect(payments[0].stored_credential).toBeUndefined();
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
          statusDetail: "accredited",
        }),
      });
      expect(charge.split).toEqual({
        gross: 500,
        gatewayFee: 22.4,
        netAfterGateway: 477.6,
        platformShare: 28.66,
        musicianShare: 448.94,
      });
    });

    it("inclui payer.identification { type: CPF, number } quando o CPF é informado", async () => {
      const charge = await createCardPaymentCharge({
        ...input,
        payerIdentification: "11122233344",
      });

      expect(charge.status).toBe("APPROVED");
      expect(mockOrderCreate).toHaveBeenCalledWith({
        body: expect.objectContaining({
          payer: {
            email: "cliente@teste.com",
            identification: { type: "CPF", number: "11122233344" },
          },
        }),
        requestOptions: { idempotencyKey: "chave-1" },
      });
    });

    it("usa payer.customer_id + stored_credential na cobrança iniciada pelo comerciante", async () => {
      await createCardPaymentCharge({
        ...input,
        payerId: "cust-1",
        credentialOnFile: true,
      });

      expect(mockOrderCreate).toHaveBeenCalledWith({
        body: expect.objectContaining({
          payer: { customer_id: "cust-1", email: "cliente@teste.com" },
          transactions: {
            payments: [
              expect.objectContaining({
                stored_credential: {
                  payment_initiator: "merchant",
                  reason: "unscheduled",
                },
              }),
            ],
          },
        }),
        requestOptions: { idempotencyKey: "chave-1" },
      });
    });

    it("mapeia order em análise para IN_PROCESS", async () => {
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

      const charge = await createCardPaymentCharge(input);

      expect(charge.status).toBe("IN_PROCESS");
      expect(mockMpPaymentCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          status: "IN_PROCESS",
          statusDetail: "pending_review_manual",
        }),
      });
    });

    it("mapeia order com falha para REJECTED", async () => {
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

      const charge = await createCardPaymentCharge(input);

      expect(charge.status).toBe("REJECTED");
      expect(mockMpPaymentCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          status: "REJECTED",
          statusDetail: "card_insufficient_amount",
        }),
      });
    });
  });

  describe("refundApprovedCardPayment (estorno no cancelamento)", () => {
    beforeEach(() => {
      process.env.MERCADOPAGO_ACCESS_TOKEN = "TEST-token";
      mockOrderRefund.mockResolvedValue({
        id: "ORD01J49MMW3SSBK5PSV3DFR32959",
        status: "refunded",
      });
      mockMpPaymentUpdate.mockResolvedValue({});
      mockFeeChargeUpdateMany.mockResolvedValue({ count: 1 });
    });

    afterEach(() => {
      delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    });

    it("estorna a order aprovada e marca o registro e a taxa como REFUNDED", async () => {
      mockMpPaymentFindFirst.mockResolvedValue({
        id: "mp-1",
        bookingId: "booking-1",
        mpPaymentId: "ORD01J49MMW3SSBK5PSV3DFR32959",
        status: "APPROVED",
      });

      expect(await refundApprovedCardPayment("booking-1")).toBe("refunded");
      expect(mockOrderRefund).toHaveBeenCalledWith({
        id: "ORD01J49MMW3SSBK5PSV3DFR32959",
        requestOptions: { idempotencyKey: expect.any(String) },
      });
      expect(mockMpPaymentUpdate).toHaveBeenCalledWith({
        where: { id: "mp-1" },
        data: { status: "REFUNDED" },
      });
      expect(mockFeeChargeUpdateMany).toHaveBeenCalledWith({
        where: { bookingId: "booking-1", status: "PAID" },
        data: { status: "REFUNDED" },
      });
    });

    it("devolve 'none' sem pagamento aprovado (ex.: Pix direto)", async () => {
      mockMpPaymentFindFirst.mockResolvedValue(null);

      expect(await refundApprovedCardPayment("booking-1")).toBe("none");
      expect(mockOrderRefund).not.toHaveBeenCalled();
      expect(mockMpPaymentUpdate).not.toHaveBeenCalled();
    });

    it("devolve 'failed' e não marca nada quando o Mercado Pago falha", async () => {
      mockMpPaymentFindFirst.mockResolvedValue({
        id: "mp-1",
        bookingId: "booking-1",
        mpPaymentId: "ORD01J49MMW3SSBK5PSV3DFR32959",
        status: "APPROVED",
      });
      mockOrderRefund.mockRejectedValue(new Error("timeout"));

      expect(await refundApprovedCardPayment("booking-1")).toBe("failed");
      expect(mockMpPaymentUpdate).not.toHaveBeenCalled();
      expect(mockFeeChargeUpdateMany).not.toHaveBeenCalled();
    });
  });

  describe("tryAutoChargeOnAccept (cobrança automática no aceite)", () => {
    const acceptedBooking = {
      id: "booking-1",
      status: "ACCEPTED",
      value: 500,
      musicianId: "musician-1",
      client: { userId: "client-user", user: { email: "cliente@teste.com", name: "Maria" } },
      musician: { userId: "musician-user", stageName: "Banda Teste" },
      event: { title: "Festa" },
    };
    const savedCard = {
      id: "saved-1",
      userId: "client-user",
      mpCustomerId: "cust-1",
      mpCardId: "card-mp-1",
      paymentMethodId: "visa",
      issuerId: 123,
      isDefault: true,
    };

    beforeEach(() => {
      process.env.MERCADOPAGO_ACCESS_TOKEN = "TEST-token";
      mockBookingFindUnique.mockResolvedValue(acceptedBooking);
      mockSavedCardFindFirst.mockResolvedValue(savedCard);
      mockBookingUpdateMany.mockResolvedValue({ count: 1 });
      mockCardTokenCreate.mockResolvedValue({ id: "tok_do_cartao_salvo" });
      mockMpPaymentCreate.mockImplementation(
        async ({ data }: { data: Record<string, unknown> }) => ({ id: "mp-1", ...data })
      );
      mockTxBookingUpdateMany.mockResolvedValue({ count: 1 });
      mockTxBookingFindUnique.mockResolvedValue({ ...acceptedBooking, status: "PAID" });
    });

    afterEach(() => {
      delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    });

    it("não tenta sem o Mercado Pago configurado", async () => {
      delete process.env.MERCADOPAGO_ACCESS_TOKEN;

      expect(await tryAutoChargeOnAccept("booking-1")).toEqual({
        attempted: false,
        reason: "mercadopago-nao-configurado",
      });
      expect(mockOrderCreate).not.toHaveBeenCalled();
    });

    it("não tenta sem cartão salvo e deixa a contratação em ACCEPTED", async () => {
      mockSavedCardFindFirst.mockResolvedValue(null);

      expect(await tryAutoChargeOnAccept("booking-1")).toEqual({
        attempted: false,
        reason: "sem-cartao-salvo",
      });
      expect(mockBookingUpdateMany).not.toHaveBeenCalled();
      expect(mockOrderCreate).not.toHaveBeenCalled();
    });

    it("cobra com o cartão padrão e vira PAID quando aprovado", async () => {
      mockOrderCreate.mockResolvedValue({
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
              status: "processed",
              status_detail: "accredited",
              payment_method: { id: "visa", type: "credit_card", installments: 1 },
            },
          ],
        },
      });

      expect(await tryAutoChargeOnAccept("booking-1")).toEqual({
        attempted: true,
        status: "APPROVED",
      });
      expect(mockBookingUpdateMany).toHaveBeenCalledWith({
        where: { id: "booking-1", status: "ACCEPTED" },
        data: { status: "PENDING_PAYMENT" },
      });
      expect(mockCardTokenCreate).toHaveBeenCalledWith({
        body: { card_id: "card-mp-1", customer_id: "cust-1" },
      });
      expect(mockOrderCreate).toHaveBeenCalledWith({
        body: expect.objectContaining({
          type: "online",
          payer: { customer_id: "cust-1", email: "cliente@teste.com" },
          transactions: {
            payments: [
              expect.objectContaining({
                payment_method: expect.objectContaining({
                  id: "visa",
                  type: "credit_card",
                  token: "tok_do_cartao_salvo",
                }),
                stored_credential: {
                  payment_initiator: "merchant",
                  reason: "unscheduled",
                },
              }),
            ],
          },
        }),
        requestOptions: expect.objectContaining({ idempotencyKey: expect.any(String) }),
      });
      expect(mockTxBookingUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "booking-1", status: "PENDING_PAYMENT" } })
      );
      expect(mockNotifyUser).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "client-user", type: "PAID" })
      );
    });

    it("rejeição deixa a contratação em PENDING_PAYMENT e avisa o cliente", async () => {
      mockOrderCreate.mockResolvedValue({
        id: "ORD01J49MMW3SSBK5PSV3DFR32959",
        status: "failed",
        status_detail: "card_insufficient_amount",
        external_reference: "booking-1",
        total_amount: "500.00",
        transactions: {
          payments: [
            {
              id: "PAY01J67CQQH5904WDBVZEM4JMEP3",
              amount: "500.00",
              status: "failed",
              status_detail: "card_insufficient_amount",
              payment_method: { id: "visa", type: "credit_card", installments: 1 },
            },
          ],
        },
      });

      expect(await tryAutoChargeOnAccept("booking-1")).toEqual({
        attempted: true,
        status: "REJECTED",
      });
      expect(mockBookingUpdateMany).toHaveBeenCalled();
      expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
      expect(mockNotifyUser).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "client-user", type: "PAYMENT_FAILED" })
      );
    });

    it("pagamento em análise deixa a contratação em PENDING_PAYMENT para o webhook confirmar", async () => {
      mockOrderCreate.mockResolvedValue({
        id: "ORD01J49MMW3SSBK5PSV3DFR32959",
        status: "processing",
        status_detail: "pending_review_manual",
        external_reference: "booking-1",
        total_amount: "500.00",
        transactions: {
          payments: [
            {
              id: "PAY01J67CQQH5904WDBVZEM4JMEP3",
              amount: "500.00",
              status: "processing",
              status_detail: "pending_review_manual",
              payment_method: { id: "visa", type: "credit_card", installments: 1 },
            },
          ],
        },
      });

      expect(await tryAutoChargeOnAccept("booking-1")).toEqual({
        attempted: true,
        status: "IN_PROCESS",
      });
      expect(mockTxBookingUpdateMany).not.toHaveBeenCalled();
    });

    it("falha no token do cartão salvo não derruba o aceite e avisa o cliente", async () => {
      mockCardTokenCreate.mockRejectedValue(new Error("timeout"));

      const result = await tryAutoChargeOnAccept("booking-1");

      expect(result.attempted).toBe(true);
      expect(result.status).toBe("ERROR");
      expect(mockOrderCreate).not.toHaveBeenCalled();
      expect(mockNotifyUser).toHaveBeenCalledWith(
        expect.objectContaining({ type: "PAYMENT_FAILED" })
      );
    });
  });
});

describe("extractMercadoPagoErrorDetails", () => {
  it("extrai status, errorCode, causeCodes, message e mpRequestId do erro do SDK", () => {
    const error = {
      status: 400,
      code: "invalid_card",
      message: "Requisição inválida",
      requestId: "req-123",
      cause: [{ code: "205", description: "Parâmetro inválido" }, { code: "208" }],
    };
    expect(extractMercadoPagoErrorDetails(error)).toEqual({
      status: 400,
      errorCode: "invalid_card",
      causeCodes: ["205", "208"],
      message: "Requisição inválida",
      mpRequestId: "req-123",
    });
  });

  it("extrai só os códigos válidos e ignora campos ausentes ou malformados", () => {
    expect(
      extractMercadoPagoErrorDetails({
        cause: [{ code: "" }, { description: "sem código" }, "texto", null],
      })
    ).toEqual({ causeCodes: [] });
    expect(extractMercadoPagoErrorDetails(new Error("timeout"))).toEqual({
      causeCodes: [],
      message: "timeout",
    });
    expect(extractMercadoPagoErrorDetails(null)).toEqual({ causeCodes: [] });
    expect(extractMercadoPagoErrorDetails("falhou")).toEqual({ causeCodes: [] });
  });
});

describe("getMercadoPagoDiagnosticContext", () => {
  const OLD_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...OLD_ENV };
  });

  afterEach(() => {
    process.env = OLD_ENV;
  });

  it("devolve só o prefixo da chave pública e o ambiente, nunca o valor", () => {
    process.env.MERCADOPAGO_PUBLIC_KEY = "APP_USR-abc123";
    process.env.VERCEL_ENV = "preview";
    const context = getMercadoPagoDiagnosticContext();
    expect(context).toEqual({ publicKeyPrefix: "APP_USR-", environment: "preview" });
    expect(JSON.stringify(context)).not.toContain("abc123");
  });

  it("devolve null sem chave pública e 'local' sem VERCEL_ENV", () => {
    delete process.env.MERCADOPAGO_PUBLIC_KEY;
    delete process.env.VERCEL_ENV;
    expect(getMercadoPagoDiagnosticContext()).toEqual({
      publicKeyPrefix: null,
      environment: "local",
    });
  });
});
