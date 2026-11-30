"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import type { MusicianSearchResult } from "@/lib/hooks/use-musicians";
import { useSelection } from "@/lib/use-selection";
import { toast } from "sonner";
import { RatingStars } from "@/components/ui/RatingStars";

interface MusicianCardProps {
  musician: MusicianSearchResult;
}

export function MusicianCard({ musician }: MusicianCardProps) {
  const rating =
    musician.avgRating !== null && musician.avgRating !== undefined && (musician.totalReviews ?? 0) > 0
      ? Number(musician.avgRating).toFixed(1)
      : null;
  const { selected, toggle } = useSelection();
  const isSelected = selected.some(({ id }) => id === musician.id);

  function toggleSelection() {
    const status = toggle({
      id: musician.id,
      stageName: musician.stageName,
      photoUrl: musician.photoUrl,
      avgRating: musician.avgRating,
      genres: musician.genres,
      priceMin: musician.priceMin,
      distance: musician.distance,
    });
    if (status === "limit") toast.warning("Você pode separar no máximo 4 músicos.");
  }

  return (
    <article
      className={`discovery-card group relative overflow-hidden rounded-2xl border bg-surface transition duration-300 hover:-translate-y-1 ${
        isSelected ? "border-accent-start ring-1 ring-accent-start" : "border-subtle hover:border-accent-start/60"
      }`}
    >
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={`Separar ${musician.stageName}`}
        onClick={toggleSelection}
        className="absolute inset-0 z-0 cursor-pointer rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
      />
      <div className="pointer-events-none relative z-10 flex min-h-24 items-center gap-2 p-2">
        <Avatar name={musician.stageName} photoUrl={musician.photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link
                href={`/musicians/${musician.id}`}
                className="pointer-events-auto relative z-10 block cursor-pointer truncate font-display font-semibold text-primary transition-colors hover:text-accent-end focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-start"
              >
                {musician.stageName}
              </Link>
              {musician.distance !== null && (
                <p className="mt-0.5 text-xs text-muted">
                  {musician.distance < 1 ? `${Math.round(musician.distance * 1000)}m` : `${musician.distance.toFixed(1)} km`}
                </p>
              )}
            </div>
            <Link
              href={`/musicians/${musician.id}`}
              className="pointer-events-auto relative z-10 shrink-0 cursor-pointer rounded-full border border-subtle bg-base px-2.5 py-1 text-[11px] font-semibold text-primary transition hover:border-accent-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-start"
            >
              Ver perfil
            </Link>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              {musician.priceMin !== null ? (
                <span className="text-xs text-muted">
                  A partir de <strong className="text-primary">R$ {musician.priceMin.toFixed(0)}</strong>
                </span>
              ) : (
                <span className="text-xs text-muted">Valor a combinar</span>
              )}
              {musician.verified && <Badge color="green">Verificado</Badge>}
            </div>
            {rating ? (
              <span className="flex shrink-0 items-center gap-1 text-right text-xs font-semibold text-primary">
                <RatingStars value={Number(musician.avgRating)} size="sm" />
                <span>{rating}</span>
                <span className="text-muted">({musician.totalReviews})</span>
              </span>
            ) : (
              <span className="shrink-0 text-right text-[10px] text-muted">Sem avaliações ainda</span>
            )}
          </div>
          {isSelected && (
            <span className="mt-2 inline-flex rounded-full bg-accent-gradient px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
              Selecionado
            </span>
          )}
        </div>
      </div>
      <div className="pointer-events-none relative z-10 flex items-center justify-end border-t border-subtle px-3 py-1.5">
        <Link
          href={`/musicians/${musician.id}/book`}
          className="pointer-events-auto relative z-10 cursor-pointer rounded-lg bg-accent-gradient px-3 py-1.5 text-xs font-semibold text-accent-foreground transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-start"
        >
          Contratar
        </Link>
      </div>
    </article>
  );
}
