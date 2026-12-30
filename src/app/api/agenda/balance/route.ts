import { AgendaExpenseCategory, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { agendaBalanceQuerySchema, parseAgendaQuery, requireAgendaMusician } from "@/lib/agenda";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  const query = parseAgendaQuery(new URL(request.url).searchParams, agendaBalanceQuerySchema);
  if ("response" in query) return query.response;

  const now = new Date();
  const year = query.data.year ?? now.getUTCFullYear();
  const startMonth =
    query.data.period === "year"
      ? 0
      : query.data.period === "quarter"
        ? ((query.data.quarter ?? Math.floor(now.getUTCMonth() / 3) + 1) - 1) * 3
        : (query.data.month ?? now.getUTCMonth() + 1) - 1;
  const monthCount = query.data.period === "year" ? 12 : query.data.period === "quarter" ? 3 : 1;
  const from = new Date(Date.UTC(year, startMonth, 1));
  const to = new Date(Date.UTC(year, startMonth + monthCount, 1));
  const eventWhere: Prisma.AgendaEventWhereInput = {
    musicianId: auth.musicianId,
    status: "DONE",
    date: { gte: from, lt: to },
    ...(query.data.city ? { city: { contains: query.data.city, mode: "insensitive" } } : {}),
  };
  const expenseWhere: Prisma.AgendaExpenseWhereInput = {
    date: { gte: from, lt: to },
    event: {
      is: {
        musicianId: auth.musicianId,
        ...(query.data.city ? { city: { contains: query.data.city, mode: "insensitive" } } : {}),
      },
    },
  };

  // Receita de contratações pagas no período: antes o balanço somava só
  // AgendaEvent DONE (criados manualmente), e Booking nunca virava
  // AgendaEvent — então um show pago via plataforma não aparecia aqui.
  const bookingWhere: Prisma.BookingWhereInput = {
    musicianId: auth.musicianId,
    status: "PAID",
    paidAt: { gte: from, lt: to },
    ...(query.data.city
      ? { event: { is: { addressLabel: { contains: query.data.city, mode: "insensitive" } } } }
      : {}),
  };

  const [income, paidBookings, totalExpense, expensesByCategory, showCount, cities, expensesByEvent] =
    await Promise.all([
      prisma.agendaEvent.aggregate({ where: eventWhere, _sum: { fee: true } }),
      prisma.booking.aggregate({ where: bookingWhere, _sum: { netAmount: true }, _count: { _all: true } }),
      prisma.agendaExpense.aggregate({ where: expenseWhere, _sum: { amount: true } }),
      prisma.agendaExpense.groupBy({
        by: ["category"],
        where: expenseWhere,
        _sum: { amount: true },
      }),
      prisma.agendaEvent.count({ where: eventWhere }),
      prisma.agendaEvent.groupBy({
        by: ["city"],
        where: eventWhere,
        _count: { city: true },
      }),
      prisma.agendaExpense.groupBy({
        by: ["eventId"],
        where: expenseWhere,
        _sum: { amount: true },
      }),
    ]);
  const eventIds = expensesByEvent.map((row) => row.eventId);
  const expenseEventDetails = eventIds.length
    ? await prisma.agendaEvent.findMany({
        where: { id: { in: eventIds }, musicianId: auth.musicianId },
        select: { id: true, title: true, date: true, city: true, state: true, status: true },
      })
    : [];

  const bookingRevenue = paidBookings._sum.netAmount ?? new Prisma.Decimal(0);
  const revenue = (income._sum.fee ?? new Prisma.Decimal(0)).add(bookingRevenue);
  const costs = totalExpense._sum.amount ?? new Prisma.Decimal(0);
  const categoryTotals = new Map(
    expensesByCategory.map((row) => [row.category, row._sum.amount ?? new Prisma.Decimal(0)])
  );
  const eventCostTotals = new Map(
    expensesByEvent.map((row) => [row.eventId, row._sum.amount ?? new Prisma.Decimal(0)])
  );

  return NextResponse.json({
    period: {
      type: query.data.period,
      year,
      ...(query.data.period === "month" ? { month: startMonth + 1 } : {}),
      ...(query.data.period === "quarter" ? { quarter: Math.floor(startMonth / 3) + 1 } : {}),
      from: from.toISOString().slice(0, 10),
      to: new Date(to.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    },
    revenue: revenue.toFixed(2),
    bookingRevenue: bookingRevenue.toFixed(2),
    paidBookingCount: paidBookings._count._all,
    costsByCategory: Object.values(AgendaExpenseCategory).map((category) => ({
      category,
      amount: (categoryTotals.get(category) ?? new Prisma.Decimal(0)).toFixed(2),
    })),
    expenseEvents: expenseEventDetails.map((event) => ({
      eventId: event.id,
      title: event.title,
      date: event.date,
      city: event.city,
      state: event.state,
      status: event.status,
      amount: (eventCostTotals.get(event.id) ?? new Prisma.Decimal(0)).toFixed(2),
    })),
    totalCosts: costs.toFixed(2),
    profit: revenue.minus(costs).toFixed(2),
    showCount,
    cityCount: cities.length,
  });
}
