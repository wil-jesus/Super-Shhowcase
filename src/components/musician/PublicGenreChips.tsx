"use client";

import useSWR from "swr";

interface Genre {
  id: string;
  name: string;
}

export function PublicGenreChips({
  selectedGenre,
  onSelect,
}: {
  selectedGenre: string | null;
  onSelect: (genre: string | null) => void;
}) {
  const { data } = useSWR<{ data: Genre[] }>("/api/genres", async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Falha ao carregar gêneros");
    return response.json();
  });
  const genres = data?.data ?? [];

  if (genres.length === 0) return null;

  return (
    <nav aria-label="Filtrar por gênero" className="mb-3 flex gap-2 overflow-x-auto pb-1">
      <button
        type="button"
        onClick={() => onSelect(null)}
        aria-pressed={selectedGenre === null}
        className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
          selectedGenre === null
            ? "border-purple-300/50 bg-purple-400/20 text-white"
            : "border-subtle bg-white/5 text-muted hover:border-white/30 hover:text-white"
        }`}
      >
        Todos
      </button>
      {genres.map((genre) => (
        <button
          key={genre.id}
          type="button"
          onClick={() => onSelect(selectedGenre === genre.name ? null : genre.name)}
          aria-pressed={selectedGenre === genre.name}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
            selectedGenre === genre.name
              ? "border-purple-300/50 bg-purple-400/20 text-white"
              : "border-subtle bg-white/5 text-muted hover:border-white/30 hover:text-white"
          }`}
        >
          {genre.name}
        </button>
      ))}
    </nav>
  );
}
