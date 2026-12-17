import { MercadoPagoConfig, Payment, Customer, CardToken, WebhookSignatureValidator } from "mercadopago";
import { prisma } from "@/lib/prisma";
import { calculateFee, PLATFORM_FEE_RATE_PERCENT, toCents } from "@/lib/booking-flow";
import { notifyUser } from "@/lib/notifications";

// Mercado Pago — base da Fase 2 (cartão). O Pix direto continua existindo
// e não é tocado por este módulo.
//
// Segurança: o Showcase nunca vê nem guarda o número do cartão. O front
// gera um token com a chave pública (MercadoPago.js) e o servidor só recebe
// esse token de uso único (ou o token de um cartão já salvo no Mercado Pago).
// Credenciais só via variáveis de ambiente; nunca em código, chat ou commit.

// Taxa estimada do gateway para cartão (a taxa real vem em `fee_details`
// na resposta do Mercado Pago e é ela que fica gravada). Serve só para a
// prévia do split antes da cobrança.
export const MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT = 4.48;

// Split 94%/6% (desenho final, ainda sem efeito neste PR 1): quando o
// músico autorizar o app da plataforma (OAuth, PR 2), a cobrança passa a
// ser criada com o access token dele e `application_fee` = parte da
// plataforma (campo do `Payment.create` do SDK). O Mercado Pago fica com
// a taxa, repassa 94% ao músico e retém os 6% para a plataforma. Até lá,
// a cobrança é criada com o token da plataforma, sem `application_fee` —
// o valor fica na conta Mercado Pago da plataforma e o split acima é só
// o registro contábil (ver `MercadoPagoPayment.platformShare` /
// `musicianShare` e `docs/MERCADOPAGO.md`).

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

/**
 * Split de um pagamento com cartão. A taxa do gateway é paga pela plataforma
 * dentro dos 6%: o split 94%/6% é aplicado sobre o líquido após o gateway.
 * Exemplo: R$ 500 -> gateway R$ 22,40; líquido R$ 477,60; plataforma
 * R$ 28,66; músico R$ 448,94. Cálculo em centavos inteiros.
 */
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

export function isMercadoPagoConfigured(): boolean {
  return Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN);
}

export function getMercadoPagoPublicKey(): string | null {
  return process.env.MERCADOPAGO_PUBLIC_KEY ?? null;
}

export function getMercadoPagoConfig(): MercadoPagoConfig {
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error("MERCADOPAGO_ACCESS_TOKEN não configurado");
  }
  return new MercadoPagoConfig({ accessToken, options: { timeout: 5000 } });
}

export function getMercadoPagoPaymentClient(): Payment {
  return new Payment(getMercadoPagoConfig());
}

export function getMercadoPagoCustomerClient(): Customer {
  return new Customer(getMercadoPagoConfig());
}

export function getMercadoPagoCardTokenClient(): CardToken {
  return new CardToken(getMercadoPagoConfig());
}

export type MercadoPagoStatusInput = string | null | undefined;

/** Mapeia o status do Mercado Pago para o enum MercadoPagoPaymentStatus. */
export function mapMercadoPagoStatus(
  status: MercadoPagoStatusInput
): "PENDING" | "IN_PROCESS" | "APPROVED" | "REJECTED" | "CANCELLED" | "REFUNDED" | "CHARGED_BACK" {
  switch (status) {
    case "approved":
      return "APPROVED";
    case "in_process":
      return "IN_PROCESS";
    case "rejected":
      return "REJECTED";
    case "cancelled":
      return "CANCELLED";
    case "refunded":
      return "REFUNDED";
    case "charged_back":
      return "CHARGED_BACK";
    default:
      return "PENDING";
  }
}

/** Soma a taxa do gateway (`mercadopago_fee`) informada pelo Mercado Pago, em centavos. */
export function extractGatewayFeeCents(payment: {
  fee_details?: Array<{ type?: string; amount?: number }>;
}): number {
  const details = payment?.fee_details ?? [];
  const fee = details
    .filter((entry) => entry?.type === "mercadopago_fee")
    .reduce((sum, entry) => sum + (Number(entry?.amount) || 0), 0);
  return Math.round(fee * 100);
}

export interface WebhookSignatureInput {
  xSignature: string | string[] | undefined | null;
  xRequestId: string | string[] | undefined | null;
  dataId: string | string[] | undefined | null;
}

/**
 * Valida a assinatura do webhook com o validador oficial do SDK
 * (HMAC-SHA256 do manifesto `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`
 * com a chave secreta da configuração de webhooks, comparação em tempo
 * constante). Retorna false quando não há segredo configurado ou a
 * assinatura é inválida — o chamador responde 401.
 */
