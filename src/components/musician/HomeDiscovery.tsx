"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CarouselRow } from "@/components/musician/CarouselRow";
import { MusicianCard } from "@/components/musician/MusicianCard";
import { MusicianCardSkeleton } from "@/components/ui/Skeleton";
import type { MusicianSearchResult } from "@/lib/hooks/use-musicians";
import { DISCOVERY_LOCATION_STORAGE_KEY } from "@/lib/discovery";
import { useSession } from "@/lib/use-session";

const ACTIVE_CHIP_STORAGE_KEY = "showcase.home.active-chip";
const INSTRUMENT_LABELS: Record<string, string> = {
  Piano: "Pianista",
  Baixo: "Contrabaixo",
  Saxofone: "Saxofonista",
  Violino: "Violinista",
  Trompete: "Trompetista",
  Bateria: "Baterista",
  Guitarra: "Guitarrista",
  Contrabaixo: "Baixista",
  Flauta: "Flautista",
  Violoncelo: "Cellista",
  Teclado: "Tecladista",
  Violão: "Violonista",
};

interface Genre {
  id: string;
  name: string;
}

interface Instrument {
  id: string;
  name: string;
}

interface SkillResponse {
  data: Array<{ id: string; name: string; category: string }>;
}

interface ReferencePoint {
  lat: number;
  lng: number;
}

async function loadInstruments(): Promise<Instrument[]> {
  const response = await fetch("/api/skills");
  if (!response.ok) throw new Error(`Falha ao carregar instrumentos (${response.status}).`);
  const body = (await response.json()) as SkillResponse;
  return body.data
    .filter((skill) => skill.category === "INSTRUMENT")
    .map(({ id, name }) => ({ id, name }));
}

interface MusicianResponse {
  musicians: Array<{
    id: string;
    stageName: string;
    photoUrl: string | null;
    priceMin: number | null;
    priceMax: number | null;
    verified: boolean;
    serviceRadiusKm: number;
    distanceKm: number | null;
    rating: number | null;
    avgRating: number | null;
    totalReviews: number;
    skills: { id: string; name: string; category: string }[];
    genres: { id: string; name: string }[];
  }>;
}

function isReferencePoint(value: unknown): value is ReferencePoint {
  if (!value || typeof value !== "object" || !("lat" in value) || !("lng" in value)) return false;
  return (
    typeof value.lat === "number" &&
    Number.isFinite(value.lat) &&
    value.lat >= -90 &&
    value.lat <= 90 &&
    typeof value.lng === "number" &&
    Number.isFinite(value.lng) &&
    value.lng >= -180 &&
    value.lng <= 180
  );
}

async function loadGenres(): Promise<Genre[]> {
  try {
    const response = await fetch("/api/genres");
    if (!response.ok) throw new Error(`Falha ao carregar gêneros (${response.status}).`);
    const body = (await response.json()) as { data: Genre[] };
    return body.data;
  } catch (error) {
    console.error("[home] falha ao carregar gêneros", error);
    throw error;
  }
}

async function loadReferencePoint(hasClientSession: boolean): Promise<ReferencePoint | null> {
  let requestFailed = false;
  let requestError: unknown;
  try {
    if (hasClientSession) {
      const response = await fetch("/api/client/me");
      if (response.ok) {
        const client = (await response.json()) as { latitude: number | null; longitude: number | null };
        const point = { lat: client.latitude, lng: client.longitude };
        if (isReferencePoint(point)) return point;
      } else if (response.status !== 404) {
        throw new Error(`Falha ao carregar a localização do cliente (${response.status}).`);
      }
    }
  } catch (error) {
    requestFailed = true;
    requestError = error;
  }

  if (requestFailed) {
    console.error("[home] falha ao carregar ponto de referência", requestError);
  }

  try {
    const saved = window.localStorage.getItem(DISCOVERY_LOCATION_STORAGE_KEY);
    if (!saved) return null;
    const reference: unknown = JSON.parse(saved);
    return isReferencePoint(reference) ? reference : null;
  } catch (error) {
    console.error("[home] falha ao ler ponto de referência salvo", error);
    return null;
  }
}

