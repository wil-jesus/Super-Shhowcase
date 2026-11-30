"use client";

import { useEffect, useRef, useState } from "react";

function getYoutubeUrls(value: string) {
  try {
    const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    const url = new URL(withProtocol);
    const hostname = url.hostname.toLowerCase();
    const isYoutube =
      hostname === "youtube.com" ||
      hostname.endsWith(".youtube.com") ||
      hostname === "youtu.be";
    if (
      !isYoutube ||
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      url.username ||
      url.password ||
      url.port
    ) {
      return null;
    }

    let videoId: string | null = null;
    if (hostname === "youtu.be") {
      videoId = url.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (url.pathname === "/watch") {
      videoId = url.searchParams.get("v");
    } else {
      const [, kind, id] = url.pathname.split("/");
      if (["embed", "shorts", "live"].includes(kind)) videoId = id ?? null;
    }

    const embedUrl =
      videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)
        ? `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`
        : null;
    url.protocol = "https:";
    url.hash = "";
    return { embedUrl, externalUrl: url.toString() };
  } catch {
    return null;
  }
}

export function YouTubeModal({
  url,
  label = "Assistir no YouTube",
}: {
  url: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const youtubeUrls = getYoutubeUrls(url);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = triggerButton.current;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [open]);

  if (!youtubeUrls) {
    return <p role="alert" className="text-sm text-red-700">Informe uma URL válida do YouTube.</p>;
  }
  if (!youtubeUrls.embedUrl) {
    return (
      <a
        href={youtubeUrls.externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-10 items-center rounded-lg border border-subtle px-4 py-2 text-sm font-semibold text-primary transition hover:border-accent-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
      >
        Abrir canal/vídeo no YouTube (nova aba)
      </a>
    );
  }

  return (
    <>
      <button
        ref={triggerButton}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-subtle px-4 py-2 text-sm font-semibold text-primary transition hover:border-accent-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
      >
        {label}
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Vídeo do YouTube"
            className="w-full max-w-4xl overflow-hidden rounded-xl border border-subtle bg-surface shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-subtle px-4 py-3">
              <p className="text-sm font-semibold text-primary">Vídeo do YouTube</p>
              <button
                ref={closeButton}
                type="button"
                aria-label="Fechar vídeo"
                onClick={() => setOpen(false)}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-2xl text-primary transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-start"
              >
                ×
              </button>
            </div>
            <div className="aspect-video bg-black">
              <iframe
                src={youtubeUrls.embedUrl}
                title="Player de vídeo do YouTube"
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
