import { NextResponse } from "next/server";
import {
  agendaEventUpdateSchema,
  agendaIdSchema,
  parseAgendaJson,
  requireAgendaMusician,
  toEventUpdateData,
} from "@/lib/agenda";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: { id: string } };

export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;
  const id = agendaIdSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Evento inválido" }, { status: 400 });

  const event = await prisma.agendaEvent.findFirst({
    where: { id: id.data, musicianId: auth.musicianId },
    include: { expenses: { orderBy: { date: "asc" } } },
  });
  if (!event) return NextResponse.json({ error: "Evento não encontrado" }, { status: 404 });
  return NextResponse.json({ event });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;
  const id = agendaIdSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Evento inválido" }, { status: 400 });

  const parsed = await parseAgendaJson(request, agendaEventUpdateSchema);
  if ("response" in parsed) return parsed.response;

  const updated = await prisma.agendaEvent.updateMany({
    where: { id: id.data, musicianId: auth.musicianId },
    data: toEventUpdateData(parsed.data),
  });
  if (!updated.count) return NextResponse.json({ error: "Evento não encontrado" }, { status: 404 });

  const event = await prisma.agendaEvent.findFirst({
    where: { id: id.data, musicianId: auth.musicianId },
    include: { expenses: { orderBy: { date: "asc" } } },
  });
  return NextResponse.json({ event });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;
  const id = agendaIdSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Evento inválido" }, { status: 400 });

  const deleted = await prisma.agendaEvent.deleteMany({
    where: { id: id.data, musicianId: auth.musicianId },
  });
  if (!deleted.count) return NextResponse.json({ error: "Evento não encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
