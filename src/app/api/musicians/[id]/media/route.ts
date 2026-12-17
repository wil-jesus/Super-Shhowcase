import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { UTApi } from "uploadthing/server";

type MediaType = "IMAGE" | "VIDEO" | "AUDIO";

const ALLOWED_TYPES: Record<MediaType, readonly string[]> = {
  IMAGE: ["image/jpeg", "image/png", "image/webp"],
  VIDEO: ["video/mp4", "video/webm"],
  AUDIO: ["audio/mpeg", "audio/wav"],
} as const;

const MAX_SIZE = {
  IMAGE: 5 * 1024 * 1024,
  VIDEO: 100 * 1024 * 1024,
  AUDIO: 20 * 1024 * 1024,
} as const;

function isMediaType(value: string): value is MediaType {
  return value === "IMAGE" || value === "VIDEO" || value === "AUDIO";
}

function inferMediaType(mimeType: string): MediaType | undefined {
  return (Object.keys(ALLOWED_TYPES) as MediaType[]).find((type) =>
    ALLOWED_TYPES[type].includes(mimeType)
  );
}

// O UploadThing identifica o arquivo pela key, que é o último segmento de https://.../f/<key>.
function fileKeyFromUrl(url: string): string | null {
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    return segments.length > 0 ? decodeURIComponent(segments[segments.length - 1]) : null;
  } catch {
    return null;
  }
}

