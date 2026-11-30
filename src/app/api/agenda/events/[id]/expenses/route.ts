import { NextResponse } from "next/server";
import {
  agendaExpenseDeleteSchema,
  agendaExpenseSchema,
  agendaIdSchema,
  dateFromInput,
  parseAgendaJson,
  requireAgendaMusician,
} from "@/lib/agenda";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: { id: string } };

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;
  const eventId = agendaIdSchema.safeParse(params.id);
  if (!eventId.success) return NextResponse.json({ error: "Evento inválido" }, { status: 400 });

  const parsed = await parseAgendaJson(request, agendaExpenseSchema);
  if ("response" in parsed) return parsed.response;

  const event = await prisma.agendaEvent.findFirst({
    where: { id: eventId.data, musicianId: auth.musicianId },
    select: { id: true },
  });
  if (!event) return NextResponse.json({ error: "Evento não encontrado" }, { status: 404 });

  const expense = await prisma.agendaExpense.create({
    data: {
      eventId: event.id,
      category: parsed.data.category,
      description: parsed.data.description,
      amount: parsed.data.amount,
      date: dateFromInput(parsed.data.date),
    },
  });
  return NextResponse.json({ expense }, { status: 201 });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;
  const eventId = agendaIdSchema.safeParse(params.id);
  if (!eventId.success) return NextResponse.json({ error: "Evento inválido" }, { status: 400 });

  const parsed = await parseAgendaJson(request, agendaExpenseDeleteSchema);
  if ("response" in parsed) return parsed.response;

  const event = await prisma.agendaEvent.findFirst({
    where: { id: eventId.data, musicianId: auth.musicianId },
    select: { id: true },
  });
  if (!event) return NextResponse.json({ error: "Evento não encontrado" }, { status: 404 });

  const deleted = await prisma.agendaExpense.deleteMany({
    where: { id: parsed.data.expenseId, eventId: event.id },
  });
  if (!deleted.count)
    return NextResponse.json({ error: "Despesa não encontrada" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
