export const MAX_SELECTED_MUSICIANS = 4;

export interface SelectedMusician {
  id: string;
  stageName: string;
  photoUrl: string | null;
  avgRating: number | null;
  genres: { id: string; name: string }[];
  priceMin: number | null;
  distance: number | null;
}

export function toggleSelectedMusician(
  current: SelectedMusician[],
  musician: SelectedMusician,
): { selected: SelectedMusician[]; status: "added" | "removed" | "limit" } {
  if (current.some(({ id }) => id === musician.id)) {
    return {
      selected: current.filter(({ id }) => id !== musician.id),
      status: "removed",
    };
  }
  if (current.length >= MAX_SELECTED_MUSICIANS) {
    return { selected: current, status: "limit" };
  }
  return { selected: [...current, musician], status: "added" };
}

export function removeSelectedMusician(current: SelectedMusician[], id: string) {
  return current.filter((musician) => musician.id !== id);
}
