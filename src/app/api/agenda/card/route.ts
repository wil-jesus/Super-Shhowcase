import { NextResponse } from "next/server";
import { UTApi } from "uploadthing/server";
import { z } from "zod";
import { requireAgendaMusician } from "@/lib/agenda";
import { prisma } from "@/lib/prisma";

const MAX_CARD_SIZE = 10 * 1024 * 1024;
const uploadFormSchema = z
  .object({
    files: z
      .array(z.instanceof(File))
      .length(1)
      .refine(([file]) => file.size > 0, "O arquivo não pode estar vazio")
      .refine(([file]) => file.size <= MAX_CARD_SIZE, "O arquivo deve ter até 10 MiB"),
  })
  .strict();

type CardFileType = "PNG" | "JPG" | "PDF";

function identifyCard(
  bytes: Uint8Array
): { type: CardFileType; mime: string; extension: string } | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { type: "PNG", mime: "image/png", extension: "png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { type: "JPG", mime: "image/jpeg", extension: "jpg" };
  }
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { type: "PDF", mime: "application/pdf", extension: "pdf" };
  }
  return null;
}

function fileKeyFromUrl(url: string) {
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    return segments.length ? decodeURIComponent(segments[segments.length - 1]) : null;
  } catch {
    return null;
  }
}

async function removeStoredFile(url: string) {
  const key = fileKeyFromUrl(url);
  if (!key) {
    console.warn("[agenda-card] Não foi possível identificar o arquivo antigo no armazenamento.");
    return;
  }
  try {
    const result = await new UTApi().deleteFiles(key);
    if (!result.success) {
      console.warn("[agenda-card] O armazenamento não confirmou a remoção do arquivo antigo.");
    }
  } catch (error) {
    console.warn("[agenda-card] Falha ao remover arquivo antigo do armazenamento:", error);
  }
}

export async function GET() {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  const card = await prisma.musicianCard.findUnique({
    where: { musicianId: auth.musicianId },
    select: { fileUrl: true, fileType: true, sizeBytes: true },
  });
  return NextResponse.json({ card });
}

export async function POST(request: Request) {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Formulário inválido" }, { status: 400 });
  }

  const parsed = uploadFormSchema.safeParse({ files: formData.getAll("file") });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Envie um arquivo válido" },
      { status: 400 }
    );
  }
  const sourceFile = parsed.data.files[0];

  const bytes = new Uint8Array(await sourceFile.arrayBuffer());
  const detected = identifyCard(bytes);
  if (!detected) {
    return NextResponse.json(
      { error: "Formato inválido. Envie um PNG, JPG ou PDF válido" },
      { status: 400 }
    );
  }
  if (!process.env.UPLOADTHING_TOKEN) {
    return NextResponse.json({ error: "Serviço de upload indisponível" }, { status: 503 });
  }

  const baseName =
    sourceFile.name
      .replace(/\.[^.]*$/, "")
      .replace(/[^\w.-]/g, "_")
      .slice(0, 100) || "cartao";
  const file = new File([bytes], `${baseName}.${detected.extension}`, { type: detected.mime });
  const utapi = new UTApi();
  let uploadResult;
  try {
    uploadResult = await utapi.uploadFiles(file);
  } catch (error) {
    console.error("[agenda-card] Falha no upload:", error);
    return NextResponse.json({ error: "Não foi possível enviar o cartão" }, { status: 502 });
  }
  if (!("data" in uploadResult) || !uploadResult.data?.url) {
    console.error(
      "[agenda-card] O armazenamento recusou o upload:",
      "error" in uploadResult ? uploadResult.error : "URL ausente"
    );
    return NextResponse.json({ error: "Não foi possível armazenar o cartão" }, { status: 502 });
  }

  let previous: { fileUrl: string } | null;
  let card;
  try {
    previous = await prisma.musicianCard.findUnique({
      where: { musicianId: auth.musicianId },
      select: { fileUrl: true },
    });
    card = await prisma.musicianCard.upsert({
      where: { musicianId: auth.musicianId },
      create: {
        musicianId: auth.musicianId,
        fileUrl: uploadResult.data.url,
        fileType: detected.type,
        sizeBytes: bytes.byteLength,
      },
      update: {
        fileUrl: uploadResult.data.url,
        fileType: detected.type,
        sizeBytes: bytes.byteLength,
      },
    });
  } catch (error) {
    console.error("[agenda-card] Falha ao registrar o cartão:", error);
    const uploadedKey = fileKeyFromUrl(uploadResult.data.url);
    if (uploadedKey) {
      try {
        await utapi.deleteFiles(uploadedKey);
      } catch (cleanupError) {
        console.warn("[agenda-card] Falha ao remover upload não registrado:", cleanupError);
      }
    }
    return NextResponse.json({ error: "Não foi possível registrar o cartão" }, { status: 500 });
  }

  if (previous && previous.fileUrl !== card.fileUrl) await removeStoredFile(previous.fileUrl);
  return NextResponse.json({ card }, { status: 201 });
}

export async function DELETE() {
  const auth = await requireAgendaMusician();
  if ("response" in auth) return auth.response;

  const card = await prisma.musicianCard.findUnique({
    where: { musicianId: auth.musicianId },
    select: { fileUrl: true },
  });
  if (!card) return NextResponse.json({ error: "Cartão não encontrado" }, { status: 404 });

  await prisma.musicianCard.delete({ where: { musicianId: auth.musicianId } });
  await removeStoredFile(card.fileUrl);
  return NextResponse.json({ ok: true });
}
