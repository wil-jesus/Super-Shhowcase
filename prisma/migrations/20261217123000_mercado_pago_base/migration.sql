-- Mercado Pago (Fase 2, base): pagamentos com cartão por contratação.
-- Não toca no fluxo Pix direto (Booking/FeeCharge existentes).
CREATE TYPE "MercadoPagoPaymentStatus" AS ENUM ('PENDING', 'IN_PROCESS', 'APPROVED', 'REJECTED', 'CANCELLED', 'REFUNDED', 'CHARGED_BACK');

CREATE TABLE "MercadoPagoPayment" (
    "id"             TEXT NOT NULL,
    "bookingId"      TEXT NOT NULL,
    "mpPaymentId"    TEXT,
    "status"         "MercadoPagoPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "paymentMethod"  TEXT NOT NULL,
    "amount"         DECIMAL(12, 2) NOT NULL,
    "gatewayFee"     DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "platformShare"  DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "musicianShare"  DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT NOT NULL,
    "statusDetail"   TEXT,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MercadoPagoPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MercadoPagoPayment_mpPaymentId_key" ON "MercadoPagoPayment"("mpPaymentId");
CREATE UNIQUE INDEX "MercadoPagoPayment_idempotencyKey_key" ON "MercadoPagoPayment"("idempotencyKey");
CREATE INDEX "MercadoPagoPayment_bookingId_idx" ON "MercadoPagoPayment"("bookingId");

ALTER TABLE "MercadoPagoPayment" ADD CONSTRAINT "MercadoPagoPayment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
