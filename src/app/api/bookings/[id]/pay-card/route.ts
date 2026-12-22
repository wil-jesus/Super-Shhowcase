import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPayableValue } from "@/lib/booking-flow";
import {
  confirmApprovedCardPayment,
  createCardPaymentCharge,
  createTokenForSavedCard,
  extractMercadoPagoErrorDetails,
  getMercadoPagoDiagnosticContext,
  isMercadoPagoConfigured,
} from "@/lib/mercadopago";

// POST /api/bookings/[id]/pay-card — cobra o cliente com cartão via Mercado Pago.
// O front gera o token do cartão com a chave pública (MercadoPago.js, Core
// Methods); o servidor só recebe o token — o número do cartão nunca passa
// por aqui — e cria a order (`POST /v1/orders`, modo `automatic`).
// O Pix direto continua existindo; esta rota não o altera.
//
// Corpo: { cardToken, paymentMethodId, installments?, payerEmail, idempotencyKey? }
// ou { savedCardId, installments?, payerEmail?, idempotencyKey? } — cobra com
// um cartão já salvo (o token é gerado na hora a partir do cartão salvo;
// `savedCardId` tem prioridade quando os dois são informados).
// - aprovado -> booking vira PAID na hora (mesma regra do Pix, com a
//   FeeCharge já nascendo PAID, como registro histórico).
// - in_process/pending -> 202; a confirmação chega pelo webhook.
// - rejeitado/cancelado -> 402 com o motivo do Mercado Pago.
// Repetir a mesma idempotencyKey devolve o pagamento já registrado, sem
// cobrar de novo no Mercado Pago.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json(
      { error: "Pagamento com cartão ainda não configurado" },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const cardToken = typeof input?.cardToken === "string" ? input.cardToken.trim() : "";
  const paymentMethodId =
    typeof input?.paymentMethodId === "string" ? input.paymentMethodId.trim() : "";
  // O front manda o e-mail do pagador, mas a sessão já o tem: sem ele no
  // corpo, usa o da sessão em vez de falhar a cobrança.
  const sessionEmail = typeof session.user.email === "string" ? session.user.email : "";
  const payerEmail =
    (typeof input?.payerEmail === "string" ? input.payerEmail.trim() : "") || sessionEmail;
  // CPF do titular, só os dígitos: o front já o coleta para a
  // tokenização e o envia aqui; a Orders API o usa como
  // `payer.identification { type: "CPF", number }` (ver
  // `src/lib/mercadopago.ts`). Cartão salvo não envia CPF — segue sem.
  const payerIdentification =
    typeof input?.payerIdentification === "string"
      ? input.payerIdentification.replace(/\D/g, "")
      : "";
  if (payerIdentification && payerIdentification.length !== 11) {
    return NextResponse.json({ error: "CPF do pagador inválido" }, { status: 400 });
  }
  const installments =
    typeof input?.installments === "number" && Number.isInteger(input.installments)
      ? input.installments
      : 1;
  const idempotencyKey =
    typeof input?.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim()
      : randomUUID();
  const savedCardId = typeof input?.savedCardId === "string" ? input.savedCardId.trim() : "";

  if (!cardToken && !savedCardId) {
    return NextResponse.json(
      { error: "Informe o token do cartão ou um cartão salvo" },
      { status: 400 }
    );
  }
  if (!savedCardId && (!paymentMethodId || !payerEmail || !payerEmail.includes("@"))) {
    return NextResponse.json(
      { error: "Informe o token do cartão, o método de pagamento e o e-mail do pagador" },
      { status: 400 }
    );
  }
  if (installments < 1 || installments > 12) {
    return NextResponse.json({ error: "Parcelas inválidas" }, { status: 400 });
  }

  const booking = await prisma.booking.findUnique({
    where: { id: params.id },
    include: { client: true, musician: true, event: true },
  });
  if (!booking) {
    return NextResponse.json({ error: "Contratação não encontrada" }, { status: 404 });
  }

  const isClient = booking.client.userId === session.user.id;
  const isAdmin = session.user.role === "ADMIN";
  if (!isClient && !isAdmin) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }
  if (booking.status !== "PENDING_PAYMENT") {
    return NextResponse.json(
      {
        error: `A contratação precisa estar aguardando pagamento (status atual: ${booking.status})`,
      },
      { status: 409 }
    );
  }
  if (!hasPayableValue(booking.value)) {
    return NextResponse.json(
      { error: "A contratação precisa ter um valor maior que zero para seguir ao pagamento" },
      { status: 400 }
    );
  }

  // Idempotência no nosso lado: a mesma chave devolve o pagamento já
  // registrado, sem nova cobrança no Mercado Pago.
  const existing = await prisma.mercadoPagoPayment.findUnique({
    where: { idempotencyKey },
  });
  if (existing) {
    if (existing.bookingId !== booking.id) {
      return NextResponse.json(
        { error: "Chave de idempotência já usada em outra contratação" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { payment: existing, booking, alreadyProcessed: true },
      { status: existing.status === "APPROVED" ? 200 : 202 }
    );
  }

  const openPayment = await prisma.mercadoPagoPayment.findFirst({
    where: { bookingId: booking.id, status: { in: ["APPROVED", "IN_PROCESS", "PENDING"] } },
  });
  if (openPayment?.status === "APPROVED") {
    return NextResponse.json({ error: "Esta contratação já foi paga com cartão" }, { status: 409 });
  }
  if (openPayment) {
    // Uma cobrança em análise pode ser aprovada pelo webhook a qualquer
    // momento; cobrar de novo criaria um segundo pagamento no Mercado Pago.
    return NextResponse.json(
      {
        error:
          "Já existe um pagamento com cartão em análise para esta contratação. Aguarde a confirmação.",
      },
      { status: 409 }
    );
  }

  // Cartão salvo: gera um token novo a partir dele (o número nunca volta
  // a passar pelo Showcase) e usa a bandeira guardada no cadastro.
  // É cobrança iniciada pelo cliente (ele está online pagando), então não
  // usa o fluxo de credencial guardada — esse só vale para a cobrança
  // automática no aceite (ver `tryAutoChargeOnAccept`).
  let resolvedCardToken = cardToken;
  let resolvedPaymentMethodId = paymentMethodId;
  let resolvedPayerEmail = payerEmail;
  if (savedCardId) {
    const savedCard = await prisma.mercadoPagoSavedCard.findUnique({
      where: { id: savedCardId },
    });
    if (!savedCard || savedCard.userId !== session.user.id) {
      return NextResponse.json({ error: "Cartão salvo não encontrado" }, { status: 404 });
    }
    try {
      resolvedCardToken = await createTokenForSavedCard({
        customerId: savedCard.mpCustomerId,
        cardId: savedCard.mpCardId,
      });
    } catch (error) {
      console.error("[pay-card] falha ao gerar token do cartão salvo", error);
      return NextResponse.json(
        { error: "Não foi possível usar o cartão salvo. Tente novamente." },
        { status: 502 }
      );
    }
    resolvedPaymentMethodId = resolvedPaymentMethodId || savedCard.paymentMethodId || "";
    resolvedPayerEmail =
      resolvedPayerEmail || (typeof session.user.email === "string" ? session.user.email : "");
    if (!resolvedPaymentMethodId || !resolvedPayerEmail.includes("@")) {
      return NextResponse.json(
        { error: "O cartão salvo não tem os dados necessários para a cobrança" },
        { status: 400 }
      );
    }
  }

  // Prévia do split com a taxa estimada (a Orders API não devolve a taxa
  // real — ver `src/lib/mercadopago.ts`).
  // A cobrança em si (criação da order no Mercado Pago + registro) vive em
  // `createCardPaymentCharge` e é a mesma da cobrança automática no aceite.
  let charge;
  try {
    charge = await createCardPaymentCharge({
      bookingId: booking.id,
      amount: Number(booking.value),
      eventTitle: booking.event.title,
      cardToken: resolvedCardToken,
      paymentMethodId: resolvedPaymentMethodId,
      installments,
      payerEmail: resolvedPayerEmail,
      ...(payerIdentification ? { payerIdentification } : {}),
      idempotencyKey,
    });
  } catch (error) {
    // Log diagnóstico seguro: só status, códigos, mensagem e id da
    // requisição no Mercado Pago, mais o prefixo da chave pública e o
    // ambiente — nunca o corpo, o token, o payer completo nem o token
    // de acesso. O código vai também na resposta, para a tela mostrar.
    const details = extractMercadoPagoErrorDetails(error);
    const errorCode = details.errorCode ?? details.causeCodes[0] ?? null;
    console.error("[pay-card] erro Mercado Pago", {
      ...details,
      ...getMercadoPagoDiagnosticContext(),
    });
    return NextResponse.json(
      {
        error: "Não foi possível processar o pagamento com cartão. Tente novamente.",
        errorCode,
        causeCodes: details.causeCodes,
      },
      { status: 502 }
    );
  }

  const { mpOrder, payment, status, split } = charge;

  if (status === "APPROVED") {
    // A Orders API não devolve a taxa do gateway: null usa a estimativa.
    const updated = await confirmApprovedCardPayment({
      bookingId: booking.id,
      mercadoPagoPaymentId: payment.id,
      gatewayFeeCents: null,
    });
    return NextResponse.json({ payment, booking: updated ?? booking, split }, { status: 200 });
  }

  if (status === "REJECTED" || status === "CANCELLED") {
    return NextResponse.json(
      {
        payment,
        error: "Pagamento com cartão não aprovado",
        statusDetail: mpOrder.status_detail ?? null,
        errorCode: mpOrder.status_detail ?? null,
        causeCodes: [],
      },
      { status: 402 }
    );
  }

  // IN_PROCESS / PENDING: o webhook confirma quando o Mercado Pago aprovar.
  return NextResponse.json({ payment, split }, { status: 202 });
}
