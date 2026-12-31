/** @jest-environment jsdom */

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => require("react").createElement("a", { href, ...props }, children),
}));

import { DiscoverAreas } from "@/components/musician/DiscoverAreas";
import { GettingStarted } from "@/components/musician/GettingStarted";
import { WelcomeTour } from "@/components/musician/WelcomeTour";
import {
  clearTourState,
  computeStepStatus,
  countDoneSteps,
  getTourState,
  markTourDone,
  markTourSkipped,
  welcomeTourStorageKey,
  type StepStatus,
} from "@/lib/welcome-tour";

const MUSICIAN_ID = "musician-1";

describe("welcome-tour helpers", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("starts pending, remembers done and skipped per musician, and clears on replay", () => {
    expect(getTourState(MUSICIAN_ID)).toBe("pending");
    markTourDone(MUSICIAN_ID);
    expect(getTourState(MUSICIAN_ID)).toBe("done");
    expect(window.localStorage.getItem(welcomeTourStorageKey(MUSICIAN_ID))).toBe("done");
    clearTourState(MUSICIAN_ID);
    expect(getTourState(MUSICIAN_ID)).toBe("pending");

    markTourSkipped(MUSICIAN_ID);
    expect(getTourState(MUSICIAN_ID)).toBe("skipped");
    // Outro músico no mesmo navegador não herda o estado.
    expect(getTourState("musician-2")).toBe("pending");
  });

  it("only marks a step done from real data, never from a failed load", () => {
    expect(
      computeStepStatus({
        photoUrl: null,
        bio: null,
        agendaEventCount: null,
        songCount: null,
        playbackSongCount: null,
      })
    ).toEqual({ profile: false, "meu-palco": false, repertorio: false, playback: false });

    // Foto sem biografia não conclui o perfil.
    expect(
      computeStepStatus({
        photoUrl: "https://example.com/foto.jpg",
        bio: null,
        agendaEventCount: 0,
        songCount: 0,
        playbackSongCount: 0,
      })
    ).toEqual({ profile: false, "meu-palco": false, repertorio: false, playback: false });

    const done = computeStepStatus({
      photoUrl: "https://example.com/foto.jpg",
      bio: "MPB, voz e violão.",
      agendaEventCount: 2,
      songCount: 5,
      playbackSongCount: 3,
    });
    expect(done).toEqual({ profile: true, "meu-palco": true, repertorio: true, playback: true });
    expect(countDoneSteps(done)).toBe(4);

    // Cifras sem playback não concluem o passo do playback.
    expect(
      computeStepStatus({
        photoUrl: "https://example.com/foto.jpg",
        bio: "MPB, voz e violão.",
        agendaEventCount: 2,
        songCount: 5,
        playbackSongCount: 0,
      })
    ).toEqual({ profile: true, "meu-palco": true, repertorio: true, playback: false });
  });
});

describe("WelcomeTour component", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    window.localStorage.clear();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  async function render(node: ReactNode) {
    await act(async () => root.render(createElement(() => node)));
  }

  function clickButton(label: string) {
    const button = Array.from(container.querySelectorAll("button")).find(
      (el) => el.textContent?.trim() === label
    );
    expect(button).toBeDefined();
    return button as HTMLButtonElement;
  }

  it("walks through the 4 steps and finishes, persisting done", async () => {
    const onClose = jest.fn();
    await render(createElement(WelcomeTour, { musicianId: MUSICIAN_ID, onClose }));

    expect(container.textContent).toContain("Complete seu perfil e foto");
    expect(container.textContent).toContain("Passo 1 de 4");
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();

    await act(async () => clickButton("Próximo").click());
    expect(container.textContent).toContain("Monte seu Meu Palco (agenda)");
    expect(container.textContent).toContain("Passo 2 de 4");

    await act(async () => clickButton("Próximo").click());
    expect(container.textContent).toContain("Importe suas cifras");
    expect(container.textContent).toContain("Passo 3 de 4");

    await act(async () => clickButton("Próximo").click());
    expect(container.textContent).toContain("Envie seus playbacks");
    expect(container.textContent).toContain("Passo 4 de 4");
    expect(container.querySelector('a[href="/dashboard/musician/meu-repertorio"]')).not.toBeNull();

    await act(async () => clickButton("Concluir tour").click());
    expect(getTourState(MUSICIAN_ID)).toBe("done");
    expect(onClose).toHaveBeenCalledWith("done");
  });

  it("skipping persists skipped and closes", async () => {
    const onClose = jest.fn();
    await render(createElement(WelcomeTour, { musicianId: MUSICIAN_ID, onClose }));

    await act(async () => clickButton("Pular tour").click());
    expect(getTourState(MUSICIAN_ID)).toBe("skipped");
    expect(onClose).toHaveBeenCalledWith("skipped");
  });

  it("Escape skips the tour", async () => {
    const onClose = jest.fn();
    await render(createElement(WelcomeTour, { musicianId: MUSICIAN_ID, onClose }));

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(getTourState(MUSICIAN_ID)).toBe("skipped");
    expect(onClose).toHaveBeenCalledWith("skipped");
  });
});

describe("GettingStarted checklist", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  async function render(node: ReactNode) {
    await act(async () => root.render(createElement(() => node)));
  }

  it("shows progress and links each pending step to its area", async () => {
    const status: StepStatus = {
      profile: true,
      "meu-palco": false,
      repertorio: false,
      playback: false,
    };
    await render(createElement(GettingStarted, { status, onReplayTour: jest.fn() }));

    expect(container.textContent).toContain("Comece por aqui");
    expect(container.textContent).toContain("1 de 4 concluídos");
    expect(container.querySelector('a[href="/dashboard/musician/meu-palco"]')).not.toBeNull();
    expect(container.querySelector('a[href="/dashboard/musician/meu-repertorio"]')).not.toBeNull();
    expect(container.textContent).toContain("Envie seus playbacks");
    expect(container.textContent).toContain("Fazer agora");
  });

  it("shows the all-done state and the replay button", async () => {
    const onReplayTour = jest.fn();
    const status: StepStatus = {
      profile: true,
      "meu-palco": true,
      repertorio: true,
      playback: true,
    };
    await render(createElement(GettingStarted, { status, onReplayTour }));

    expect(container.textContent).toContain("4 de 4 concluídos");
    expect(container.textContent).toContain("Tudo pronto");
    const button = Array.from(container.querySelectorAll("button")).find((el) =>
      el.textContent?.includes("Ver o tour de boas-vindas de novo")
    );
    expect(button).toBeDefined();
    await act(async () => (button as HTMLButtonElement).click());
    expect(onReplayTour).toHaveBeenCalled();
  });
});

describe("DiscoverAreas", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  it("renders the three areas with links, without opening the account menu", async () => {
    await act(async () => root.render(createElement(DiscoverAreas)));

    expect(container.querySelector('a[href="/dashboard/musician/meu-palco"]')).not.toBeNull();
    expect(container.querySelector('a[href="/dashboard/musician/meu-repertorio"]')).not.toBeNull();
    expect(container.querySelector('a[href="/dashboard/musician/financeiro"]')).not.toBeNull();
    expect(container.textContent).toContain("Meu Palco");
    expect(container.textContent).toContain("Meu Repertório");
    expect(container.textContent).toContain("Financeiro");
  });
});
