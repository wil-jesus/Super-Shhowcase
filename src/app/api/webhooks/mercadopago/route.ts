import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPayableValue } from "@/lib/booking-flow";
import {
  calculateCardSplit,
  confirmApprovedCardPayment,
  extractGatewayFeeCents,
  getMercadoPagoPaymentClient,
  mapMercadoPagoStatus,
  refundApprovedCardPayment,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/mercadopago";

// POST /api/webhooks/mercadopago — notificações do Mercado Pago.
// Sem sessão: a autenticidade vem da assinatura `x-signature` (HMAC-SHA256
// com a chave secreta da configuração de webhooks). Sem assinatura válida,
// 401 e nada é processado.
//
// O Mercado Pago pode reenviar a mesma notificação: a confirmação é
// idempotente — a transição para PAID usa o status atual como condição, e
// uma notificação repetida de um pagamento já aprovado não faz nada.
// Responde sempre 200 para notificações tratadas (ou ignoradas), para o
// Mercado Pago não ficar reenviando.
export async function POST(req: Request) {
  const url = new URL(req.url);
  const dataId = url.searchParams.get("data.id");
  const type = url.searchParams.get("type");

  if (
    !verifyMercadoPagoWebhookSignature({
      xSignature: req.headers.get("x-signature"),
      xRequestId: req.headers.get("x-request-id"),
      dataId,
    })
  ) {
    return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
  }

  // Só notificações de pagamento interessam a esta rota.
  if (type !== "payment" || !dataId) {
    return NextResponse.json({ received: true, ignored: true });
  }

  let mpPayment;
  try {
    mpPayment = await getMercadoPagoPaymentClient().get({ id: dataId });
  } catch (error) {
    console.error("[webhook-mercadopago] falha ao buscar pagamento", dataId, error);
    return NextResponse.json({ error: "Não foi possível confirmar o pagamento" }, { status: 502 });
  }

  const mpPaymentId = String(mpPayment.id);
  const status = mapMercadoPagoStatus(mpPayment.status);
  const gatewayFeeCents = extractGatewayFeeCents(mpPayment);

  let payment = await prisma.mercadoPagoPayment.findUnique({
    where: { mpPaymentId },
  });
  let isNewRecord = false;

  if (!payment) {
    // Recuperação: a notificação chegou antes (ou sem) o registro da
    // cobrança — recria o vínculo pelo external_reference (id do booking).
    const bookingId =
      typeof mpPayment.external_reference === "string" ? mpPayment.external_reference : null;
    if (!bookingId) {
      console.warn("[webhook-mercadopago] pagamento sem vínculo com contratação", mpPaymentId);
      return NextResponse.json({ received: true, ignored: true });
    }
    const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking || !hasPayableValue(booking.value)) {
      console.warn(
        "[webhook-mercadopago] contratação inválida para o pagamento",
        mpPaymentId,
        bookingId
      );
      return NextResponse.json({ received: true, ignored: true });
    }
    const split = calculateCardSplit(booking.value);
    payment = await prisma.mercadoPagoPayment.create({
      data: {
        bookingId,
        mpPaymentId,
        status,
        paymentMethod: mpPayment.payment_method_id === "pix" ? "pix" : "card",
        amount: Number(booking.value),
        gatewayFee: gatewayFeeCents > 0 ? gatewayFeeCents / 100 : split.gatewayFee,
        platformShare: split.platformShare,
        musicianShare: split.musicianShare,
        idempotencyKey: `webhook-${mpPaymentId}`,
        statusDetail: mpPayment.status_detail ?? null,
      },
    });
    isNewRecord = true;
  }

  if (payment.status === "APPROVED" && !isNewRecord) {
    // Notificação repetida de um pagamento já confirmado.
    return NextResponse.json({ received: true, alreadyProcessed: true });
  }

  if (status === "APPROVED") {
    // A contratação pode ter sido cancelada enquanto o pagamento estava
    // em análise: aprovar não faz sentido — estorna o valor ao cliente
    // em vez de confirmar o pagamento.
    const bookingForPayment = await prisma.booking.findUnique({
      where: { id: payment.bookingId },
      select: { status: true },
    });
    if (bookingForPayment?.status === "CANCELLED") {
      await prisma.mercadoPagoPayment.update({
        where: { id: payment.id },
        data: {
          status: "APPROVED",
          gatewayFee: gatewayFeeCents > 0 ? gatewayFeeCents / 100 : payment.gatewayFee,
          statusDetail: mpPayment.status_detail ?? null,
        },
      });
      const refund = await refundApprovedCardPayment(payment.bookingId);
      return NextResponse.json({ received: true, bookingCancelled: true, cardRefund: refund });
    }

    const updated = await confirmApprovedCardPayment({
      bookingId: payment.bookingId,
      mercadoPagoPaymentId: payment.id,
      gatewayFeeCents: gatewayFeeCents > 0 ? gatewayFeeCents : null,
    });
    return NextResponse.json({
      received: true,
      bookingPaid: updated !== null,
    });
  }

  // Demais status (rejeitado, cancelado, em análise...): só registra,
  // sem mexer no booking — que continua aguardando pagamento.
  await prisma.mercadoPagoPayment.update({
    where: { id: payment.id },
    data: {
      status,
      gatewayFee: gatewayFeeCents > 0 ? gatewayFeeCents / 100 : payment.gatewayFee,
      statusDetail: mpPayment.status_detail ?? null,
    },
  });
  return NextResponse.json({ received: true, status });
}
