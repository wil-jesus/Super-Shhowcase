// Tour de boas-vindas do músico e cartão "Comece por aqui".
//
// Não existe nenhum campo no banco para guardar se o músico já viu o tour
// (o modelo Musician não tem flag de onboarding), e criar uma migration +
// rota de API só para isso ficaria fora do escopo. Por isso o estado do
// tour vive no localStorage, no mesmo padrão que o app já usa
// (DISCOVERY_LOCATION_STORAGE_KEY em src/app/search/page.tsx e
// "meu-palco-theme" em src/components/agenda/MeuPalco.tsx). A chave é
// separada por músico, então um músico nunca herda o tour de outro no
// mesmo navegador. Se um dia o tour passar a ser persistido no servidor,
// basta trocar getTourState/markTourDone/markTourSkipped/clearTourState.

export type TourState = "pending" | "done" | "skipped";

export type TourStepId = "profile" | "meu-palco" | "repertorio" | "playback";

export interface TourStep {
  id: TourStepId;
  title: string;
  description: string;
  href: string;
  cta: string;
}

export const WELCOME_TOUR_STEPS: TourStep[] = [
  {
    id: "profile",
    title: "Complete seu perfil e foto",
    description:
      "Coloque sua foto, conte quem você é e escolha seus estilos — é o que o cliente vê primeiro quando procura um músico.",
    href: "/dashboard/musician/profile",
    cta: "Abrir meu perfil",
  },
  {
    id: "meu-palco",
    title: "Monte seu Meu Palco (agenda)",
    description:
      "Organize seus shows com data, local e cachê e compartilhe sua agenda pública com o cartão digital.",
    href: "/dashboard/musician/meu-palco",
    cta: "Abrir Meu Palco",
  },
  {
    id: "repertorio",
    title: "Importe suas cifras",
    description:
      "Monte seu repertório com as cifras das músicas que você toca — elas ficam organizadas por pasta e prontas para a hora do show.",
    href: "/dashboard/musician/meu-repertorio",
    cta: "Abrir Meu Repertório",
  },
  {
    id: "playback",
    title: "Envie seus playbacks",
    description:
      "Anexe o playback (MP3 ou WAV) em cada cifra do seu repertório — você ouve ali mesmo e baixa para usar offline na hora do show.",
    href: "/dashboard/musician/meu-repertorio",
    cta: "Abrir Meu Repertório",
  },
];

export interface DiscoveryArea {
  id: string;
  title: string;
  description: string;
  href: string;
  cta: string;
}

export const DISCOVERY_AREAS: DiscoveryArea[] = [
  {
    id: "meu-palco",
    title: "Meu Palco",
    description:
      "Sua agenda de shows com data, local e cachê, e o cartão digital para divulgar seus próximos shows.",
    href: "/dashboard/musician/meu-palco",
    cta: "Abrir Meu Palco",
  },
  {
    id: "repertorio",
    title: "Meu Repertório",
    description: "Suas cifras organizadas por pastas, prontas para abrir na hora do show.",
    href: "/dashboard/musician/meu-repertorio",
    cta: "Abrir Meu Repertório",
  },
  {
    id: "financeiro",
    title: "Financeiro",
    description:
      "O que você tem a receber, o que já recebeu e os repasses dos pagamentos com cartão.",
    href: "/dashboard/musician/financeiro",
    cta: "Abrir Financeiro",
  },
];

export function welcomeTourStorageKey(musicianId: string): string {
  return `showcase:welcome-tour:${musicianId}`;
}

function readTourState(musicianId: string): TourState {
  if (typeof window === "undefined") return "pending";
  try {
    const stored = window.localStorage.getItem(welcomeTourStorageKey(musicianId));
    if (stored === "done" || stored === "skipped") return stored;
  } catch {
    // localStorage indisponível (navegação privada, por exemplo): mostra o tour.
  }
  return "pending";
}

function writeTourState(musicianId: string, state: TourState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(welcomeTourStorageKey(musicianId), state);
  } catch {
    // Sem localStorage o tour só não é lembrado; nada quebra.
  }
}

export function getTourState(musicianId: string): TourState {
  return readTourState(musicianId);
}

export function markTourDone(musicianId: string): void {
  writeTourState(musicianId, "done");
}

export function markTourSkipped(musicianId: string): void {
  writeTourState(musicianId, "skipped");
}

export function clearTourState(musicianId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(welcomeTourStorageKey(musicianId));
  } catch {
    // Sem localStorage não há nada para limpar.
  }
}

export interface StepProgressInput {
  /** Foto do perfil. */
  photoUrl: string | null;
  /** Biografia do perfil. */
  bio: string | null;
  /** Quantidade de eventos na agenda (Meu Palco). null = não foi possível carregar. */
  agendaEventCount: number | null;
  /** Quantidade de cifras no repertório. null = não foi possível carregar. */
  songCount: number | null;
  /** Quantidade de cifras com playback enviado. null = não foi possível carregar. */
  playbackSongCount: number | null;
}

export type StepStatus = Record<TourStepId, boolean>;

/**
 * Um passo só é marcado como concluído com base em dados reais, nunca só
 * por ter sido visitado:
 * - perfil: foto enviada E biografia preenchida;
 * - Meu Palco: pelo menos 1 evento na agenda;
 * - repertório: pelo menos 1 cifra importada;
 * - playback: pelo menos 1 cifra com playback enviado.
 * Quando a contagem não pôde ser carregada (null), o passo fica pendente.
 */
export function computeStepStatus(input: StepProgressInput): StepStatus {
  return {
    profile: input.photoUrl != null && input.bio != null && input.bio.trim().length > 0,
    "meu-palco": input.agendaEventCount != null && input.agendaEventCount > 0,
    repertorio: input.songCount != null && input.songCount > 0,
    playback: input.playbackSongCount != null && input.playbackSongCount > 0,
  };
}

export function countDoneSteps(status: StepStatus): number {
  return WELCOME_TOUR_STEPS.filter((step) => status[step.id]).length;
}
