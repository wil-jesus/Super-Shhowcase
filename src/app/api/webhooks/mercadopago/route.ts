import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPayableValue } from "@/lib/booking-flow";
import {
  calculateCardSplit,
  confirmApprovedCardPayment,
  getFirstOrderPayment,
  getMercadoPagoOrderClient,
  mapMercadoPagoStatus,
  refundApprovedCardPayment,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/mercadopago";

// POST /api/webhooks/mercadopago — notificações da Orders API do Mercado Pago.
// Sem sessão: a autenticidade vem da assinatura `x-signature` (HMAC-SHA256
// com a chave secreta da configuração de webhooks). Sem assinatura válida,
// 401 e nada é processado.
//
// O painel do Mercado Pago tem que estar configurado para o evento
// **Order (Mercado Pago)** — a notificação chega com `type=order` (ou
// `orders_v2`) na query e `data.id` com o id da order (`ORD...`). A
// assinatura é validada com o id em minúsculas, como exige a doc de
// notificações da Orders API (ver `verifyMercadoPagoWebhookSignature`).
// O corpo da notificação já traz a order, mas a rota busca a order de
// novo (`GET /v1/orders/{id}`) para trabalhar com o estado atual.
//
// O Mercado Pago pode reenviar a mesma notificação: a confirmação é
// idempotente — a transição para PAID usa o status atual como condição, e
// uma notificação repetida de uma order já aprovada não faz nada.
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

  // Só notificações de order interessam a esta rota.
  if ((type !== "order" && type !== "orders_v2") || !dataId) {
    return NextResponse.json({ received: true, ignored: true });
  }

  let mpOrder;
  try {
    mpOrder = await getMercadoPagoOrderClient().get({ id: dataId });
  } catch (error) {
    console.error("[webhook-mercadopago] falha ao buscar order", dataId, error);
    return NextResponse.json({ error: "Não foi possível confirmar o pagamento" }, { status: 502 });
  }

  const mpOrderId = String(mpOrder.id);
  const status = mapMercadoPagoStatus(mpOrder.status);
  const firstPayment = getFirstOrderPayment(mpOrder);
  // A Orders API não devolve a taxa do gateway: o split usa a estimativa
  // de 4,48% (ver `src/lib/mercadopago.ts`).

  let payment = await prisma.mercadoPagoPayment.findUnique({
    where: { mpPaymentId: mpOrderId },
  });
  let isNewRecord = false;

  if (!payment) {
    // Recuperação: a notificação chegou antes (ou sem) o registro da
    // cobrança — recria o vínculo pelo external_reference (id do booking).
    const bookingId =
      typeof mpOrder.external_reference === "string" ? mpOrder.external_reference : null;
    if (!bookingId) {
      console.warn("[webhook-mercadopago] order sem vínculo com contratação", mpOrderId);
      return NextResponse.json({ received: true, ignored: true });
    }
    const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking || !hasPayableValue(booking.value)) {
      console.warn("[webhook-mercadopago] contratação inválida para a order", mpOrderId, bookingId);
      return NextResponse.json({ received: true, ignored: true });
    }
    const split = calculateCardSplit(booking.value);
    payment = await prisma.mercadoPagoPayment.create({
      data: {
        bookingId,
        mpPaymentId: mpOrderId,
        status,
        paymentMethod: firstPayment?.payment_method?.type === "pix" ? "pix" : "card",
        amount: Number(booking.value),
        gatewayFee: split.gatewayFee,
        platformShare: split.platformShare,
        musicianShare: split.musicianShare,
        idempotencyKey: `webhook-${mpOrderId}`,
        statusDetail: firstPayment?.status_detail ?? mpOrder.status_detail ?? null,
      },
    });
    isNewRecord = true;
  }

  if (payment.status === "APPROVED" && !isNewRecord) {
    // Notificação repetida de uma order já confirmada.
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
          statusDetail: firstPayment?.status_detail ?? mpOrder.status_detail ?? null,
        },
      });
      const refund = await refundApprovedCardPayment(payment.bookingId);
      return NextResponse.json({ received: true, bookingCancelled: true, cardRefund: refund });
    }

    const updated = await confirmApprovedCardPayment({
      bookingId: payment.bookingId,
      mercadoPagoPaymentId: payment.id,
      gatewayFeeCents: null,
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
      statusDetail: firstPayment?.status_detail ?? mpOrder.status_detail ?? null,
    },
  });
  return NextResponse.json({ received: true, status });
}
