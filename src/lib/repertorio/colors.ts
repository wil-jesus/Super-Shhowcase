export const FOLDER_COLOR_ORDER = [
  "ROSE",
  "VIOLET",
  "BLUE",
  "TEAL",
  "GREEN",
  "AMBER",
  "RED",
  "SLATE",
] as const;

export type FolderColor = (typeof FOLDER_COLOR_ORDER)[number];

export const FOLDER_COLORS: Record<FolderColor, { label: string; hex: string }> = {
  ROSE: { label: "Rosa", hex: "#EC4899" },
  VIOLET: { label: "Lilás", hex: "#8B5CF6" },
  BLUE: { label: "Azul", hex: "#3B82F6" },
  TEAL: { label: "Verde-água", hex: "#14B8A6" },
  GREEN: { label: "Verde", hex: "#22C55E" },
  AMBER: { label: "Âmbar", hex: "#F59E0B" },
  RED: { label: "Vermelho", hex: "#EF4444" },
  SLATE: { label: "Grafite", hex: "#64748B" },
};
