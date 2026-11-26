"use client";

import { useCallback, useEffect, useState } from "react";

type PublicEvent = {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string | null;
  venueName: string | null;
  city: string;
  state: string;
  status: "PLANNED" | "DONE" | "CANCELED";
};

type PublicAgendaData = {
  musician: { stageName: string };
  card: { fileUrl: string; fileType: "PNG" | "JPG" | "PDF" } | null;
  events: PublicEvent[];
};

const statusLabel = {
  PLANNED: "Planejado",
  DONE: "Realizado",
  CANCELED: "Cancelado",
} as const;

function publicDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function PublicAgenda({ slug }: { slug: string }) {
  const [agenda, setAgenda] = useState<PublicAgendaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAgenda = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/agenda/public/${encodeURIComponent(slug)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível carregar esta agenda.");
      setAgenda(payload);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Não foi possível carregar esta agenda."
      );
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadAgenda();
  }, [loadAgenda]);

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      {loading ? (
        <p
          role="status"
          className="rounded-2xl border border-subtle bg-surface p-8 text-center text-muted"
        >
          Carregando agenda...
        </p>
      ) : error ? (
        <section
          role="alert"
          className="space-y-4 rounded-2xl border border-subtle bg-surface p-8 text-center"
        >
          <h1 className="text-xl font-bold">Agenda indisponível</h1>
          <p className="text-sm text-muted">{error}</p>
          <button
            type="button"
            className="rounded-lg border border-subtle px-4 py-2 font-semibold text-primary"
            onClick={() => void loadAgenda()}
          >
            Tentar novamente
          </button>
        </section>
      ) : agenda ? (
        <>
          <header className="rounded-2xl border border-subtle bg-surface p-6 sm:p-8">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-muted">
              Agenda pública
            </p>
            <h1 className="mt-2 text-3xl font-bold">{agenda.musician.stageName}</h1>
            <p className="mt-2 text-muted">Shows que este músico escolheu compartilhar.</p>
          </header>

          {agenda.card && (
            <section className="rounded-2xl border border-subtle bg-surface p-5">
              <h2 className="font-semibold">Cartão digital</h2>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm text-muted">{agenda.card.fileType}</span>
                <a
                  className="rounded-lg border border-subtle px-4 py-2 text-sm font-semibold text-primary"
                  href={agenda.card.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  download
                >
                  Abrir ou baixar cartão
                </a>
              </div>
              {agenda.card.fileType !== "PDF" && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={agenda.card.fileUrl}
                  alt={`Cartão digital de ${agenda.musician.stageName}`}
                  className="mt-4 max-h-80 max-w-full rounded-xl object-contain"
                />
              )}
            </section>
          )}

          <section aria-label="Shows públicos">
            <h2 className="mb-3 text-xl font-bold">Shows</h2>
            {agenda.events.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-subtle bg-surface p-8 text-center">
                <p className="font-semibold">Ainda não há shows públicos nesta agenda.</p>
                <p className="mt-1 text-sm text-muted">
                  O músico poderá adicionar apresentações a qualquer momento.
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {agenda.events.map((event) => (
                  <li key={event.id} className="rounded-2xl border border-subtle bg-surface p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold">{event.title}</h3>
                        <p className="mt-1 text-sm text-muted">
                          {publicDate(event.date)} · {event.startTime}
                          {event.endTime ? `–${event.endTime}` : ""}
                        </p>
                        <p className="mt-1 text-sm text-muted">
                          {event.venueName ? `${event.venueName} · ` : ""}
                          {event.city}/{event.state}
                        </p>
                      </div>
                      <span className="rounded-full border border-subtle px-3 py-1 text-xs font-semibold">
                        {statusLabel[event.status]}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="text-center text-xs text-muted">Agenda compartilhada pela Showcase.</p>
        </>
      ) : null}
    </main>
  );
}
