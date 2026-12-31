// Playback do repertório: o backing track de áudio do próprio músico para
// uma cifra (MP3 ou WAV), hospedado no UploadThing. Um por cifra.
//
// Este módulo é seguro para o cliente (sem import de servidor): só
// constantes e formatação. A parte que fala com o UploadThing vive em
// ./playback-storage.ts, usada só pelas rotas da API.

export const PLAYBACK_MAX_BYTES = 16 * 1024 * 1024;
export const PLAYBACK_MAX_LABEL = "16 MB";
export const PLAYBACK_AUDIO_TYPES = ["audio/mpeg", "audio/wav", "audio/x-wav"] as const;

export function isPlaybackAudioType(mimeType: string): boolean {
  return (PLAYBACK_AUDIO_TYPES as readonly string[]).includes(mimeType);
}

export function formatPlaybackSize(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
