"use client";

import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useSelection } from "@/lib/use-selection";
import { MAX_SELECTED_MUSICIANS } from "@/lib/selection-store";

export function SelectionTray() {
  const { selected, clear } = useSelection();
  if (selected.length === 0) return null;

  return (
    <aside
      aria-label="Músicos separados"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-subtle bg-surface/95 px-3 py-3 shadow-2xl backdrop-blur sm:px-6"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex -space-x-2">
            {selected.map((musician) => (
              <span key={musician.id} className="rounded-full ring-2 ring-surface">
                <Avatar name={musician.stageName} photoUrl={musician.photoUrl} size="sm" />
              </span>
            ))}
          </div>
          <p className="text-xs font-semibold text-primary sm:text-sm">
            {selected.length} de {MAX_SELECTED_MUSICIANS} separados
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={clear}>
          Limpar
        </Button>
        <Link
          href="/compare"
          className="inline-flex min-h-9 items-center justify-center rounded-lg bg-accent-gradient px-3 text-xs font-semibold text-accent-foreground sm:px-4 sm:text-sm"
        >
          Comparar
        </Link>
      </div>
    </aside>
  );
}