export function verifyMercadoPagoWebhookSignature(input: WebhookSignatureInput): boolean {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) return false;
  try {
    WebhookSignatureValidator.validate({
      xSignature: input.xSignature,
      xRequestId: input.xRequestId,
      dataId: input.dataId,
      secret,
      // Sem tolerância de relógio aqui: o Mercado Pago reenvia notificações
      // e o servidor pode ter o relógio alguns segundos adiantado/atrasado.
    });
    return true;
  } catch {
    return false;
  }
}

export interface ApprovedCardPaymentInput {
  bookingId: string;
  mercadoPagoPaymentId: string;
  /** Taxa real do gateway em centavos (de `fee_details`); null usa a estimativa. */
  gatewayFeeCents: number | null;
}

/**
 * Aplica a confirmação de um pagamento com cartão aprovado: PENDING_PAYMENT
 * -> PAID com a taxa de 6% calculada como no Pix, e a FeeCharge nasce já
 * como PAID (registro histórico, não cobrança pendente). O filtro por status
 * atual impede dupla transição — e dupla FeeCharge — em notificações
 * repetidas do webhook ou em chamadas concorrentes. Retorna o booking
 * atualizado ou null quando ele já tinha saído de PENDING_PAYMENT
 * (webhook repetido: nada a fazer).
 */
export async function confirmApprovedCardPayment(input: ApprovedCardPaymentInput) {
  const booking = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    include: { client: true, musician: true, event: true },
  });
  if (!booking) return null;

  const fee = calculateFee(booking.value);
  // Taxa real do gateway quando o Mercado Pago informou; sem ela, a estimativa.
  const gatewayFeeCents =
    input.gatewayFeeCents ?? Math.round(calculateCardSplit(booking.value).gatewayFee * 100);
  const split = calculateCardSplitWithGatewayFee(booking.value, gatewayFeeCents);

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.booking.updateMany({
      where: { id: input.bookingId, status: "PENDING_PAYMENT" },
      data: {
        status: "PAID",
        paidAt: new Date(),
        feeRate: fee.feeRate,
        platformFee: fee.platformFee,
        netAmount: fee.netAmount,
      },
    });
    if (result.count === 0) return null;

    await tx.feeCharge.create({
      data: {
        musicianId: booking.musicianId,
        bookingId: booking.id,
        amount: fee.platformFee,
        status: "PAID",
        paidAt: new Date(),
      },
    });

    await tx.mercadoPagoPayment.update({
      where: { id: input.mercadoPagoPaymentId },
      data: {
        status: "APPROVED",
        gatewayFee: split.gatewayFee,
        platformShare: split.platformShare,
        musicianShare: split.musicianShare,
      },
    });

    return tx.booking.findUnique({ where: { id: input.bookingId } });
  });

  if (!updated) return null;

  try {
    await notifyUser({
      userId: booking.client.userId,
      type: "PAID",
      title: "Pagamento confirmado",
      body: `O pagamento com cartão de "${booking.event.title}" foi aprovado`,
      bookingId: booking.id,
    });
  } catch (notifyError) {
    console.error("[mercadopago] falha ao notificar cliente", notifyError);
  }

  return updated;
}

// ================= CARTÃO SALVO (tokenização) =================
//
// O cliente cadastra o cartão uma vez: o front gera um token com a chave
// pública (MercadoPago.js) e o servidor salva esse token como cartão do
// customer dele no Mercado Pago (`Customer.createCard`). O número do cartão
// e o CVV nunca passam pelo Showcase nem são guardados no banco — só as
// referências (`mpCustomerId`, `mpCardId`) e os 4 últimos dígitos, para
// exibir. Para cobrar depois, gera-se um token novo a partir do cartão
// salvo (`CardToken.create` com `customer_id` + `card_id`) e usa-se esse
// token na cobrança, como um token comum.

export interface SavedCardSummary {
  id: string;
  lastFourDigits: string | null;
  paymentMethodId: string | null;
  brand: string | null;
  expirationMonth: number | null;
  expirationYear: number | null;
  isDefault: boolean;
}

type SavedCardRecord = {
  id: string;
  lastFourDigits: string | null;
  paymentMethodId: string | null;
  brand: string | null;
  expirationMonth: number | null;
  expirationYear: number | null;
  isDefault: boolean;
};

function toSavedCardSummary(record: SavedCardRecord): SavedCardSummary {
  return {
    id: record.id,
    lastFourDigits: record.lastFourDigits,
    paymentMethodId: record.paymentMethodId,
    brand: record.brand,
    expirationMonth: record.expirationMonth,
    expirationYear: record.expirationYear,
    isDefault: record.isDefault,
  };
}

