import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Financeiro do músico: taxas da plataforma devidas e já pagas.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const musician = await prisma.musician.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (!musician) return NextResponse.json({ error: "Perfil de músico não encontrado" }, { status: 403 });

  const charges = await prisma.feeCharge.findMany({
    where: { musicianId: musician.id },
    orderBy: { createdAt: "desc" },
    include: {
      booking: {
        select: { id: true, value: true, netAmount: true, feeRate: true, status: true, event: { select: { title: true, date: true } } },
      },
    },
  });

  const sum = (status: "PENDING" | "PAID") =>
    charges.filter((charge) => charge.status === status).reduce((total, charge) => total + Number(charge.amount), 0);

  // "A receber": líquido das contratações já pagas pelo cliente (PAID) e
  // ainda não concluídas — o valor é liberado ao músico após o evento e a
  // confirmação do serviço. Antes esse total não existia em nenhuma rota.
  const toReceive = charges
    .filter((charge) => charge.booking?.status === "PAID")
    .reduce((total, charge) => total + Number(charge.booking?.netAmount ?? 0), 0);

  // Repasse das contratações pagas com cartão via Mercado Pago: o valor
  // fica na conta Mercado Pago da plataforma e o repasse ao músico
  // (musicianShare, 94% do líquido após a taxa do gateway) ainda é
  // manual. Não mexe nos valores do Pix (FeeCharge acima).
  type DecimalLike = { toNumber(): number };
  type CardPaymentShareRow = {
    status: string;
    // Os valores vêm do Prisma como Decimal (que tem toNumber());
    // o Number() em sumCard já os converte para os totais.
    musicianShare: number | string | DecimalLike;
    platformShare: number | string | DecimalLike;
    gatewayFee: number | string | DecimalLike;
  };
  const cardPayments: CardPaymentShareRow[] = await prisma.mercadoPagoPayment.findMany({
    where: {
      booking: { musicianId: musician.id },
      status: { in: ["APPROVED", "REFUNDED"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      booking: {
        select: { id: true, value: true, event: { select: { title: true, date: true } } },
      },
    },
  });

  const sumCard = (
    status: "APPROVED" | "REFUNDED",
    field: "musicianShare" | "platformShare" | "gatewayFee"
  ) =>
    cardPayments
      .filter((payment) => payment.status === status)
      .reduce((total, payment) => total + Number(payment[field]), 0);

  return NextResponse.json({
    charges,
    totals: { pending: sum("PENDING"), paid: sum("PAID"), toReceive },
    cardPayments,
    cardTotals: {
      musicianShare: sumCard("APPROVED", "musicianShare"),
      platformShare: sumCard("APPROVED", "platformShare"),
      gatewayFee: sumCard("APPROVED", "gatewayFee"),
      refundedMusicianShare: sumCard("REFUNDED", "musicianShare"),
    },
  });
}
