import { createHmac } from "node:crypto";

const mockNotifyUser = jest.fn();
const mockBookingFindUnique = jest.fn();
const mockTxBookingUpdateMany = jest.fn();
const mockTxBookingFindUnique = jest.fn();
const mockTxFeeChargeCreate = jest.fn();
const mockTxMpPaymentUpdate = jest.fn();
const mockCustomerCreate = jest.fn();
const mockCustomerCreateCard = jest.fn();
const mockCustomerRemoveCard = jest.fn();
const mockCardTokenCreate = jest.fn();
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
    booking: { findUnique: (...args: unknown[]) => mockBookingFindUnique(...args) },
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
  };
});

import {
  calculateCardSplit,
  calculateCardSplitWithGatewayFee,
  confirmApprovedCardPayment,
  createTokenForSavedCard,
  ensureMercadoPagoCustomer,
  extractGatewayFeeCents,
  listSavedCards,
  mapMercadoPagoStatus,
  removeSavedCard,
  saveMercadoPagoCard,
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
    it("mapeia os status do Mercado Pago", () => {
      expect(mapMercadoPagoStatus("approved")).toBe("APPROVED");
      expect(mapMercadoPagoStatus("in_process")).toBe("IN_PROCESS");
      expect(mapMercadoPagoStatus("pending")).toBe("PENDING");
      expect(mapMercadoPagoStatus("rejected")).toBe("REJECTED");
      expect(mapMercadoPagoStatus("cancelled")).toBe("CANCELLED");
      expect(mapMercadoPagoStatus("refunded")).toBe("REFUNDED");
      expect(mapMercadoPagoStatus("charged_back")).toBe("CHARGED_BACK");
      expect(mapMercadoPagoStatus(undefined)).toBe("PENDING");
      expect(mapMercadoPagoStatus("desconhecido")).toBe("PENDING");
    });
  });

  describe("extractGatewayFeeCents", () => {
    it("soma só a taxa mercadopago_fee, em centavos", () => {
      expect(
        extractGatewayFeeCents({
          fee_details: [
            { type: "mercadopago_fee", amount: 22.4 },
            { type: "coupon_fee", amount: 5 },
          ],
        })
      ).toBe(2240);
      expect(extractGatewayFeeCents({})).toBe(0);
      expect(extractGatewayFeeCents({ fee_details: [] })).toBe(0);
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
});
