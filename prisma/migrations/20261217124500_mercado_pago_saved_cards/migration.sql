-- Mercado Pago (Fase 2, base): cartões salvos do cliente.
-- Guarda só referências (ids no Mercado Pago) e os 4 últimos dígitos para
-- exibir — nunca o número do cartão nem o CVV. Não toca no fluxo Pix.
CREATE TABLE "MercadoPagoSavedCard" (
    "id"              TEXT NOT NULL,
    "userId"          TEXT NOT NULL,
    "mpCustomerId"    TEXT NOT NULL,
    "mpCardId"        TEXT NOT NULL,
    "lastFourDigits"  TEXT,
    "paymentMethodId" TEXT,
    "brand"           TEXT,
    "issuerId"        INTEGER,
    "expirationMonth" INTEGER,
    "expirationYear"  INTEGER,
    "isDefault"       BOOLEAN NOT NULL DEFAULT false,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MercadoPagoSavedCard_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MercadoPagoSavedCard_mpCardId_key" ON "MercadoPagoSavedCard"("mpCardId");
CREATE INDEX "MercadoPagoSavedCard_userId_idx" ON "MercadoPagoSavedCard"("userId");
CREATE INDEX "MercadoPagoSavedCard_mpCustomerId_idx" ON "MercadoPagoSavedCard"("mpCustomerId");

ALTER TABLE "MercadoPagoSavedCard" ADD CONSTRAINT "MercadoPagoSavedCard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
