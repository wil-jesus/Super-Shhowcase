"use client";

import type { DragEvent, FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PerformanceView, type PerformSong } from "./PerformanceView";
import { FOLDER_COLORS, FOLDER_COLOR_ORDER, type FolderColor } from "@/lib/repertorio/colors";
import {
  PLAYBACK_MAX_BYTES,
  PLAYBACK_MAX_LABEL,
  formatPlaybackSize,
} from "@/lib/repertorio/playback";

type Folder = {
  id: string;
  name: string;
  color: FolderColor;
  _count: { songs: number };
};
type Song = PerformSong & {
  folderId: string | null;
  position: number;
  deletedAt: string | null;
};

const JSON_HEADERS = { "Content-Type": "application/json" };
const RETRY_SAVE_ERROR = "Não foi possível salvar agora. Tente novamente.";
const BASE_BTN =
  "inline-flex items-center justify-center rounded-xl font-semibold transition duration-100 cursor-pointer active:scale-95 active:translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mp-accent)] disabled:opacity-40 disabled:cursor-not-allowed";
const IMPORT_EXTENSIONS = new Set(["txt", "cho", "cif", "crd"]);
const PLAYBACK_EXTENSIONS = new Set(["mp3", "wav"]);

function playbackDownloadUrl(songId: string) {
  return `/api/repertorio/songs/${encodeURIComponent(songId)}/playback`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error(RETRY_SAVE_ERROR);
  }
  if (response.status >= 500) throw new Error(RETRY_SAVE_ERROR);
  let payload: { error?: string } | null;
  try {
    payload = await response.json();
  } catch {
    throw new Error(response.ok ? "Resposta inválida do servidor." : "Não foi possível concluir a ação.");
  }
  if (!response.ok) throw new Error(payload?.error ?? "Não foi possível concluir a ação.");
  return payload as T;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function MeuRepertorio() {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [filter, setFilter] = useState("all");
  const [newFolder, setNewFolder] = useState("");
  const [newColor, setNewColor] = useState<FolderColor>("VIOLET");
  const [perform, setPerform] = useState<number | null>(null);
  const [failedImports, setFailedImports] = useState<File[]>([]);
  const [importing, setImporting] = useState(false);
  const [playbackBusyId, setPlaybackBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const isTrash = filter === "trash";
  const currentFolderId =
    filter !== "all" && filter !== "none" && filter !== "trash" ? filter : null;
  const query = useMemo(() => {
    if (filter === "trash") return "?trash=1";
    if (filter === "all") return "";
    return `?folderId=${encodeURIComponent(filter)}`;
  }, [filter]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [folderResult, songResult] = await Promise.all([
        requestJson<{ folders: Folder[] }>("/api/repertorio/folders"),
        requestJson<{ songs: Song[] }>(`/api/repertorio/songs${query}`),
      ]);
      setFolders(folderResult.folders);
      setSongs(songResult.songs);
    } catch (loadError) {
      setError(getErrorMessage(loadError, "Não foi possível carregar seu repertório."));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newFolder.trim()) return;
    setError(null);
    try {
      await requestJson("/api/repertorio/folders", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name: newFolder.trim(), color: newColor }),
      });
      setNewFolder("");
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível criar a pasta."));
    }
  }

  async function importFiles(fileList: FileList | File[] | null) {
    const files = Array.from(fileList ?? []);
    if (!files.length || importing) return;
    setImporting(true);
    setError(null);
    const failures: string[] = [];
    const retryable: File[] = [];

    for (const file of Array.from(files)) {
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (!extension || !IMPORT_EXTENSIONS.has(extension)) {
        failures.push(`${file.name}: formato não permitido.`);
        continue;
      }

      try {
        const content = await file.text();
        if (content.length > 50000) {
          failures.push(`${file.name}: excede 50 mil caracteres.`);
          continue;
        }
        const title = file.name.replace(/\.[^.]+$/, "").trim() || file.name;
        await requestJson("/api/repertorio/songs", {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ title, content, folderId: currentFolderId }),
        });
      } catch (importError) {
        retryable.push(file);
        failures.push(
          `${file.name}: ${getErrorMessage(importError, "não foi possível importar.")}`
        );
      }
    }

    setFailedImports((previous) => {
      const attempted = new Set(files);
      return [...previous.filter((file) => !attempted.has(file)), ...retryable];
    });
    await load();
    if (failures.length) setError(failures.join(" "));
    setImporting(false);
  }

  async function patchSong(id: string, body: Record<string, unknown>) {
    await requestJson(`/api/repertorio/songs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    });
  }

  async function moveSong(songId: string, folderId: string | null) {
    setError(null);
    try {
      await patchSong(songId, { folderId });
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível mover a cifra."));
    }
  }

  async function reorder(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= songs.length) return;
    const first = songs[index];
    const second = songs[target];
    setError(null);
    try {
      await Promise.all([
        patchSong(first.id, { position: second.position }),
        patchSong(second.id, { position: first.position }),
      ]);
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível alterar a ordem."));
      await load();
    }
  }

  async function trashSong(id: string) {
    setError(null);
    try {
      await requestJson(`/api/repertorio/songs/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível enviar a cifra para a lixeira."));
    }
  }

  async function restoreSong(id: string) {
    setError(null);
    try {
      await patchSong(id, { restore: true });
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível restaurar a cifra."));
    }
  }

  async function purgeSong(id: string) {
    if (!window.confirm("Excluir esta cifra definitivamente? Não há como desfazer.")) return;
    setError(null);
    try {
      await requestJson(`/api/repertorio/songs/${encodeURIComponent(id)}?permanent=1`, {
        method: "DELETE",
      });
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível excluir a cifra definitivamente."));
    }
  }

  async function uploadPlayback(songId: string, fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file || playbackBusyId) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!extension || !PLAYBACK_EXTENSIONS.has(extension)) {
      setError(`${file.name}: formato não permitido. Envie um playback em MP3 ou WAV.`);
      return;
    }
    if (file.size > PLAYBACK_MAX_BYTES) {
      setError(`${file.name}: excede o tamanho máximo permitido (${PLAYBACK_MAX_LABEL}).`);
      return;
    }
    setPlaybackBusyId(songId);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(playbackDownloadUrl(songId), {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error ?? "Não foi possível enviar o playback.");
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível enviar o playback."));
    } finally {
      setPlaybackBusyId(null);
    }
  }

  async function removePlayback(songId: string, songTitle: string) {
    if (!window.confirm(`Remover o playback de "${songTitle}"? A cifra continua no repertório.`))
      return;
    setPlaybackBusyId(songId);
    setError(null);
    try {
      await requestJson(playbackDownloadUrl(songId), { method: "DELETE" });
      await load();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Não foi possível remover o playback."));
    } finally {
      setPlaybackBusyId(null);
    }
  }

  const filterLabel =
    filter === "all"
      ? "Todas as cifras"
      : filter === "none"
        ? "Sem pasta"
        : filter === "trash"
          ? "Lixeira"
          : folders.find((folder) => folder.id === filter)?.name ?? "Pasta";

  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <aside className="space-y-4 rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-4">
        <nav aria-label="Pastas do repertório" className="space-y-1">
          <FolderButton
            active={filter === "all"}
            label="Todas as cifras"
            onClick={() => setFilter("all")}
          />
          <FolderButton
            active={filter === "none"}
            label="Sem pasta"
            onClick={() => setFilter("none")}
            onDropSong={(songId) => moveSong(songId, null)}
          />
          {folders.map((folder) => (
            <FolderButton
              key={folder.id}
              active={filter === folder.id}
              label={`${folder.name} (${folder._count.songs})`}
              color={FOLDER_COLORS[folder.color].hex}
              onClick={() => setFilter(folder.id)}
              onDropSong={(songId) => moveSong(songId, folder.id)}
            />
          ))}
          <FolderButton
            active={isTrash}
            label="Lixeira"
            onClick={() => setFilter("trash")}
            onDropSong={trashSong}
          />
        </nav>

        <form onSubmit={createFolder} className="space-y-2 border-t border-[var(--mp-border)] pt-4">
          <label htmlFor="nova-pasta" className="text-sm font-semibold text-[var(--mp-text)]">
            Nova pasta
          </label>
          <input
            id="nova-pasta"
            value={newFolder}
            onChange={(event) => setNewFolder(event.target.value)}
            maxLength={40}
            placeholder="Ex.: Rock, Pagode"
            className="h-11 w-full rounded-xl border border-[var(--mp-border)] bg-[var(--mp-background)] px-3 text-[var(--mp-text)]"
          />
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cor da pasta">
            {FOLDER_COLOR_ORDER.map((color) => (
              <button
                key={color}
                type="button"
                role="radio"
                aria-checked={newColor === color}
                aria-label={FOLDER_COLORS[color].label}
                onClick={() => setNewColor(color)}
                className={`${BASE_BTN} h-8 w-8 rounded-full ${
                  newColor === color ? "ring-2 ring-offset-2 ring-[var(--mp-text)]" : ""
                }`}
                style={{ backgroundColor: FOLDER_COLORS[color].hex }}
              />
            ))}
          </div>
          <button
            type="submit"
            className={`${BASE_BTN} h-11 w-full bg-[var(--mp-accent)] text-[var(--mp-accent-foreground)]`}
          >
            Criar pasta
          </button>
        </form>
      </aside>

      <section className="space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[var(--mp-text)]">Meu Repertório</h1>
            <p className="text-sm text-[var(--mp-muted)]">
              {filterLabel} · {songs.length} {songs.length === 1 ? "cifra" : "cifras"}
            </p>
          </div>
          {!isTrash && (
            <button
              type="button"
              disabled={songs.length === 0 || loading}
              onClick={() => setPerform(0)}
              className={`${BASE_BTN} h-12 bg-[var(--mp-accent)] px-5 text-[var(--mp-accent-foreground)]`}
            >
              Modo palco
            </button>
          )}
        </header>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--mp-danger)] bg-[var(--mp-danger-surface)] p-3 text-sm text-[var(--mp-danger)]"
          >
            <span>{error}</span>
            <button type="button" onClick={() => void load()} className={`${BASE_BTN} h-9 px-3`}>
              Tentar novamente
            </button>
          </div>
        )}

        {failedImports.length > 0 && (
          <div
            role="region"
            aria-label="Arquivos pendentes para reenvio"
            className="space-y-3 rounded-xl border border-[var(--mp-danger)] bg-[var(--mp-danger-surface)] p-3 text-sm"
          >
            <p className="text-[var(--mp-danger)]">
              Estes arquivos não foram salvos e continuam disponíveis para reenvio:
            </p>
            <ul className="list-inside list-disc text-[var(--mp-text)]">
              {failedImports.map((file, index) => (
                <li key={`${fileKey(file)}:${index}`}>{file.name}</li>
              ))}
            </ul>
            <button
              type="button"
              disabled={importing}
              onClick={() => void importFiles(failedImports)}
              className={`${BASE_BTN} h-9 border border-[var(--mp-danger)] px-3 text-[var(--mp-danger)]`}
            >
              {importing ? "Reenviando..." : "Reenviar arquivos"}
            </button>
          </div>
        )}

        {!isTrash && (
          <label
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void importFiles(event.dataTransfer.files);
            }}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--mp-border)] p-6 text-center text-sm text-[var(--mp-muted)] hover:border-[var(--mp-accent)] focus-within:outline focus-within:outline-2 focus-within:outline-[var(--mp-accent)]"
          >
            <span className="font-semibold text-[var(--mp-text)]">
              Arraste cifras aqui ou clique para escolher
            </span>
            <span>Arquivos de texto (.txt, .cho, .cif, .crd), até 50 mil caracteres cada</span>
            <input
              type="file"
              multiple
              accept=".txt,.cho,.cif,.crd,text/plain"
              disabled={importing}
              className="sr-only"
              onChange={(event) => {
                void importFiles(event.currentTarget.files);
                event.currentTarget.value = "";
              }}
            />
          </label>
        )}

        {loading ? (
          <p role="status" className="text-sm text-[var(--mp-muted)]">
            Carregando seu repertório...
          </p>
        ) : songs.length === 0 ? (
          <p className="rounded-xl border border-[var(--mp-border)] p-6 text-sm text-[var(--mp-muted)]">
            {isTrash
              ? "A lixeira está vazia."
              : "Nenhuma cifra aqui ainda. Importe um arquivo para começar."}
          </p>
        ) : (
          <ul className="space-y-2">
            {songs.map((song, index) => (
              <li
                key={song.id}
                draggable={!isTrash}
                onDragStart={(event: DragEvent<HTMLLIElement>) =>
                  event.dataTransfer.setData("text/plain", song.id)
                }
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-3"
              >
                {isTrash ? (
                  <div className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-[var(--mp-text)]">
                      {song.title}
                    </span>
                    <span className="text-xs text-[var(--mp-muted)]">
                      {song.artist ?? "Sem artista"}
                      {song.musicalKey ? ` · Tom ${song.musicalKey}` : ""}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPerform(index)}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <span className="block truncate font-semibold text-[var(--mp-text)]">
                      {song.title}
                    </span>
                    <span className="text-xs text-[var(--mp-muted)]">
                      {song.artist ?? "Sem artista"}
                      {song.musicalKey ? ` · Tom ${song.musicalKey}` : ""}
                    </span>
                  </button>
                )}

                <div className="flex flex-wrap gap-2">
                  {isTrash ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void restoreSong(song.id)}
                        className={`${BASE_BTN} h-9 border border-[var(--mp-border)] px-3`}
                      >
                        Restaurar
                      </button>
                      <button
                        type="button"
                        onClick={() => void purgeSong(song.id)}
                        className={`${BASE_BTN} h-9 border border-[var(--mp-danger)] bg-[var(--mp-danger-surface)] px-3 text-[var(--mp-danger)]`}
                      >
                        Excluir definitivamente
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-label="Subir na ordem"
                        disabled={index === 0 || loading}
                        onClick={() => void reorder(index, -1)}
                        className={`${BASE_BTN} h-9 w-9 border border-[var(--mp-border)]`}
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        aria-label="Descer na ordem"
                        disabled={index === songs.length - 1 || loading}
                        onClick={() => void reorder(index, 1)}
                        className={`${BASE_BTN} h-9 w-9 border border-[var(--mp-border)]`}
                      >
                        ▼
                      </button>
                      <button
                        type="button"
                        aria-label={`Enviar ${song.title} para a lixeira`}
                        onClick={() => void trashSong(song.id)}
                        className={`${BASE_BTN} h-9 border border-[var(--mp-border)] px-3`}
                      >
                        Lixeira
                      </button>
                    </>
                  )}
                </div>

                {!isTrash &&
                  (song.playbackUrl ? (
                    <div className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-[var(--mp-background)] p-3">
                      <audio
                        controls
                        preload="none"
                        src={playbackDownloadUrl(song.id)}
                        className="min-w-0 flex-1"
                      />
                      <span className="min-w-0 flex-1 truncate text-xs text-[var(--mp-muted)]">
                        {song.playbackName ?? "Playback"}
                        {song.playbackSizeBytes
                          ? ` · ${formatPlaybackSize(song.playbackSizeBytes)}`
                          : ""}
                      </span>
                      <a
                        href={playbackDownloadUrl(song.id)}
                        download={song.playbackName ?? "playback.mp3"}
                        className={`${BASE_BTN} h-9 border border-[var(--mp-border)] px-3`}
                      >
                        Baixar playback
                      </a>
                      <button
                        type="button"
                        disabled={playbackBusyId === song.id}
                        onClick={() => void removePlayback(song.id, song.title)}
                        className={`${BASE_BTN} h-9 border border-[var(--mp-border)] px-3`}
                      >
                        Remover playback
                      </button>
                    </div>
                  ) : (
                    <label className="flex w-full cursor-pointer flex-wrap items-center gap-2 rounded-xl bg-[var(--mp-background)] p-3 text-sm text-[var(--mp-muted)] hover:border hover:border-[var(--mp-accent)]">
                      <span className="font-semibold text-[var(--mp-text)]">Enviar playback</span>
                      <span>MP3 ou WAV, até {PLAYBACK_MAX_LABEL} — para tocar no show e baixar offline</span>
                      <input
                        type="file"
                        accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav"
                        disabled={playbackBusyId === song.id}
                        className="sr-only"
                        onChange={(event) => {
                          void uploadPlayback(song.id, event.currentTarget.files);
                          event.currentTarget.value = "";
                        }}
                      />
                    </label>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      {perform !== null && songs.length > 0 && (
        <PerformanceView songs={songs} startIndex={perform} onClose={() => setPerform(null)} />
      )}
    </div>
  );
}

function FolderButton({
  label,
  active,
  color,
  onClick,
  onDropSong,
}: {
  label: string;
  active: boolean;
  color?: string;
  onClick: () => void;
  onDropSong?: (songId: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onDragOver={(event) => {
        if (onDropSong) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!onDropSong) return;
        event.preventDefault();
        const songId = event.dataTransfer.getData("text/plain");
        if (songId) onDropSong(songId);
      }}
      aria-pressed={active}
      className={`${BASE_BTN} w-full justify-start gap-2 px-3 py-2 text-left text-sm ${
        active
          ? "bg-[var(--mp-accent-soft)] text-[var(--mp-text)]"
          : "text-[var(--mp-muted)] hover:bg-[var(--mp-background)]"
      }`}
    >
      {color && (
        <span
          aria-hidden="true"
          className="h-3 w-3 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
      )}
      <span className="truncate">{label}</span>
    </button>
  );
}
