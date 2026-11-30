import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { agendaShareUpdateSchema, parseAgendaJson, requireAgendaMusician } from "@/lib/agenda";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  const share = await prisma.agendaShare.findUnique({
    where: { musicianId: auth.musicianId },
    select: { slug: true, enabled: true },
  });
  return NextResponse.json({ enabled: share?.enabled ?? false, slug: share?.slug ?? null });
}

export async function PUT(request: Request) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  const parsed = await parseAgendaJson(request, agendaShareUpdateSchema);
  if ("response" in parsed) return parsed.response;

  const generatedSlug = () => randomBytes(32).toString("base64url");
  const existing = await prisma.agendaShare.findUnique({
    where: { musicianId: auth.musicianId },
    select: { musicianId: true },
  });
  const slug = !existing || parsed.data.regenerate ? generatedSlug() : undefined;
  const share = await prisma.agendaShare.upsert({
    where: { musicianId: auth.musicianId },
    create: {
      musicianId: auth.musicianId,
      slug: slug ?? generatedSlug(),
      enabled: parsed.data.enabled,
    },
    update: {
      enabled: parsed.data.enabled,
      ...(slug ? { slug } : {}),
    },
    select: { slug: true, enabled: true },
  });
  return NextResponse.json({ share });
}