// Descreve um erro para log sem expor segredos: só nome/mensagem/código,
// nunca o valor de UPLOADTHING_TOKEN nem o token v7.
function safeErrorDetail(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "object" && error !== null) {
    const e = error as Record<string, unknown>;
    const parts = ["message", "code", "status"]
      .map((key) =>
        typeof e[key] === "string" || typeof e[key] === "number" ? `${key}=${e[key]}` : null,
      )
      .filter(Boolean);
    if (parts.length > 0) return parts.join(" ");
    try {
      return JSON.stringify(error).slice(0, 500);
    } catch {
      return "[erro não serializável]";
    }
  }
  return String(error).slice(0, 500);
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const media = await prisma.media.findMany({
    where: { musicianId: params.id, type: { in: ["IMAGE", "VIDEO", "AUDIO"] } },
    select: { id: true, type: true, url: true },
  });

  return NextResponse.json({ data: media });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const musician = await prisma.musician.findUnique({ where: { id: params.id } });
  if (!musician) {
    return NextResponse.json({ error: "Músico não encontrado" }, { status: 404 });
  }

  const isOwner = musician.userId === session.user.id;
  const isAdmin = session.user.role === "ADMIN";
  if (!isOwner && !isAdmin) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  try {
    const formData = await req.formData();
    const files = formData.getAll("file");
    const typeValues = formData.getAll("type");
    if (files.length === 0) {
      return NextResponse.json({ error: "Arquivo obrigatório" }, { status: 400 });
    }

    if (!process.env.UPLOADTHING_TOKEN) {
      console.error(
        "[media][POST] UPLOADTHING_TOKEN ausente — configure o token v7 do UploadThing na Vercel (Production) e redeploye; as variáveis antigas UPLOADTHING_SECRET/UPLOADTHING_APP_ID não são lidas",
      );
      return NextResponse.json(
        {
          error: "Falha ao hospedar os arquivos. Verifique a configuração do serviço de mídia.",
          results: files.map((entry, index) => ({
            index,
            fileName: entry instanceof File ? entry.name : `Arquivo ${index + 1}`,
            error: "Serviço de mídia indisponível",
          })),
        },
        { status: 500 }
      );
    }

    type MediaRecord = Awaited<ReturnType<typeof prisma.media.create>>;
    const results: {
      index: number;
      fileName: string;
      media?: MediaRecord;
      error?: string;
      failureType?: "validation" | "upload";
    }[] = [];

    for (const [index, entry] of files.entries()) {
      if (!(entry instanceof File)) {
        results.push({
          index,
          fileName: `Arquivo ${index + 1}`,
          error: "Arquivo inválido",
          failureType: "validation",
        });
        continue;
      }

      const submittedType =
        typeValues.length === 1
          ? typeValues[0]
          : typeValues.length === files.length
            ? typeValues[index]
            : typeValues.length === 0
              ? null
              : undefined;
      const inferredType = inferMediaType(entry.type);
      const typeValue =
        submittedType === null
          ? inferredType
          : typeof submittedType === "string" && isMediaType(submittedType)
            ? submittedType
            : undefined;

      if (!typeValue || !ALLOWED_TYPES[typeValue].includes(entry.type)) {
        results.push({
          index,
          fileName: entry.name,
          error: typeValue ? "Formato de arquivo não permitido" : "Tipo de mídia inválido",
          failureType: "validation",
        });
        continue;
      }

      if (entry.size > MAX_SIZE[typeValue]) {
        results.push({
          index,
          fileName: entry.name,
          error: "Arquivo excede o tamanho máximo permitido",
          failureType: "validation",
        });
        continue;
      }

      try {
        const utapi = new UTApi();
        const upload = (await utapi.uploadFiles(entry)) as {
          data?: { url?: string } | null;
          error?: unknown;
        } | null;
        const uploadedUrl = upload?.data?.url;

        if (!uploadedUrl) {
          console.error(
            `[media][POST] UTApi.uploadFiles sem URL file=${entry.name} type=${entry.type} size=${entry.size} error=${safeErrorDetail(upload?.error)}`,
          );
          results.push({
            index,
            fileName: entry.name,
            error: "Falha ao hospedar o arquivo",
            failureType: "upload",
          });
          continue;
        }

        const media = await prisma.media.create({
          data: { musicianId: params.id, type: typeValue, url: uploadedUrl },
        });
        // A primeira imagem enviada vira o avatar do perfil automaticamente,
        // para a foto não ficar só no Portfólio sem aparecer no perfil público.
        // Best-effort: se a atualização do avatar falhar, o upload da mídia
        // continua válido (o músico ainda pode definir a foto manualmente).
        if (typeValue === "IMAGE" && !musician.photoUrl) {
          try {
            await prisma.musician.update({
              where: { id: params.id },
              data: { photoUrl: uploadedUrl },
            });
          } catch (avatarError) {
            console.warn("[media][POST] não foi possível definir o avatar automaticamente:", avatarError);
          }
        }
        results.push({ index, fileName: entry.name, media });
      } catch (uploadError) {
        console.error(`[media][POST] erro no upload file=${entry.name} type=${entry.type} size=${entry.size}:`, uploadError);
        results.push({
          index,
          fileName: entry.name,
          error: "Falha ao enviar ou registrar o arquivo",
          failureType: "upload",
        });
      }
    }

    const uploaded = results.flatMap((result) => (result.media ? [result.media] : []));
    const failures = results.filter((result) => result.error);
    const status = failures.length === 0
      ? 201
      : uploaded.length > 0
        ? 207
        : results.every((result) => result.failureType === "validation")
          ? 400
          : 502;
    const responseResults = results.map(({ failureType: _failureType, ...result }) => result);

    return NextResponse.json(
      {
        ...(uploaded.length === 1 ? { media: uploaded[0] } : { media: uploaded }),
        results: responseResults,
        ...(failures.length > 0 ? { errors: responseResults.filter((result) => result.error) } : {}),
      },
      { status }
    );
  } catch (error) {
    console.error("[media][POST] erro inesperado:", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const musician = await prisma.musician.findUnique({ where: { id: params.id } });
  if (!musician) {
    return NextResponse.json({ error: "Músico não encontrado" }, { status: 404 });
  }

  const isOwner = musician.userId === session.user.id;
  const isAdmin = session.user.role === "ADMIN";
  if (!isOwner && !isAdmin) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => null);
    const mediaId = body?.mediaId;

    if (typeof mediaId !== "string" || !mediaId.trim()) {
      return NextResponse.json({ error: "mediaId obrigatório" }, { status: 400 });
    }

    const media = await prisma.media.findUnique({ where: { id: mediaId } });
    if (!media || media.musicianId !== params.id) {
      return NextResponse.json({ error: "Mídia não encontrada" }, { status: 404 });
    }

    await prisma.media.delete({ where: { id: media.id } });
    console.log(`[media][DELETE] removido do banco id=${media.id}`);

    // Remove também o arquivo hospedado (best-effort: falha aqui não bloqueia).
    // deleteFiles espera a key do arquivo, não a URL completa.
    const fileKey = fileKeyFromUrl(media.url);
    if (!fileKey) {
      console.warn(`[media][DELETE] não foi possível extrair a key de ${media.url}; arquivo permanece no armazenamento`);
    } else {
      try {
        const utapi = new UTApi();
        const deletion = await utapi.deleteFiles(fileKey);
        console.log(`[media][DELETE] armazenamento key=${fileKey} success=${deletion.success} deletedCount=${deletion.deletedCount}`);
      } catch (storageError) {
        console.warn("[media][DELETE] não foi possível remover o arquivo do armazenamento:", storageError);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[media][DELETE] erro inesperado:", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}