import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import {
  agendaEventCreateSchema,
  agendaEventsQuerySchema,
  asDateRange,
  dateFromInput,
  ensureMonthlyNotice,
  parseAgendaJson,
  parseAgendaQuery,
  requireAgendaMusician,
  toEventCreateData,
} from "@/lib/agenda";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  const query = parseAgendaQuery(new URL(request.url).searchParams, agendaEventsQuerySchema);
  if ("response" in query) return query.response;

  await ensureMonthlyNotice(auth.musicianId, auth.userId);

  const where: Prisma.AgendaEventWhereInput = { musicianId: auth.musicianId };
  if (query.data.from || query.data.to) {
    where.date = asDateRange(query.data.from, query.data.to);
  }
  if (query.data.city) {
    where.city = { contains: query.data.city, mode: "insensitive" };
  }
  if (query.data.status) where.status = query.data.status;

  const [events, total] = await Promise.all([
    prisma.agendaEvent.findMany({
      where,
      include: { expenses: { orderBy: { date: "asc" } } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      skip: (query.data.page - 1) * query.data.pageSize,
      take: query.data.pageSize,
    }),
    prisma.agendaEvent.count({ where }),
  ]);

  return NextResponse.json({
    data: events,
    pagination: { page: query.data.page, pageSize: query.data.pageSize, total },
  });
}

export async function POST(request: Request) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  const parsed = await parseAgendaJson(request, agendaEventCreateSchema);
  if ("response" in parsed) return parsed.response;

  const event = await prisma.agendaEvent.create({
    data: toEventCreateData(parsed.data, auth.musicianId),
  });
  return NextResponse.json({ event }, { status: 201 });
}
