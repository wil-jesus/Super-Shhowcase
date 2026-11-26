import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { FOLDER_COLOR_ORDER } from "@/lib/repertorio/colors";
import { requireMusician } from "@/lib/repertorio/auth";

const folderSchema = z
  .object({ name: z.string().trim().min(1).max(40), color: z.enum(FOLDER_COLOR_ORDER) })
  .strict();

export async function GET() {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const folders = await prisma.repertoireFolder.findMany({
    where: { musicianId: auth.musicianId },
    orderBy: { position: "asc" },
    select: {
      id: true,
      name: true,
      color: true,
      _count: { select: { songs: { where: { deletedAt: null } } } },
    },
  });
  return NextResponse.json({ folders });
}

export async function POST(req: Request) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const parsed = folderSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }

  const count = await prisma.repertoireFolder.count({
    where: { musicianId: auth.musicianId },
  });
  const folder = await prisma.repertoireFolder.create({
    data: { ...parsed.data, musicianId: auth.musicianId, position: count },
    select: { id: true, name: true, color: true },
  });
  return NextResponse.json({ folder }, { status: 201 });
}
