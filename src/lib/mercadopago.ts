import { randomUUID } from "node:crypto";
import {
  MercadoPagoConfig,
  Payment,
  PaymentRefund,
  Customer,
  CardToken,
  WebhookSignatureValidator,
} from "mercadopago";
import { prisma } from "@/lib/prisma";
import { calculateFee, hasPayableValue } from "@/lib/booking-flow";
import {
  calculateCardSplit,
  calculateCardSplitWithGatewayFee,
  MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT,
  type CardSplit,
} from "@/lib/card-split";
import { notifyUser } from "@/lib/notifications";

// Reexportado para os importadores existentes (rota pay-card, testes): a
// matemática do split vive em `src/lib/card-split.ts`, sem dependência de
// servidor, para o front mostrar a mesma prévia que a cobrança usa.
export {
  calculateCardSplit,
  calculateCardSplitWithGatewayFee,
  MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT,
  type CardSplit,
};

// Mercado Pago — base da Fase 2 (cartão). O Pix direto continua existindo
// e não é tocado por este módulo.
//
// Segurança: o Showcase nunca vê nem guarda o número do cartão. O front
// gera um token com a chave pública (MercadoPago.js) e o servidor só recebe
// esse token de uso único (ou o token de um cartão já salvo no Mercado Pago).
// Credenciais só via variáveis de ambiente; nunca em código, chat ou commit.
//
// Divergência de API — NÃO migrar sem decisão do dono do projeto:
// a cobrança abaixo usa `Payment.create`, da **Payments API**
// (`/v1/payments`). Em teste, a Payments API usa credencial com prefixo
// `TEST-` (Public Key e Access Token de teste). A chave com prefixo
// `APP_USR-` pertence à **Orders API** (`/v1/orders`) — é a credencial que
// o painel emite para apps de Checkout Transparente / Checkout Pro no
// ambiente de teste. Servir uma chave `APP_USR-` para este código faz a
// tokenização do cartão falhar no navegador (o `mp.createCardToken`
// resolve sem `token.id`), antes de qualquer chamada ao servidor. Os dois
// caminhos estão em `docs/MERCADOPAGO.md` §2b: (A) obter credenciais
// `TEST-` de um app com Payments API; (B) migrar a cobrança para a
// Orders API.

// Taxa estimada do gateway para cartão (a taxa real vem em `fee_details`
// na resposta do Mercado Pago e é ela que fica gravada). Serve só para a
// prévia do split antes da cobrança. Definida e exportada em
// `src/lib/card-split.ts` (ver o reexport no topo deste arquivo).

// Split 94%/6% (desenho final, ainda sem efeito neste PR 1): quando o
// músico autorizar o app da plataforma (OAuth, PR 2), a cobrança passa a
// ser criada com o access token dele e `application_fee` = parte da
// plataforma (campo do `Payment.create` do SDK). O Mercado Pago fica com
// a taxa, repassa 94% ao músico e retém os 6% para a plataforma. Até lá,
// a cobrança é criada com o token da plataforma, sem `application_fee` —
// o valor fica na conta Mercado Pago da plataforma e o split acima é só
// o registro contábil (ver `MercadoPagoPayment.platformShare` /
// `musicianShare` e `docs/MERCADOPAGO.md`).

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
  // Timeout de 15 s: 5 s é curto para a latência e o cold start das
  // funções serverless na Vercel e fazia a chamada ao Mercado Pago
  // falhar como se fosse erro de cartão.
  return new MercadoPagoConfig({ accessToken, options: { timeout: 15000 } });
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

