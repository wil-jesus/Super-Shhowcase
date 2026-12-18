// Prévia do split do pagamento com cartão — matemática pura, sem
// dependência de servidor, para o front mostrar a mesma prévia que o
// servidor usa na cobrança (ver `src/lib/mercadopago.ts`).
//
// Regra: a taxa do gateway é paga pela plataforma dentro dos 6% — o split
// 94%/6% é aplicado sobre o líquido após a taxa do gateway.
// Exemplo: R$ 500 -> gateway R$ 22,40; líquido R$ 477,60; plataforma
// R$ 28,66; músico R$ 448,94. Cálculo em centavos inteiros.
import { PLATFORM_FEE_RATE_PERCENT, toCents } from "@/lib/booking-flow";

// Taxa estimada do gateway para cartão (a taxa real vem em `fee_details`
// na resposta do Mercado Pago e é ela que fica gravada). Serve só para a
// prévia do split antes da cobrança.
export const MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT = 4.48;

export interface CardSplit {
  /** Valor bruto da contratação (R$). */
  gross: number;
  /** Taxa do gateway (R$). */
  gatewayFee: number;
  /** Líquido após a taxa do gateway (R$). */
  netAfterGateway: number;
  /** Parte da plataforma: 6% do líquido após o gateway (R$). */
  platformShare: number;
  /** Repasse ao músico: 94% do líquido após o gateway (R$). */
  musicianShare: number;
}

function centsToReais(cents: number): number {
  return cents / 100;
}

/** Split com a taxa real do gateway em centavos. */
export function calculateCardSplitWithGatewayFee(
  value: unknown,
  gatewayFeeCents: number
): CardSplit {
  const grossCents = toCents(value);
  if (!Number.isFinite(grossCents) || grossCents <= 0) {
    throw new RangeError("O valor da contratação deve ser maior que zero");
  }
  if (!Number.isFinite(gatewayFeeCents) || gatewayFeeCents < 0 || gatewayFeeCents > grossCents) {
    throw new RangeError("Taxa do gateway inválida");
  }

  const netCents = grossCents - gatewayFeeCents;
  const platformShareCents = Math.round(
    (netCents * Math.round(PLATFORM_FEE_RATE_PERCENT * 100)) / 10000
  );

  return {
    gross: centsToReais(grossCents),
    gatewayFee: centsToReais(gatewayFeeCents),
    netAfterGateway: centsToReais(netCents),
    platformShare: centsToReais(platformShareCents),
    musicianShare: centsToReais(netCents - platformShareCents),
  };
}

/** Split com a taxa estimada do gateway (prévia, antes da cobrança). */
export function calculateCardSplit(
  value: unknown,
  gatewayFeeRatePercent: number = MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT
): CardSplit {
  const grossCents = toCents(value);
  if (!Number.isFinite(grossCents) || grossCents <= 0) {
    throw new RangeError("O valor da contratação deve ser maior que zero");
  }
  if (
    !Number.isFinite(gatewayFeeRatePercent) ||
    gatewayFeeRatePercent < 0 ||
    gatewayFeeRatePercent > 100
  ) {
    throw new RangeError("Taxa do gateway inválida");
  }

  const gatewayFeeCents = Math.round(
    (grossCents * Math.round(gatewayFeeRatePercent * 100)) / 10000
  );
  return calculateCardSplitWithGatewayFee(value, gatewayFeeCents);
}