function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "Cliente", lastName: parts.slice(1).join(" ") || "Showcase" };
}

/**
 * Devolve o id do customer do usuário no Mercado Pago, criando-o quando
 * ainda não existe. Reaproveita o customer de um cartão já salvo; sem
 * cartão salvo, cria o customer com o e-mail e o nome do usuário.
 */
export async function ensureMercadoPagoCustomer(input: {
  userId: string;
  email: string;
  name: string;
}): Promise<string> {
  const existing = await prisma.mercadoPagoSavedCard.findFirst({
    where: { userId: input.userId },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing.mpCustomerId;

  const { firstName, lastName } = splitName(input.name);
  const customer = await getMercadoPagoCustomerClient().create({
    body: { email: input.email, first_name: firstName, last_name: lastName },
  });
  if (!customer.id) {
    throw new Error("Mercado Pago não devolveu o id do cliente");
  }
  return customer.id;
}

export interface SaveCardInput {
  userId: string;
  email: string;
  name: string;
  /** Token de uso único gerado no front com a chave pública. */
  cardToken: string;
}

/**
 * Salva o cartão do cliente no Mercado Pago e registra só as referências
 * no banco. O primeiro cartão salvo vira o padrão (`isDefault`).
 */
export async function saveMercadoPagoCard(input: SaveCardInput): Promise<SavedCardSummary> {
  const customerId = await ensureMercadoPagoCustomer({
    userId: input.userId,
    email: input.email,
    name: input.name,
  });

  const card = await getMercadoPagoCustomerClient().createCard({
    customerId,
    body: { token: input.cardToken },
  });
  if (!card.id) {
    throw new Error("Mercado Pago não devolveu o id do cartão");
  }

  const hasCards = await prisma.mercadoPagoSavedCard.findFirst({
    where: { userId: input.userId },
  });

  const record = await prisma.mercadoPagoSavedCard.upsert({
    where: { mpCardId: card.id },
    update: {
      userId: input.userId,
      mpCustomerId: customerId,
      lastFourDigits: card.last_four_digits ?? null,
      paymentMethodId: card.payment_method?.id ?? null,
      brand: card.payment_method?.name ?? null,
      issuerId: card.issuer?.id ?? null,
      expirationMonth: card.expiration_month ?? null,
      expirationYear: card.expiration_year ?? null,
    },
    create: {
      userId: input.userId,
      mpCustomerId: customerId,
      mpCardId: card.id,
      lastFourDigits: card.last_four_digits ?? null,
      paymentMethodId: card.payment_method?.id ?? null,
      brand: card.payment_method?.name ?? null,
      issuerId: card.issuer?.id ?? null,
      expirationMonth: card.expiration_month ?? null,
      expirationYear: card.expiration_year ?? null,
      isDefault: !hasCards,
    },
  });

  return toSavedCardSummary(record);
}

/** Cartões salvos do usuário, só com os dados de exibição. */
export async function listSavedCards(userId: string): Promise<SavedCardSummary[]> {
  const records = await prisma.mercadoPagoSavedCard.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return records.map(toSavedCardSummary);
}

/**
 * Remove um cartão salvo: apaga no Mercado Pago e no banco. Se o cartão
 * já não existir no Mercado Pago, o registro local é apagado mesmo assim.
 * Retorna false quando o cartão não é do usuário.
 */
export async function removeSavedCard(input: {
  userId: string;
  savedCardId: string;
}): Promise<boolean> {
  const record = await prisma.mercadoPagoSavedCard.findUnique({
    where: { id: input.savedCardId },
  });
  if (!record || record.userId !== input.userId) return false;

  try {
    await getMercadoPagoCustomerClient().removeCard({
      customerId: record.mpCustomerId,
      cardId: record.mpCardId,
    });
  } catch (error) {
    console.error("[mercadopago] falha ao remover cartão no Mercado Pago", error);
  }

  await prisma.mercadoPagoSavedCard.delete({ where: { id: record.id } });
  return true;
}

/**
 * Gera um token de uso único a partir de um cartão salvo, para cobrar
 * sem pedir o número do cartão de novo. É o token que vai no
 * `Payment.create` da rota de cobrança.
 */
export async function createTokenForSavedCard(input: {
  customerId: string;
  cardId: string;
}): Promise<string> {
  const token = await getMercadoPagoCardTokenClient().create({
    body: { card_id: input.cardId, customer_id: input.customerId },
  });
  if (!token.id) {
    throw new Error("Mercado Pago não devolveu o token do cartão salvo");
  }
  return token.id;
}
