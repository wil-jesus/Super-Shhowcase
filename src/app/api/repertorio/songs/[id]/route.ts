import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireMusician } from "@/lib/repertorio/auth";
import { deleteStoredPlaybackFile } from "@/lib/repertorio/playback-storage";

type RouteContext = { params: { id: string } };

const idSchema = z.string().trim().min(1).max(128);
const patchSchema = z
  .object({
    position: z.number().int().min(0).optional(),
    folderId: z.string().trim().min(1).nullable().optional(),
    restore: z.literal(true).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Informe uma alteração")
  .refine(
    (value) => !value.restore || (value.position === undefined && value.folderId === undefined),
    "Restaure a cifra separadamente"
  );

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const id = idSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Cifra inválida" }, { status: 400 });
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }

  const song = await prisma.repertoireSong.findFirst({
    where: { id: id.data, musicianId: auth.musicianId },
    select: { id: true, deletedAt: true },
  });
  if (!song) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });

  if (parsed.data.restore) {
    if (!song.deletedAt) {
      return NextResponse.json({ error: "A cifra já está ativa" }, { status: 409 });
    }
    const restored = await prisma.repertoireSong.updateMany({
      where: { id: id.data, musicianId: auth.musicianId, deletedAt: { not: null } },
      data: { deletedAt: null },
    });
    if (!restored.count) {
      return NextResponse.json({ error: "Cifra não encontrada na lixeira" }, { status: 404 });
    }
  } else {
    if (song.deletedAt) {
      return NextResponse.json({ error: "Restaure a cifra antes de alterá-la" }, { status: 409 });
    }
    const { position, folderId } = parsed.data;
    if (folderId) {
      const folder = await prisma.repertoireFolder.findFirst({
        where: { id: folderId, musicianId: auth.musicianId },
        select: { id: true },
      });
      if (!folder) return NextResponse.json({ error: "Pasta inválida" }, { status: 400 });
    }

    const updated = await prisma.repertoireSong.updateMany({
      where: { id: id.data, musicianId: auth.musicianId, deletedAt: null },
      data: {
        ...(position === undefined ? {} : { position }),
        ...(folderId === undefined ? {} : { folderId }),
      },
    });
    if (!updated.count) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  }

  const updatedSong = await prisma.repertoireSong.findFirst({
    where: { id: id.data, musicianId: auth.musicianId },
    select: {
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
    },
  });
  if (!updatedSong) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  return NextResponse.json({ song: updatedSong });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const id = idSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Cifra inválida" }, { status: 400 });

  const song = await prisma.repertoireSong.findFirst({
    where: { id: id.data, musicianId: auth.musicianId },
    select: { id: true, deletedAt: true, playbackUrl: true },
  });
  if (!song) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });

  const permanent = new URL(request.url).searchParams.get("permanent") === "1";
  if (permanent) {
    if (!song.deletedAt) {
      return NextResponse.json(
        { error: "Envie a cifra para a lixeira antes de excluí-la definitivamente" },
        { status: 409 }
      );
    }
    const deleted = await prisma.repertoireSong.deleteMany({
      where: { id: id.data, musicianId: auth.musicianId, deletedAt: { not: null } },
    });
    if (!deleted.count) {
      return NextResponse.json({ error: "Cifra não encontrada na lixeira" }, { status: 404 });
    }
    // Os campos do playback morrem com a cifra; o arquivo hospedado sai
    // do armazenamento (best-effort, não bloqueia a exclusão).
    await deleteStoredPlaybackFile(song.playbackUrl);
  } else {
    if (song.deletedAt) {
      return NextResponse.json({ error: "A cifra já está na lixeira" }, { status: 409 });
    }
    const trashed = await prisma.repertoireSong.updateMany({
      where: { id: id.data, musicianId: auth.musicianId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!trashed.count) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
