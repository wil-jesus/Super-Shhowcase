-- Estorno de pagamento com cartão (PR #12, fluxo): quando uma contratação
-- paga com cartão é cancelada, o pagamento é estornado no Mercado Pago e
-- a taxa da plataforma daquela contratação passa a REFUNDED, para não
-- contar como taxa paga no financeiro do músico. Não toca no fluxo Pix.
ALTER TYPE "FeeChargeStatus" ADD VALUE 'REFUNDED';
