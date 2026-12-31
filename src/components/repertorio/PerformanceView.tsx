"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface PerformSong {
  id: string;
  title: string;
  artist?: string | null;
  musicalKey?: string | null;
  content: string;
  playbackUrl?: string | null;
  playbackName?: string | null;
  playbackSizeBytes?: number | null;
}

const SPEEDS = [
  { label: "Manual", value: 0 },
  { label: "Lenta", value: 15 },
  { label: "Média", value: 30 },
  { label: "Rápida", value: 55 },
];

const BASE_BTN =
  "inline-flex items-center justify-center rounded-xl font-semibold transition duration-100 cursor-pointer active:scale-95 active:translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mp-accent)] disabled:opacity-40 disabled:cursor-not-allowed";

export function PerformanceView({
  songs,
  startIndex,
  onClose,
}: {
  songs: PerformSong[];
  startIndex: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(startIndex, 0), Math.max(songs.length - 1, 0))
  );
  const [speed, setSpeed] = useState(0);
  const [fontSize, setFontSize] = useState(20);
  const scrollRef = useRef<HTMLDivElement>(null);
  const carry = useRef(0);
  const total = songs.length;
  const song = songs[index];

  const go = useCallback(
    (delta: number) => setIndex((current) => Math.min(total - 1, Math.max(0, current + delta))),
    [total]
  );

  useEffect(() => {
    if (!song) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [song]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    carry.current = 0;
  }, [index]);

  useEffect(() => {
    if (!song) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("button, input, select, textarea")
      ) {
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        go(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose, song]);

  useEffect(() => {
    if (speed === 0 || !song) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const element = scrollRef.current;
      if (element) {
        carry.current += ((now - last) / 1000) * speed;
        const step = Math.floor(carry.current);
        if (step > 0) {
          element.scrollTop += step;
          carry.current -= step;
        }
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [speed, song]);

  if (!song) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Modo palco"
      className="fixed inset-0 z-50 flex flex-col bg-[var(--mp-background)] text-[var(--mp-text)]"
    >
      <header className="flex items-center justify-between gap-3 border-b border-[var(--mp-border)] px-4 py-3">
        <button
          type="button"
          aria-label="Sair do modo palco"
          onClick={onClose}
          className={`${BASE_BTN} h-11 border border-[var(--mp-border)] bg-[var(--mp-surface)] px-4`}
        >
          Sair do modo palco
        </button>
        <div className="min-w-0 text-center">
          <p className="truncate text-lg font-bold">{song.title}</p>
          <p className="truncate text-sm text-[var(--mp-muted)]">
            {song.artist ?? ""}
            {song.musicalKey ? ` · Tom ${song.musicalKey}` : ""} · {index + 1} de {total}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Diminuir letra"
            onClick={() => setFontSize((size) => Math.max(14, size - 2))}
            className={`${BASE_BTN} h-11 w-11 border border-[var(--mp-border)] bg-[var(--mp-surface)]`}
          >
            A−
          </button>
          <button
            type="button"
            aria-label="Aumentar letra"
            onClick={() => setFontSize((size) => Math.min(40, size + 2))}
            className={`${BASE_BTN} h-11 w-11 border border-[var(--mp-border)] bg-[var(--mp-surface)]`}
          >
            A+
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        tabIndex={0}
        className="flex-1 overflow-y-auto px-6 py-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mp-accent)]"
      >
        <pre className="whitespace-pre-wrap font-mono leading-relaxed" style={{ fontSize }}>
          {song.content}
        </pre>
      </div>

      <footer className="space-y-3 border-t border-[var(--mp-border)] p-3">
        {song.playbackUrl && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-3">
            <audio
              controls
              preload="none"
              src={`/api/repertorio/songs/${encodeURIComponent(song.id)}/playback`}
              className="min-w-0 flex-1"
            />
            <a
              href={`/api/repertorio/songs/${encodeURIComponent(song.id)}/playback`}
              download={song.playbackName ?? "playback.mp3"}
              className={`${BASE_BTN} h-11 border border-[var(--mp-border)] bg-[var(--mp-surface)] px-4`}
            >
              Baixar playback
            </a>
          </div>
        )}
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
          <button
            type="button"
            aria-label="Música anterior"
            onClick={() => go(-1)}
            disabled={index === 0}
            className={`${BASE_BTN} h-20 w-24 bg-[var(--mp-accent)] text-3xl text-[var(--mp-accent-foreground)]`}
          >
            ←
          </button>
          <div className="flex flex-wrap justify-center gap-2">
            {SPEEDS.map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={speed === option.value}
                onClick={() => setSpeed(option.value)}
                className={`${BASE_BTN} h-11 px-4 ${
                  speed === option.value
                    ? "bg-[var(--mp-accent)] text-[var(--mp-accent-foreground)]"
                    : "border border-[var(--mp-border)] bg-[var(--mp-surface)]"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Próxima música"
            onClick={() => go(1)}
            disabled={index === total - 1}
            className={`${BASE_BTN} h-20 w-24 bg-[var(--mp-accent)] text-3xl text-[var(--mp-accent-foreground)]`}
          >
            →
          </button>
        </div>
      </footer>
    </div>
  );
}
