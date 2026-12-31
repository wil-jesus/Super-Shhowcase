import { UTApi } from "uploadthing/server";

// Lado servidor do playback do repertório: remoção do arquivo hospedado no
// UploadThing. Só as rotas da API importam este módulo — nunca o cliente
// (o uploadthing/server não roda no jsdom dos testes de componente).

// A URL do UploadThing é https://.../f/<key>; o deleteFiles espera a key.
export function playbackFileKeyFromUrl(url: string): string | null {
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    return segments.length > 0 ? decodeURIComponent(segments[segments.length - 1]) : null;
  } catch {
    return null;
  }
}

// Remove o arquivo hospedado. Best-effort: falhar aqui nunca bloqueia a
// ação principal (troca, remoção ou exclusão da cifra).
export async function deleteStoredPlaybackFile(url: string | null | undefined): Promise<void> {
  if (!url) return;
  const fileKey = playbackFileKeyFromUrl(url);
  if (!fileKey) {
    console.warn(`[playback] não foi possível extrair a key de ${url}; arquivo permanece no armazenamento`);
    return;
  }
  try {
    const utapi = new UTApi();
    await utapi.deleteFiles(fileKey);
  } catch (error) {
    console.warn("[playback] não foi possível remover o arquivo do armazenamento:", error);
  }
}

// Descreve um erro de upload sem expor segredos: só nome/mensagem/código,
// nunca o valor de UPLOADTHING_TOKEN nem o token v7.
export function safeUploadErrorDetail(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "object" && error !== null) {
    const e = error as Record<string, unknown>;
    const parts = ["message", "code", "status"]
      .map((key) =>
        typeof e[key] === "string" || typeof e[key] === "number" ? `${key}=${e[key]}` : null,
      )
      .filter(Boolean);
    if (parts.length > 0) return parts.join(" ");
  }
  return String(error).slice(0, 500);
}
