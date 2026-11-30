/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, Root } from "react-dom/client";

jest.mock("@/components/musician/CarouselRow", () => ({
  CarouselRow: ({
    title,
    children,
  }: {
    title: string;
    children: import("react").ReactNode;
  }) => require("react").createElement("section", { "aria-label": title }, children),
}));
jest.mock("@/components/musician/MusicianCard", () => ({
  MusicianCard: ({ musician }: { musician: { stageName: string } }) =>
    require("react").createElement("p", null, musician.stageName),
}));
jest.mock("@/components/ui/Skeleton", () => ({
  MusicianCardSkeleton: () => require("react").createElement("div", null, "Carregando"),
}));

import { HomeDiscovery } from "@/components/musician/HomeDiscovery";

describe("HomeDiscovery", () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchMock: jest.Mock;
  let originalFetch: typeof fetch | undefined;
  let genreData: Array<{ id: string; name: string }>;
  let skillData: Array<{ id: string; name: string; category: string }>;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    originalFetch = global.fetch;
    window.localStorage.clear();
    genreData = [];
    skillData = [];
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    fetchMock = jest.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return { ok: false, status: 401, json: async () => ({ error: "Não autenticado" }) } as Response;
      }
      if (url === "/api/genres") {
        if (genreData.length > 0) {
          return { ok: true, status: 200, json: async () => ({ data: genreData }) } as Response;
        }
        return { ok: false, status: 500, json: async () => ({ error: "Erro interno" }) } as Response;
      }
      if (url === "/api/skills") {
        return { ok: true, status: 200, json: async () => ({ data: skillData }) } as Response;
      }
      if (url === "/api/client/me") {
        return { ok: false, status: 401, json: async () => ({}) } as Response;
      }
      if (url.startsWith("/api/musicians?")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            musicians: [
              {
                id: "musician-1",
                stageName: "Banda Destaque",
                photoUrl: null,
                priceMin: 250,
                priceMax: null,
                verified: false,
                serviceRadiusKm: 50,
                distanceKm: null,
                rating: 4.5,
                skills: [],
                genres: [],
              },
            ],
          }),
        } as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    global.fetch = fetchMock as typeof fetch;
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    if (originalFetch) {
      global.fetch = originalFetch;
    } else {
      Reflect.deleteProperty(globalThis, "fetch");
    }
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  it("não consulta o perfil de cliente para um visitante", async () => {
    await act(async () => {
      root.render(createElement(HomeDiscovery));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/client/me")).toBe(false);
  });

  it("continua carregando Destaques se a consulta de gêneros falhar", async () => {
    const logError = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await act(async () => {
      root.render(createElement(HomeDiscovery));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(container.querySelector('[aria-label="Destaques"]')).not.toBeNull();
    expect(container.textContent).toContain("Banda Destaque");
    expect(container.textContent).toContain("Recarregar gêneros");
    expect(fetchMock.mock.calls.some(([input]) => String(input).startsWith("/api/musicians?"))).toBe(true);

    logError.mockRestore();
  });

  it("uses the instrument filter to load solo instrumentalists", async () => {
    genreData = [{ id: "opera", name: "Ópera" }];
    skillData = [{ id: "piano", name: "Piano", category: "INSTRUMENT" }];

    await act(async () => {
      root.render(createElement(HomeDiscovery));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    const pianistChip = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Pianista",
    );
    expect(pianistChip).toBeDefined();
    await act(async () => {
      pianistChip?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("instrument=Piano"))).toBe(true);
    expect(container.querySelector('[aria-label="Pianista"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Gêneros"]')).not.toBeNull();
  });
});
