import { NextResponse } from "next/server";
import { z } from "zod";
import { UTApi } from "uploadthing/server";
import { prisma } from "@/lib/prisma";
import { requireMusician } from "@/lib/repertorio/auth";
import {
  PLAYBACK_MAX_BYTES,
  PLAYBACK_MAX_LABEL,
  isPlaybackAudioType,
} from "@/lib/repertorio/playback";
import {
  deleteStoredPlaybackFile,
  safeUploadErrorDetail,
} from "@/lib/repertorio/playback-storage";

type RouteContext = { params: { id: string } };

const idSchema = z.string().trim().min(1).max(128);

const playbackSelect = {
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

function downloadFileName(name: string | null | undefined, fallback: string): string {
  const clean = (name ?? "").replace(/[\\/:*?"<>|]/g, "").trim();
  return clean || fallback;
}

async function findOwnedSong(songId: string, musicianId: string) {
  return prisma.repertoireSong.findFirst({
    where: { id: songId, musicianId },
    select: {
      id: true,
      deletedAt: true,
      playbackUrl: true,
      playbackName: true,
      playbackSizeBytes: true,
    },
  });
}

// GET — download do playback. O arquivo é servido por aqui (com o login do
// dono verificado) em vez de expor a URL direta do UploadThing: o download
// sai como anexo e a URL hospedada nunca aparece em páginas públicas.
export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const id = idSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Cifra inválida" }, { status: 400 });

  const song = await findOwnedSong(id.data, auth.musicianId);
  if (!song || song.deletedAt) {
    return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  }
  if (!song.playbackUrl) {
    return NextResponse.json({ error: "Esta cifra não tem playback" }, { status: 404 });
  }

  let upstream: globalThis.Response;
  try {
    upstream = await fetch(song.playbackUrl);
  } catch {
    return NextResponse.json(
      { error: "Não foi possível baixar o playback agora. Tente novamente." },
      { status: 502 },
    );
  }
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json(
      { error: "Não foi possível baixar o playback agora. Tente novamente." },
      { status: 502 },
    );
  }

  const headers = new Headers();
  headers.set("Content-Type", upstream.headers.get("content-type") ?? "audio/mpeg");
  headers.set(
    "Content-Disposition",
    `attachment; filename="${downloadFileName(song.playbackName, "playback.mp3")}"`,
  );
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);

  return new Response(upstream.body, { headers });
}

// POST — envia (ou troca) o playback da cifra: MP3 ou WAV, até 16 MB, um
// arquivo por cifra. O arquivo antigo, se houver, é removido do
// armazenamento depois que o novo é salvo.
export async function POST(req: Request, { params }: RouteContext) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const id = idSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Cifra inválida" }, { status: 400 });

  const song = await findOwnedSong(id.data, auth.musicianId);
  if (!song) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  if (song.deletedAt) {
    return NextResponse.json({ error: "Restaure a cifra antes de alterar o playback" }, { status: 409 });
  }

  let file: unknown;
  try {
    const formData = await req.formData();
    file = formData.get("file");
  } catch {
    return NextResponse.json({ error: "Arquivo obrigatório" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Arquivo obrigatório" }, { status: 400 });
  }
  if (!isPlaybackAudioType(file.type)) {
    return NextResponse.json(
      { error: "Formato não permitido. Envie um playback em MP3 ou WAV." },
      { status: 400 },
    );
  }
  if (file.size > PLAYBACK_MAX_BYTES) {
    return NextResponse.json(
      { error: `Arquivo excede o tamanho máximo permitido (${PLAYBACK_MAX_LABEL}).` },
      { status: 400 },
    );
  }
  if (!process.env.UPLOADTHING_TOKEN) {
    console.error(
      "[playback][POST] UPLOADTHING_TOKEN ausente — configure o token v7 do UploadThing na Vercel (Production) e redeploye; as variáveis antigas UPLOADTHING_SECRET/UPLOADTHING_APP_ID não são lidas",
    );
    return NextResponse.json(
      { error: "Falha ao hospedar o arquivo. Verifique a configuração do serviço de mídia." },
      { status: 500 },
    );
  }

  let uploadedUrl: string | undefined;
  try {
    const utapi = new UTApi();
    const upload = (await utapi.uploadFiles(file)) as {
      data?: { url?: string } | null;
      error?: unknown;
    } | null;
    uploadedUrl = upload?.data?.url;
    if (!uploadedUrl) {
      console.error(
        `[playback][POST] UTApi.uploadFiles sem URL file=${file.name} type=${file.type} size=${file.size} error=${safeUploadErrorDetail(upload?.error)}`,
      );
      return NextResponse.json({ error: "Falha ao hospedar o arquivo" }, { status: 502 });
    }
  } catch (uploadError) {
    console.error(
      `[playback][POST] erro no upload file=${file.name} type=${file.type} size=${file.size}:`,
      uploadError,
    );
    return NextResponse.json({ error: "Falha ao enviar o playback" }, { status: 502 });
  }

  const previousUrl = song.playbackUrl;
  const updated = await prisma.repertoireSong.updateMany({
    where: { id: id.data, musicianId: auth.musicianId, deletedAt: null },
    data: { playbackUrl: uploadedUrl, playbackName: file.name, playbackSizeBytes: file.size },
  });
  if (!updated.count) {
    await deleteStoredPlaybackFile(uploadedUrl);
    return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  }
  // O arquivo antigo sai do armazenamento; se falhar, só fica órfão lá.
  await deleteStoredPlaybackFile(previousUrl);

  const updatedSong = await prisma.repertoireSong.findFirst({
    where: { id: id.data, musicianId: auth.musicianId },
    select: playbackSelect,
  });
  if (!updatedSong) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  return NextResponse.json({ song: updatedSong });
}

// DELETE — remove o playback da cifra (campos + arquivo hospedado).
export async function DELETE(_request: Request, { params }: RouteContext) {
  const auth = await requireMusician();
  if ("error" in auth) return auth.error;

  const id = idSchema.safeParse(params.id);
  if (!id.success) return NextResponse.json({ error: "Cifra inválida" }, { status: 400 });

  const song = await findOwnedSong(id.data, auth.musicianId);
  if (!song) return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  if (song.deletedAt) {
    return NextResponse.json({ error: "Restaure a cifra antes de alterar o playback" }, { status: 409 });
  }
  if (!song.playbackUrl) {
    return NextResponse.json({ error: "Esta cifra não tem playback" }, { status: 404 });
  }

  const removed = await prisma.repertoireSong.updateMany({
    where: { id: id.data, musicianId: auth.musicianId, deletedAt: null },
    data: { playbackUrl: null, playbackName: null, playbackSizeBytes: null },
  });
  if (!removed.count) {
    return NextResponse.json({ error: "Cifra não encontrada" }, { status: 404 });
  }
  await deleteStoredPlaybackFile(song.playbackUrl);

  return NextResponse.json({ ok: true });
}
