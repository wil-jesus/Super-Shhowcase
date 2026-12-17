import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPayableValue } from "@/lib/booking-flow";
import {
  calculateCardSplit,
  confirmApprovedCardPayment,
  createTokenForSavedCard,
  extractGatewayFeeCents,
  getMercadoPagoPaymentClient,
  isMercadoPagoConfigured,
  mapMercadoPagoStatus,
} from "@/lib/mercadopago";

// POST /api/bookings/[id]/pay-card — cobra o cliente com cartão via Mercado Pago.
// O front gera o token do cartão com a chave pública (MercadoPago.js); o
// servidor só recebe o token — o número do cartão nunca passa por aqui.
// O Pix direto continua existindo; esta rota não o altera.
//
// Corpo: { cardToken, paymentMethodId, installments?, issuerId?, payerEmail, idempotencyKey? }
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
  const payerEmail = typeof input?.payerEmail === "string" ? input.payerEmail.trim() : "";
  const installments =
    typeof input?.installments === "number" && Number.isInteger(input.installments)
      ? input.installments
      : 1;
  const issuerId =
    typeof input?.issuerId === "number" && Number.isInteger(input.issuerId)
      ? input.issuerId
      : undefined;
  const idempotencyKey =
    typeof input?.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim()
      : randomUUID();
  const savedCardId =
    typeof input?.savedCardId === "string" ? input.savedCardId.trim() : "";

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

  const approved = await prisma.mercadoPagoPayment.findFirst({
    where: { bookingId: booking.id, status: "APPROVED" },
  });
  if (approved) {
    return NextResponse.json({ error: "Esta contratação já foi paga com cartão" }, { status: 409 });
  }

  // Prévia do split com a taxa estimada (a taxa real vem na resposta do MP).
  const preview = calculateCardSplit(booking.value);

  // Cartão salvo: gera um token novo a partir dele (o número nunca volta
  // a passar pelo Showcase) e usa a bandeira/emissor guardados no cadastro.
  let resolvedCardToken = cardToken;
  let resolvedPaymentMethodId = paymentMethodId;
  let resolvedIssuerId = issuerId;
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
    resolvedPaymentMethodId =
      resolvedPaymentMethodId || savedCard.paymentMethodId || "";
    resolvedIssuerId =
      resolvedIssuerId ?? (savedCard.issuerId === null ? undefined : savedCard.issuerId);
    resolvedPayerEmail =
      resolvedPayerEmail ||
      (typeof session.user.email === "string" ? session.user.email : "");
    if (!resolvedPaymentMethodId || !resolvedPayerEmail.includes("@")) {
      return NextResponse.json(
        { error: "O cartão salvo não tem os dados necessários para a cobrança" },
        { status: 400 }
      );
    }
  }

  let mpPayment;
  try {
    mpPayment = await getMercadoPagoPaymentClient().create({
      body: {
        transaction_amount: Number(booking.value),
        token: resolvedCardToken,
        description: `Showcase — ${booking.event.title}`,
        installments,
        payment_method_id: resolvedPaymentMethodId,
        issuer_id: resolvedIssuerId,
        payer: { email: resolvedPayerEmail },
        external_reference: booking.id,
        metadata: { booking_id: booking.id, platform: "showcase" },
        capture: true,
        binary_mode: false,
      },
      requestOptions: { idempotencyKey },
    });
  } catch (error) {
    console.error("[pay-card] falha ao criar pagamento no Mercado Pago", error);
    return NextResponse.json(
      { error: "Não foi possível processar o pagamento com cartão. Tente novamente." },
      { status: 502 }
    );
  }

  const status = mapMercadoPagoStatus(mpPayment.status);
  const gatewayFeeCents = extractGatewayFeeCents(mpPayment);
  const split = calculateCardSplit(booking.value);

  const payment = await prisma.mercadoPagoPayment.create({
    data: {
      bookingId: booking.id,
      mpPaymentId:
        mpPayment.id !== undefined && mpPayment.id !== null ? String(mpPayment.id) : null,
      status,
      paymentMethod: "card",
      amount: Number(booking.value),
      gatewayFee: gatewayFeeCents > 0 ? gatewayFeeCents / 100 : split.gatewayFee,
      platformShare: split.platformShare,
      musicianShare: split.musicianShare,
      idempotencyKey,
      statusDetail: mpPayment.status_detail ?? null,
    },
  });

  if (status === "APPROVED") {
    const updated = await confirmApprovedCardPayment({
      bookingId: booking.id,
      mercadoPagoPaymentId: payment.id,
      gatewayFeeCents: gatewayFeeCents > 0 ? gatewayFeeCents : null,
    });
    return NextResponse.json({ payment, booking: updated ?? booking, split }, { status: 200 });
  }

  if (status === "REJECTED" || status === "CANCELLED") {
    return NextResponse.json(
      {
        payment,
        error: "Pagamento com cartão não aprovado",
        statusDetail: mpPayment.status_detail ?? null,
      },
      { status: 402 }
    );
  }

  // IN_PROCESS / PENDING: o webhook confirma quando o Mercado Pago aprovar.
  return NextResponse.json({ payment, split }, { status: 202 });
}
