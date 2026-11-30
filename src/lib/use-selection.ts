"use client";

import { useCallback, useEffect, useState } from "react";
import {
  removeSelectedMusician,
  SelectedMusician,
  toggleSelectedMusician,
} from "@/lib/selection-store";

const STORAGE_KEY = "showcase.selected-musicians";
const CHANGE_EVENT = "showcase:selected-musicians";

function isSelectedMusician(value: unknown): value is SelectedMusician {
  if (!value || typeof value !== "object") return false;
  const musician = value as Partial<SelectedMusician>;
  return (
    typeof musician.id === "string" &&
    typeof musician.stageName === "string" &&
    (typeof musician.photoUrl === "string" || musician.photoUrl === null) &&
    Array.isArray(musician.genres) &&
    (typeof musician.priceMin === "number" || musician.priceMin === null) &&
    (typeof musician.avgRating === "number" || musician.avgRating === null) &&
    (typeof musician.distance === "number" || musician.distance === null)
  );
}

function readSelection(): SelectedMusician[] {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter(isSelectedMusician).slice(0, 4)
      : [];
  } catch (error) {
    console.error("Não foi possível ler os músicos separados.", error);
    return [];
  }
}

export function useSelection() {
  const [selected, setSelected] = useState<SelectedMusician[]>([]);

  useEffect(() => {
    const sync = () => setSelected(readSelection());
    sync();
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const commit = useCallback((next: SelectedMusician[]) => {
    setSelected(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(CHANGE_EVENT));
    } catch (error) {
      console.error("Não foi possível salvar os músicos separados.", error);
    }
  }, []);

  const toggle = useCallback((musician: SelectedMusician) => {
    const result = toggleSelectedMusician(readSelection(), musician);
    if (result.status !== "limit") commit(result.selected);
    return result.status;
  }, [commit]);

  const remove = useCallback((id: string) => {
    commit(removeSelectedMusician(readSelection(), id));
  }, [commit]);

  const clear = useCallback(() => commit([]), [commit]);

  return { selected, toggle, remove, clear };
}
