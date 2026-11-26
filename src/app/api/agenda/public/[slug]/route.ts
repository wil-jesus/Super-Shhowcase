import { NextResponse } from "next/server";
import { agendaSlugSchema } from "@/lib/agenda";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: { params: { slug: string } }) {
  const slug = agendaSlugSchema.safeParse(params.slug);
  if (!slug.success) return NextResponse.json({ error: "Agenda não encontrada" }, { status: 404 });

  const share = await prisma.agendaShare.findUnique({
    where: { slug: slug.data },
    select: {
      enabled: true,
      musician: {
        select: {
          stageName: true,
          musicianCard: { select: { fileUrl: true, fileType: true } },
          agendaEvents: {
            where: { isPublic: true },
            orderBy: [{ date: "asc" }, { startTime: "asc" }],
            select: {
              id: true,
              title: true,
              date: true,
              startTime: true,
              endTime: true,
              venueName: true,
              city: true,
              state: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!share?.enabled)
    return NextResponse.json({ error: "Agenda não encontrada" }, { status: 404 });
  return NextResponse.json({
    musician: { stageName: share.musician.stageName },
    card: share.musician.musicianCard
      ? {
          fileUrl: share.musician.musicianCard.fileUrl,
          fileType: share.musician.musicianCard.fileType,
        }
      : null,
    events: share.musician.agendaEvents.map((event) => ({
      id: event.id,
      title: event.title,
      date: event.date,
      startTime: event.startTime,
      endTime: event.endTime,
      venueName: event.venueName,
      city: event.city,
      state: event.state,
      status: event.status,
    })),
  });
}
