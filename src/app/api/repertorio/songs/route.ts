import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireMusician } from "@/lib/repertorio/auth";

const createSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    artist: z.string().trim().max(120).nullable().optional(),
    musicalKey: z.string().trim().max(10).nullable().optional(),
    content: z.string().max(50000).default(""),
    folderId: z.string().trim().min(1).nullable().optional(),
  })
  .strict();

const songSelect = {
  id: true,
  title: true,
  artist: true,
  musicalKey: true,
  content: true,
  folderId: true,
  position: true,
  deletedAt: true,
  playbackUrl: true,
  playbackName: true,
  playbackSizeBytes: true,
} as const;

export async function GET(req: Request) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const searchParams = new URL(req.url).searchParams;
  const trash = searchParams.get("trash") === "1";
  const folderId = searchParams.get("folderId");
  const where: Prisma.RepertoireSongWhereInput = {
    musicianId: auth.musicianId,
    deletedAt: trash ? { not: null } : null,
  };
  if (!trash && folderId === "none") where.folderId = null;
  else if (!trash && folderId) where.folderId = folderId;

  const songs = await prisma.repertoireSong.findMany({
    where,
    orderBy: [{ position: "asc" }, { title: "asc" }],
    select: songSelect,
  });
  return NextResponse.json({ songs });
}

export async function POST(req: Request) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }
  if (parsed.data.folderId) {
    const folder = await prisma.repertoireFolder.findFirst({
      where: { id: parsed.data.folderId, musicianId: auth.musicianId },
      select: { id: true },
    });
    if (!folder) return NextResponse.json({ error: "Pasta inválida" }, { status: 400 });
  }

  const count = await prisma.repertoireSong.count({
    where: { musicianId: auth.musicianId, deletedAt: null },
  });
  const song = await prisma.repertoireSong.create({
    data: { ...parsed.data, musicianId: auth.musicianId, position: count },
    select: songSelect,
  });
  return NextResponse.json({ song }, { status: 201 });
}
