const mockGetServerSession = jest.fn();
const mockIsConfigured = jest.fn();
const mockListSavedCards = jest.fn();
const mockSaveCard = jest.fn();
const mockRemoveSavedCard = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/mercadopago", () => ({
  isMercadoPagoConfigured: (...args: unknown[]) => mockIsConfigured(...args),
  listSavedCards: (...args: unknown[]) => mockListSavedCards(...args),
  saveMercadoPagoCard: (...args: unknown[]) => mockSaveCard(...args),
  removeSavedCard: (...args: unknown[]) => mockRemoveSavedCard(...args),
}));

import { GET, POST } from "@/app/api/payments/mercadopago/cards/route";
import { DELETE } from "@/app/api/payments/mercadopago/cards/[id]/route";

describe("mercadopago cards", () => {
  const session = {
    user: { id: "user-1", email: "cliente@teste.com", name: "Maria Silva", role: "CLIENT" },
  };
  const card = {
    id: "saved-1",
    lastFourDigits: "5682",
    paymentMethodId: "visa",
    brand: "Visa",
    expirationMonth: 11,
    expirationYear: 2030,
    isDefault: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetServerSession.mockResolvedValue(session);
    mockIsConfigured.mockReturnValue(true);
    mockListSavedCards.mockResolvedValue([card]);
    mockSaveCard.mockResolvedValue(card);
    mockRemoveSavedCard.mockResolvedValue(true);
  });

  describe("GET /api/payments/mercadopago/cards", () => {
    it("responde 401 sem sessão", async () => {
      mockGetServerSession.mockResolvedValue(null);
      expect((await GET()).status).toBe(401);
    });

    it("responde 503 sem o Mercado Pago configurado", async () => {
      mockIsConfigured.mockReturnValue(false);
      expect((await GET()).status).toBe(503);
    });

    it("lista os cartões salvos do usuário", async () => {
      const response = await GET();
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(mockListSavedCards).toHaveBeenCalledWith("user-1");
      expect(payload.cards).toEqual([card]);
    });
  });

  describe("POST /api/payments/mercadopago/cards", () => {
    function post(body: Record<string, unknown>) {
      return POST(
        new Request("http://localhost/api/payments/mercadopago/cards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      );
    }

    it("responde 401 sem sessão", async () => {
      mockGetServerSession.mockResolvedValue(null);
      expect((await post({ cardToken: "tok_teste" })).status).toBe(401);
    });

    it("responde 503 sem o Mercado Pago configurado", async () => {
      mockIsConfigured.mockReturnValue(false);
      expect((await post({ cardToken: "tok_teste" })).status).toBe(503);
    });

    it("responde 400 sem o token do cartão", async () => {
      expect((await post({ cardToken: "" })).status).toBe(400);
      expect(mockSaveCard).not.toHaveBeenCalled();
    });

    it("salva o cartão e responde 201", async () => {
      const response = await post({ cardToken: "tok_teste" });
      const payload = await response.json();

      expect(response.status).toBe(201);
      expect(mockSaveCard).toHaveBeenCalledWith({
        userId: "user-1",
        email: "cliente@teste.com",
        name: "Maria Silva",
        cardToken: "tok_teste",
      });
      expect(payload.card).toEqual(card);
    });

    it("responde 502 quando o Mercado Pago falha", async () => {
      mockSaveCard.mockRejectedValue(new Error("timeout"));
      expect((await post({ cardToken: "tok_teste" })).status).toBe(502);
    });
  });

  describe("DELETE /api/payments/mercadopago/cards/[id]", () => {
    function remove() {
      return DELETE(new Request("http://localhost/api/payments/mercadopago/cards/saved-1", { method: "DELETE" }), {
        params: { id: "saved-1" },
      });
    }

    it("responde 401 sem sessão", async () => {
      mockGetServerSession.mockResolvedValue(null);
      expect((await remove()).status).toBe(401);
    });

    it("remove o cartão e responde 200", async () => {
      const response = await remove();
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(mockRemoveSavedCard).toHaveBeenCalledWith({ userId: "user-1", savedCardId: "saved-1" });
      expect(payload.removed).toBe(true);
    });

    it("responde 404 quando o cartão não é do usuário", async () => {
      mockRemoveSavedCard.mockResolvedValue(false);
      expect((await remove()).status).toBe(404);
    });
  });
});