export function getMercadoPagoPaymentRefundClient(): PaymentRefund {
  return new PaymentRefund(getMercadoPagoConfig());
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

// ================= COBRANÇA COM CARTÃO (compartilhada) =================
//
// Usada pela rota manual (`POST /api/bookings/[id]/pay-card`, cliente
// online) e pela cobrança automática no aceite (músico aceita, cliente
// offline). Cria o pagamento no Mercado Pago e registra o
// `MercadoPagoPayment`; a confirmação (booking -> PAID) fica com quem
// chama (`confirmApprovedCardPayment`), porque o aceite automático precisa
// mudar o status para PENDING_PAYMENT antes de cobrar.

export interface CreateCardChargeInput {
  bookingId: string;
  /** Valor bruto da contratação (R$). */
  amount: number;
  eventTitle: string;
  /** Token de uso único (front) ou gerado de um cartão salvo. */
  cardToken: string;
  paymentMethodId: string;
  issuerId?: number;
  installments?: number;
  payerEmail: string;
  /**
   * Id do customer no Mercado Pago (pagador). Só usado no fluxo de
   * credencial guardada (`credentialOnFile`), junto com
   * `point_of_interaction.type: "CREDENTIAL_ON_FILE"`.
   */
  payerId?: string;
  /**
   * Cobrança iniciada pelo comerciante com credencial guardada (aceite
   * automático): o cliente não está online. O SDK aceita os campos, mas
   * se o token do cartão salvo dispensa o CVV nesse fluxo ainda precisa
   * ser validado com cartão de teste (ver `docs/MERCADOPAGO.md`).
   */
  credentialOnFile?: boolean;
  idempotencyKey: string;
}

export interface CreatedCardCharge {
  /** Resposta bruta do Mercado Pago (id, status, status_detail, fee_details). */
  mpPayment: {
    id?: number | string | null;
    status?: string | null;
    status_detail?: string | null;
    fee_details?: Array<{ type?: string; amount?: number }>;
  };
  /** Registro criado no banco. Os valores são `Decimal` no Prisma e viram
   * string no JSON — aqui só seguem adiante, sem conta em cima. */
  payment: {
    id: string;
    bookingId: string;
    mpPaymentId: string | null;
    status: string;
    amount: unknown;
    gatewayFee: unknown;
    platformShare: unknown;
    musicianShare: unknown;
    idempotencyKey: string;
  };
  status:
    "PENDING" | "IN_PROCESS" | "APPROVED" | "REJECTED" | "CANCELLED" | "REFUNDED" | "CHARGED_BACK";
  split: CardSplit;
}

export async function createCardPaymentCharge(
  input: CreateCardChargeInput
): Promise<CreatedCardCharge> {
  const mpPayment = await getMercadoPagoPaymentClient().create({
    body: {
      transaction_amount: Number(input.amount),
      token: input.cardToken,
      description: `Showcase — ${input.eventTitle}`,
      installments: input.installments ?? 1,
      payment_method_id: input.paymentMethodId,
      issuer_id: input.issuerId,
      payer: input.payerId
        ? { id: input.payerId, email: input.payerEmail }
        : { email: input.payerEmail },
      // Fluxo de credencial guardada: cobrança iniciada pelo comerciante.
      ...(input.credentialOnFile
        ? {
            point_of_interaction: {
              type: "CREDENTIAL_ON_FILE",
              transaction_data: { transaction_initiator: "merchant", storage: "stored" },
            },
          }
        : {}),
      external_reference: input.bookingId,
      metadata: { booking_id: input.bookingId, platform: "showcase" },
      capture: true,
      binary_mode: false,
    },
    requestOptions: { idempotencyKey: input.idempotencyKey },
  });

  const status = mapMercadoPagoStatus(mpPayment.status);
  const gatewayFeeCents = extractGatewayFeeCents(mpPayment);
  const split = calculateCardSplit(input.amount);

  const payment = await prisma.mercadoPagoPayment.create({
    data: {
      bookingId: input.bookingId,
      mpPaymentId:
        mpPayment.id !== undefined && mpPayment.id !== null ? String(mpPayment.id) : null,
      status,
      paymentMethod: "card",
      amount: Number(input.amount),
      gatewayFee: gatewayFeeCents > 0 ? gatewayFeeCents / 100 : split.gatewayFee,
      platformShare: split.platformShare,
      musicianShare: split.musicianShare,
      idempotencyKey: input.idempotencyKey,
      statusDetail: mpPayment.status_detail ?? null,
    },
  });

  return { mpPayment, payment, status, split };
}

// ================= ESTORNO NO CANCELAMENTO =================
//
// Quando uma contratação paga com cartão é cancelada, o valor volta ao
// cliente: estorno total no Mercado Pago (`PaymentRefund.total`) e o
// registro passa a REFUNDED; a FeeCharge da contratação, que nasceu PAID
// como registro histórico, passa a REFUNDED para não contar como taxa paga
// no financeiro do músico. O estorno nunca pode falhar o cancelamento:
// quem chama trata o retorno ("refunded" | "failed" | "none") e segue.
// Também é o caminho do webhook quando um pagamento aprovado chega para
// uma contratação já cancelada (ex.: cobrança em análise cancelada antes
// da aprovação).
//
// Devolve "none" quando não há pagamento aprovado com cartão para
// estornar (Pix direto não passa pelo Mercado Pago e não tem estorno aqui).

export type CardRefundResult = "refunded" | "failed" | "none";

export async function refundApprovedCardPayment(bookingId: string): Promise<CardRefundResult> {
  const payment = await prisma.mercadoPagoPayment.findFirst({
    where: { bookingId, status: "APPROVED", paymentMethod: "card" },
    orderBy: { createdAt: "desc" },
  });
  if (!payment || !payment.mpPaymentId) return "none";

  try {
    await getMercadoPagoPaymentRefundClient().total({ payment_id: payment.mpPaymentId });
  } catch (error) {
    console.error("[mercadopago] falha ao estornar pagamento com cartão", bookingId, error);
    return "failed";
  }

  await prisma.mercadoPagoPayment.update({
    where: { id: payment.id },
    data: { status: "REFUNDED" },
  });
  await prisma.feeCharge.updateMany({
    where: { bookingId, status: "PAID" },
    data: { status: "REFUNDED" },
  });
  return "refunded";
}

// ================= COBRANÇA AUTOMÁTICA NO ACEITE =================
//
// Quando o músico aceita, o cliente não está online: se ele tiver um
// cartão salvo padrão, tenta-se a cobrança com ele (fluxo de credencial
// guardada, iniciado pelo comerciante). O aceite NUNCA falha por causa da
// cobrança: qualquer erro, rejeição ou pagamento em análise deixa a
// contratação em PENDING_PAYMENT para o cliente pagar manualmente na tela
// de pagamento. A função nunca lança exceção; devolve o que aconteceu.

export interface AutoChargeOnAcceptResult {
  attempted: boolean;
  /** Motivo quando não tentou: sem cartão salvo, sem MP configurado, etc. */
  reason?: string;
  /** Status do pagamento no Mercado Pago quando tentou. */
  status?: string;
}

export async function tryAutoChargeOnAccept(bookingId: string): Promise<AutoChargeOnAcceptResult> {
  try {
    if (!isMercadoPagoConfigured()) {
      return { attempted: false, reason: "mercadopago-nao-configurado" };
    }

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        client: { include: { user: { select: { email: true, name: true } } } },
        musician: true,
        event: true,
      },
    });
    if (!booking || booking.status !== "ACCEPTED") {
      return { attempted: false, reason: "contratacao-nao-aceita" };
    }
    if (!hasPayableValue(booking.value)) {
      return { attempted: false, reason: "sem-valor" };
    }

    // Cartão padrão do cliente; sem cartão padrão, o mais recente.
    const savedCard = await prisma.mercadoPagoSavedCard.findFirst({
      where: { userId: booking.client.userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    if (!savedCard) {
      return { attempted: false, reason: "sem-cartao-salvo" };
    }

    // A cobrança (e a confirmação) exige PENDING_PAYMENT.
    const moved = await prisma.booking.updateMany({
      where: { id: bookingId, status: "ACCEPTED" },
      data: { status: "PENDING_PAYMENT" },
    });
    if (moved.count === 0) {
      return { attempted: false, reason: "contratacao-mudou-de-status" };
    }

    const payerEmail =
      typeof booking.client.user?.email === "string" ? booking.client.user.email : "";
    if (!payerEmail.includes("@")) {
      console.error("[mercadopago] cobrança automática sem e-mail do cliente", bookingId);
      return { attempted: true, status: "ERROR", reason: "sem-email-do-cliente" };
    }

    let cardToken: string;
    try {
      cardToken = await createTokenForSavedCard({
        customerId: savedCard.mpCustomerId,
        cardId: savedCard.mpCardId,
      });
    } catch (error) {
      console.error(
        "[mercadopago] falha ao gerar token do cartão salvo no aceite",
        bookingId,
        error
      );
      await notifyAutoChargeFailed(booking);
      return { attempted: true, status: "ERROR", reason: "falha-token-cartao-salvo" };
    }

    let charge: CreatedCardCharge;
    try {
      charge = await createCardPaymentCharge({
        bookingId: booking.id,
        amount: Number(booking.value),
        eventTitle: booking.event.title,
        cardToken,
        paymentMethodId: savedCard.paymentMethodId ?? "",
        issuerId: savedCard.issuerId ?? undefined,
        installments: 1,
        payerEmail,
        payerId: savedCard.mpCustomerId,
        credentialOnFile: true,
        idempotencyKey: randomUUID(),
      });
    } catch (error) {
      console.error("[mercadopago] falha na cobrança automática no aceite", bookingId, error);
      await notifyAutoChargeFailed(booking);
      return { attempted: true, status: "ERROR", reason: "falha-cobranca" };
    }

    if (charge.status === "APPROVED") {
      const gatewayFeeCents = extractGatewayFeeCents(charge.mpPayment);
      await confirmApprovedCardPayment({
        bookingId: booking.id,
        mercadoPagoPaymentId: charge.payment.id,
        gatewayFeeCents: gatewayFeeCents > 0 ? gatewayFeeCents : null,
      });
      return { attempted: true, status: "APPROVED" };
    }

    if (charge.status === "REJECTED" || charge.status === "CANCELLED") {
      await notifyAutoChargeFailed(booking);
      return { attempted: true, status: charge.status };
    }

    // IN_PROCESS / PENDING: o webhook confirma depois; a contratação fica
    // em PENDING_PAYMENT e o cliente acompanha na tela de pagamento.
    return { attempted: true, status: charge.status };
  } catch (error) {
    // A cobrança automática nunca pode derrubar o aceite: registra e segue.
    console.error(
      "[mercadopago] erro inesperado na cobrança automática no aceite",
      bookingId,
      error
    );
    return { attempted: true, status: "ERROR", reason: "erro-inesperado" };
  }
}

async function notifyAutoChargeFailed(booking: {
  id: string;
  client: { userId: string };
  event: { title: string };
}): Promise<void> {
  try {
    await notifyUser({
      userId: booking.client.userId,
      type: "PAYMENT_FAILED",
      title: "Não foi possível cobrar o cartão salvo",
      body: `A cobrança automática de "${booking.event.title}" não passou. Pague manualmente na tela de pagamento.`,
      bookingId: booking.id,
    });
  } catch (notifyError) {
    console.error("[mercadopago] falha ao notificar falha da cobrança automática", notifyError);
  }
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
