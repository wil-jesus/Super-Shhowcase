"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Header } from "@/components/layout/Header";
import { CarouselRow } from "@/components/musician/CarouselRow";
import { MusicianCard } from "@/components/musician/MusicianCard";
import { SearchFilters } from "@/components/musician/SearchFilters";
import { Button } from "@/components/ui/Button";
import { MusicianCardSkeleton } from "@/components/ui/Skeleton";
import { PublicGenreChips } from "@/components/musician/PublicGenreChips";
import { MusicianSearchResult, useDebounce, useMusiciansSearch } from "@/lib/hooks/use-musicians";
import { DISCOVERY_LOCATION_STORAGE_KEY } from "@/lib/discovery";

const RADIUS_STEPS = [25, 50, 100, null] as const;
const CITY_OPTIONS = [
  { name: "São Paulo, SP", lat: -23.5505, lng: -46.6333 },
  { name: "Campinas, SP", lat: -22.9056, lng: -47.0608 },
  { name: "Santos, SP", lat: -23.9608, lng: -46.3336 },
  { name: "Rio de Janeiro, RJ", lat: -22.9068, lng: -43.1729 },
  { name: "Belo Horizonte, MG", lat: -19.9167, lng: -43.9345 },
  { name: "Curitiba, PR", lat: -25.4284, lng: -49.2733 },
  { name: "Porto Alegre, RS", lat: -30.0346, lng: -51.2177 },
  { name: "Brasília, DF", lat: -15.7939, lng: -47.8828 },
  { name: "Goiânia, GO", lat: -16.6869, lng: -49.2648 },
  { name: "Salvador, BA", lat: -12.9777, lng: -38.5016 },
];

function SearchPageContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  const [query, setQuery] = useState(initialQuery);
  const [selectedGenre, setSelectedGenre] = useState<string | null>(searchParams.get("genre"));
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [priceRange, setPriceRange] = useState<[number, number] | null>(null);
  const [sort, setSort] = useState("relevance");
  const [showFilters, setShowFilters] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationName, setLocationName] = useState("");
  const [clientLocation, setClientLocation] = useState(false);
  const [radiusStep, setRadiusStep] = useState(0);
  const [page, setPage] = useState(1);
  const [loadedMusicians, setLoadedMusicians] = useState<MusicianSearchResult[]>([]);
  const [locationError, setLocationError] = useState("");
  const debouncedQuery = useDebounce(query, 300);
  const resultScope = JSON.stringify([
    debouncedQuery,
    selectedGenre,
    selectedSkill,
    coords?.lat,
    coords?.lng,
    radiusStep,
  ]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DISCOVERY_LOCATION_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (
          parsed &&
          typeof parsed === "object" &&
          "lat" in parsed &&
          "lng" in parsed &&
          typeof parsed.lat === "number" &&
          typeof parsed.lng === "number" &&
          "name" in parsed &&
          typeof parsed.name === "string"
        ) {
          setCoords({ lat: parsed.lat, lng: parsed.lng });
          setLocationName(parsed.name);
          if (
            "radiusStep" in parsed &&
            typeof parsed.radiusStep === "number" &&
            Number.isInteger(parsed.radiusStep) &&
            parsed.radiusStep >= 0 &&
            parsed.radiusStep < RADIUS_STEPS.length
          ) {
            setRadiusStep(parsed.radiusStep);
          }
        }
      }
    } catch (error) {
      console.error("Não foi possível carregar o local de referência salvo.", error);
    }

    fetch("/api/client/me")
      .then(async (response) => {
        if (!response.ok) return;
        const client = (await response.json()) as { latitude: number | null; longitude: number | null };
        if (client.latitude !== null && client.longitude !== null) {
          setCoords({ lat: client.latitude, lng: client.longitude });
          setLocationName("Meu perfil");
          setClientLocation(true);
        }
      })
      .catch((error: unknown) => {
        console.error("Não foi possível carregar a localização do cliente.", error);
      });
  }, []);

  useEffect(() => {
    if (!coords) return;
    try {
      window.localStorage.setItem(
        DISCOVERY_LOCATION_STORAGE_KEY,
        JSON.stringify({ ...coords, name: locationName, radiusStep }),
      );
    } catch (error) {
      console.error("Não foi possível salvar as preferências de descoberta.", error);
    }
  }, [coords, locationName, radiusStep]);

  function chooseCity(name: string) {
    const city = CITY_OPTIONS.find((option) => option.name === name);
    setLocationName(name);
    setCoords(city ? { lat: city.lat, lng: city.lng } : null);
    setRadiusStep(0);
    if (!city) {
      try {
        window.localStorage.removeItem(DISCOVERY_LOCATION_STORAGE_KEY);
      } catch (error) {
        console.error("Não foi possível limpar o local de referência salvo.", error);
      }
    }
  }

  function useCurrentLocation() {
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("Seu navegador não oferece geolocalização.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async ({ coords: position }) => {
        const reference = { lat: position.latitude, lng: position.longitude };
        setCoords(reference);
        setLocationName("Minha localização");
        setClientLocation(false);
        setRadiusStep(0);
        try {
          const response = await fetch("/api/client/me", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ latitude: reference.lat, longitude: reference.lng }),
          });
          if (response.ok) setClientLocation(true);
          else if (response.status !== 401 && response.status !== 403) {
            setLocationError("Não foi possível salvar a localização no perfil.");
          }
        } catch (error) {
          console.error("Não foi possível salvar a localização.", error);
          setLocationError("Não foi possível salvar a localização.");
        }
      },
      () => setLocationError("Não foi possível obter sua localização."),
    );
  }

  const { musicians, total, isLoading } = useMusiciansSearch({
    q: debouncedQuery || undefined,
    lat: coords?.lat,
    lng: coords?.lng,
    radius: coords ? RADIUS_STEPS[radiusStep] : null,
    sort: coords ? "distance" : undefined,
    genre: selectedGenre ?? undefined,
    skill: selectedSkill ?? undefined,
    page,
    limit: 50,
  });

  useEffect(() => {
    setPage(1);
    setLoadedMusicians([]);
  }, [resultScope]);

  useEffect(() => {
    if (musicians.length === 0) return;
    setLoadedMusicians((current) => {
      if (page === 1) return musicians;
      const currentIds = new Set(current.map(({ id }) => id));
      return [...current, ...musicians.filter(({ id }) => !currentIds.has(id))];
    });
  }, [musicians, page]);

  const sortedMusicians = useMemo(() => {
    const sorted = [...loadedMusicians];
    switch (sort) {
      case "price_asc":
        return sorted.sort((a, b) => (a.priceMin ?? 0) - (b.priceMin ?? 0));
      case "price_desc":
        return sorted.sort((a, b) => (b.priceMin ?? 0) - (a.priceMin ?? 0));
      case "rating":
        return sorted.sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0));
      case "distance":
        return sorted.sort((a, b) => (a.distance ?? 999) - (b.distance ?? 999));
      default:
        return sorted;
    }
  }, [loadedMusicians, sort]);

  const filteredByPrice = useMemo(() => {
    if (!priceRange) return sortedMusicians;
    return sortedMusicians.filter((musician) => {
      const min = musician.priceMin ?? 0;
      const max = musician.priceMax ?? 999999;
      return min >= priceRange[0] && max <= priceRange[1];
    });
  }, [sortedMusicians, priceRange]);

  const filters = (
    <SearchFilters
      selectedSkill={selectedSkill}
      onSelectSkill={setSelectedSkill}
      priceRange={priceRange}
      onPriceChange={setPriceRange}
      sort={sort}
      onSortChange={setSort}
    />
  );

  return (
    <div className="min-h-screen">
      <Header />

      <div className="sticky top-16 z-40 border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <PublicGenreChips
            selectedGenre={selectedGenre}
            onSelect={setSelectedGenre}
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(event) => {
                setSelectedGenre(null);
                setQuery(event.target.value);
              }}
              placeholder="Buscar por nome, instrumento, gênero musical..."
              className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
            <Button
              variant="secondary"
              size="md"
              onClick={() => setShowFilters((visible) => !visible)}
              className="md:hidden"
            >
              Filtros
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {clientLocation ? (
              <span className="rounded-lg border border-subtle bg-base px-3 py-2 text-sm text-primary">
                Local de referência: localização do perfil
              </span>
            ) : (
              <label className="flex items-center gap-2 text-sm text-primary">
                <span>Local de referência</span>
                <select
                  aria-label="Cidade de referência"
                  value={locationName === "Minha localização" ? "" : locationName}
                  onChange={(event) => chooseCity(event.target.value)}
                  className="rounded-lg border border-subtle bg-surface px-3 py-2 text-sm text-primary"
                >
                  <option value="">Selecione uma cidade</option>
                  {CITY_OPTIONS.map((city) => (
                    <option key={city.name} value={city.name}>{city.name}</option>
                  ))}
                </select>
              </label>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={useCurrentLocation}>
              Usar minha localização
            </Button>
            {coords && (
              <span className="text-xs text-muted">
                Raio: {RADIUS_STEPS[radiusStep] ? `${RADIUS_STEPS[radiusStep]} km` : "sem limite"}
              </span>
            )}
            {locationError && <span role="alert" className="text-xs text-red-600">{locationError}</span>}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex gap-6">
          <aside className="hidden w-64 flex-shrink-0 md:block">
            <div className="sticky top-36">{filters}</div>
          </aside>

          {showFilters && (
            <div className="fixed inset-0 z-50 md:hidden">
              <button
                type="button"
                aria-label="Fechar filtros"
                className="absolute inset-0 h-full w-full cursor-default bg-black/40"
                onClick={() => setShowFilters(false)}
              />
              <div className="absolute right-0 top-0 h-full w-80 overflow-y-auto bg-white p-6">
                <div className="mb-6 flex items-center justify-between">
                  <h2 className="font-semibold">Filtros</h2>
                  <button
                    type="button"
                    aria-label="Fechar filtros"
                    onClick={() => setShowFilters(false)}
                    className="text-xl text-gray-500 hover:text-gray-900"
                  >
                    ✕
                  </button>
                </div>
                {filters}
              </div>
            </div>
          )}

          <main className="flex-1">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-sm text-gray-600">
                {isLoading ? "Buscando..." : `${total} músico(s) encontrado(s)`}
              </p>
            </div>
            {isLoading && loadedMusicians.length === 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, index) => (
                  <MusicianCardSkeleton key={index} />
                ))}
              </div>
            ) : filteredByPrice.length > 0 ? (
              <CarouselRow title={coords ? "Músicos perto de você" : "Músicos disponíveis"}>
                {filteredByPrice.map((musician) => (
                  <MusicianCard key={musician.id} musician={musician} />
                ))}
              </CarouselRow>
            ) : (
              <div className="rounded-2xl border border-subtle bg-surface px-6 py-16 text-center">
                <h3 className="font-display text-lg font-semibold text-primary">Nenhum músico encontrado</h3>
                <p className="mt-1 text-sm text-muted">Tente ajustar os filtros ou ampliar a área de busca.</p>
              </div>
            )}
            {loadedMusicians.length < total ? (
              <div className="mt-6 text-center">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isLoading}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Ver mais músicos
                </Button>
              </div>
            ) : coords && radiusStep < RADIUS_STEPS.length - 1 ? (
              <div className="mt-6 text-center">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isLoading}
                  onClick={() => {
                    setLoadedMusicians([]);
                    setPage(1);
                    setRadiusStep((step) => step + 1);
                  }}
                >
                  Ver músicos mais distantes
                  <span className="ml-1">
                    ({RADIUS_STEPS[radiusStep + 1] ? `${RADIUS_STEPS[radiusStep + 1]} km` : "sem limite"})
                  </span>
                </Button>
              </div>
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-base">
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <p role="status" className="mb-4 text-sm text-muted">Carregando músicos...</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <MusicianCardSkeleton key={index} />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}