function readSavedChip() {
  try {
    return window.localStorage.getItem(ACTIVE_CHIP_STORAGE_KEY) ?? "featured";
  } catch (error) {
    console.error("[home] falha ao ler gênero ativo salvo", error);
    return "featured";
  }
}

export function HomeDiscovery() {
  const { session, isLoading: sessionLoading } = useSession();
  const hasClientSession = session?.authenticated === true && session.user.role === "CLIENT";
  const [genres, setGenres] = useState<Genre[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [reference, setReference] = useState<ReferencePoint | null>(null);
  const [activeChip, setActiveChip] = useState("featured");
  const [musicians, setMusicians] = useState<MusicianSearchResult[]>([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [genreError, setGenreError] = useState(false);
  const [instrumentError, setInstrumentError] = useState(false);
  const [contentError, setContentError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    if (sessionLoading) {
      return () => {
        active = false;
      };
    }

    const initialize = async () => {
      const [genreResult, instrumentResult, referencePoint] = await Promise.allSettled([
        loadGenres(),
        loadInstruments(),
        loadReferencePoint(hasClientSession),
      ]);
      if (!active) return;

      const availableGenres = genreResult.status === "fulfilled" ? genreResult.value : [];
      const availableInstruments =
        instrumentResult.status === "fulfilled" ? instrumentResult.value : [];
      const point = referencePoint.status === "fulfilled" ? referencePoint.value : null;
      setGenres(availableGenres);
      setInstruments(availableInstruments);
      setReference(point);
      setGenreError(genreResult.status === "rejected");
      setInstrumentError(instrumentResult.status === "rejected");

      const savedChip = readSavedChip();
      const validChip =
        savedChip === "featured" ||
        (savedChip === "nearby" && point !== null) ||
        (savedChip.startsWith("genre:") &&
          availableGenres.some(({ id }) => `genre:${id}` === savedChip)) ||
        (savedChip.startsWith("instrument:") &&
          availableInstruments.some(({ id }) => `instrument:${id}` === savedChip));
      setActiveChip(validChip ? savedChip : "featured");
      setReady(true);
    };

    void initialize();
    return () => {
      active = false;
    };
  }, [hasClientSession, retry, sessionLoading]);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const loadActiveCollection = async () => {
      setMusicians([]);
      setLoading(true);
      setContentError(false);

      const params = new URLSearchParams({ limit: "12" });
      if (activeChip === "nearby" && reference) {
        params.set("lat", String(reference.lat));
        params.set("lng", String(reference.lng));
        params.set("radius", "100");
        params.set("sort", "distance");
      } else if (activeChip.startsWith("genre:")) {
        const genre = genres.find(({ id }) => `genre:${id}` === activeChip);
        if (!genre) {
          setLoading(false);
          return;
        }
        params.set("genre", genre.name);
        params.set("sort", "rating");
      } else if (activeChip.startsWith("instrument:")) {
        const instrument = instruments.find(({ id }) => `instrument:${id}` === activeChip);
        if (!instrument) {
          setLoading(false);
          return;
        }
        params.set("instrument", instrument.name);
        params.set("sort", "rating");
      } else {
        params.set("sort", "rating");
      }

      try {
        const response = await fetch(`/api/musicians?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Falha ao carregar músicos (${response.status}).`);
        const body = (await response.json()) as MusicianResponse;
        setMusicians(body.musicians.map((musician) => ({
          ...musician,
          bio: null,
          distance: musician.distanceKm,
          avgRating: musician.avgRating,
          totalReviews: musician.totalReviews,
          latitude: null,
          longitude: null,
        })));
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        console.error("[home] falha ao carregar coleção ativa", error);
        setContentError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadActiveCollection();
    return () => controller.abort();
  }, [activeChip, genres, instruments, ready, reference, retry]);

  function chooseChip(chip: string) {
    setActiveChip(chip);
    try {
      window.localStorage.setItem(ACTIVE_CHIP_STORAGE_KEY, chip);
    } catch (error) {
      console.error("[home] falha ao salvar gênero ativo", error);
    }
  }

  const activeTitle =
    activeChip === "featured"
      ? "Destaques"
      : activeChip === "nearby"
        ? "Perto de você"
        : activeChip.startsWith("genre:")
          ? genres.find(({ id }) => `genre:${id}` === activeChip)?.name ?? "Músicos"
          : INSTRUMENT_LABELS[
              instruments.find(({ id }) => `instrument:${id}` === activeChip)?.name ?? ""
            ] ?? instruments.find(({ id }) => `instrument:${id}` === activeChip)?.name ?? "Instrumentistas solo";

  return (
    <section aria-label="Descubra músicos" className="space-y-2 lg:space-y-1">
      {genreError && ready && (
        <p role="status" className="text-sm text-muted">
          Conteúdo carregando.{" "}
          <button
            type="button"
            className="cursor-pointer font-semibold text-primary underline underline-offset-2"
            onClick={() => setRetry((current) => current + 1)}
          >
            Recarregar gêneros
          </button>
        </p>
      )}
      {instrumentError && ready && (
        <p role="status" className="text-sm text-muted">
          Não foi possível carregar os instrumentos.{" "}
          <button
            type="button"
            className="cursor-pointer font-semibold text-primary underline underline-offset-2"
            onClick={() => setRetry((current) => current + 1)}
          >
            Tentar novamente
          </button>
        </p>
      )}
      {!ready || loading ? (
        <div className="space-y-1" aria-live="polite">
          <p role="status" className="text-sm text-muted">
            {contentError ? "Conteúdo carregando. Tente novamente." : "Conteúdo carregando"}
          </p>
          <div className="flex gap-3 overflow-hidden">
            {[0, 1, 2].map((item) => (
              <div key={item} className="w-[min(86vw,340px)] flex-none">
                <MusicianCardSkeleton />
              </div>
            ))}
          </div>
        </div>
      ) : contentError ? (
        <div role="status" className="rounded-xl border border-subtle bg-surface px-4 py-5 text-sm text-muted">
          Conteúdo carregando.{" "}
          <button
            type="button"
            className="cursor-pointer font-semibold text-primary underline underline-offset-2"
            onClick={() => setRetry((current) => current + 1)}
          >
            Tentar novamente
          </button>
        </div>
      ) : musicians.length > 0 ? (
        <div key={activeChip} className="home-discovery-enter">
          <CarouselRow title={activeTitle} itemClassName="w-[min(78vw,292px)]" depth>
            {musicians.map((musician) => (
              <MusicianCard key={musician.id} musician={musician} />
            ))}
          </CarouselRow>
        </div>
      ) : (
        <div className="rounded-xl border border-subtle bg-surface px-4 py-6 text-sm text-muted">
          {genreError ? "Conteúdo carregando." : `Ainda não há músicos em ${activeTitle}.`}
        </div>
      )}

      {ready && (
        <div className="space-y-1">
          <CarouselRow title="Gêneros" itemClassName="w-auto">
            <FilterChip active={activeChip === "featured"} onClick={() => chooseChip("featured")}>
              Todos
            </FilterChip>
            {genres.map((genre) => {
              const chip = `genre:${genre.id}`;
              return (
                <FilterChip
                  key={genre.id}
                  active={activeChip === chip}
                  onClick={() => chooseChip(chip)}
                >
                  {genre.name}
                </FilterChip>
              );
            })}
            {reference && (
              <FilterChip active={activeChip === "nearby"} onClick={() => chooseChip("nearby")}>
                Perto de você
              </FilterChip>
            )}
          </CarouselRow>

          <CarouselRow title="Instrumentistas solo" itemClassName="w-auto">
            <FilterChip active={activeChip === "featured"} onClick={() => chooseChip("featured")}>
              Todos
            </FilterChip>
            {instruments.map((instrument) => {
              const chip = `instrument:${instrument.id}`;
              return (
                <FilterChip
                  key={instrument.id}
                  active={activeChip === chip}
                  onClick={() => chooseChip(chip)}
                >
                  {INSTRUMENT_LABELS[instrument.name] ?? instrument.name}
                </FilterChip>
              );
            })}
          </CarouselRow>
        </div>
      )}
    </section>
  );
}

function FilterChip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-9 cursor-pointer whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start ${
        active
          ? "border-accent-start bg-accent-gradient text-accent-foreground"
          : "border-subtle bg-surface text-primary hover:border-accent-start"
      }`}
    >
      {children}
    </button>
  );
}
