/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MeuPalco } from "@/components/agenda/MeuPalco";

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const emptyBalance = {
  period: {
    type: "month",
    year: 2026,
    month: 11,
    from: "2026-11-01",
    to: "2026-11-30",
  },
  revenue: "0.00",
  costsByCategory: ["TRANSPORT", "FOOD", "LODGING", "EQUIPMENT", "MAINTENANCE", "OTHER"].map(
    (category) => ({ category, amount: "0.00" })
  ),
  expenseEvents: [],
  totalCosts: "0.00",
  profit: "0.00",
  showCount: 0,
  cityCount: 0,
};

describe("Meu Palco screens", () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalFetch: typeof fetch | undefined;
  let originalMatchMedia: typeof window.matchMedia | undefined;
  let fetchMock: jest.Mock;
  let eventsForRequest: (url: string) => unknown[];

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    originalFetch = global.fetch;
    originalMatchMedia = window.matchMedia;
    window.localStorage.clear();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: jest.fn(() => ({ matches: false })),
    });
    eventsForRequest = () => [];
    fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/agenda/balance")) {
        return { ok: true, json: async () => emptyBalance } as Response;
      }
      if (url.startsWith("/api/agenda/events")) {
        return { ok: true, json: async () => ({ data: eventsForRequest(url) }) } as Response;
      }
      return { ok: true, json: async () => ({}) } as Response;
    });
    global.fetch = fetchMock as typeof fetch;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    if (originalFetch) global.fetch = originalFetch;
    else Reflect.deleteProperty(globalThis, "fetch");
    if (originalMatchMedia) {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: originalMatchMedia,
      });
    } else {
      Reflect.deleteProperty(window, "matchMedia");
    }
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  it("uses the system theme by default and persists the musician's choice", async () => {
    await act(async () => {
      root.render(createElement(MeuPalco));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.querySelector("main")?.getAttribute("data-theme")).toBe("dark");
    const themeButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Tema claro"
    );
    await act(async () => themeButton?.click());

    expect(container.querySelector("main")?.getAttribute("data-theme")).toBe("light");
    expect(window.localStorage.getItem("meu-palco-theme")).toBe("light");
  });

  it("loads the monthly balance and explains an empty agenda", async () => {
    await act(async () => {
      root.render(createElement(MeuPalco));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).toContain("Sua agenda está vazia neste mês");

    const financeTab = Array.from(container.querySelectorAll('[role="tab"]')).find(
      (tab) => tab.textContent === "Caixa"
    );
    await act(async () => {
      financeTab?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).startsWith("/api/agenda/balance?period=month")
      )
    ).toBe(true);
    expect(container.textContent).toContain("Custos por categoria");
    expect(container.textContent).toContain("Nenhum evento encontrado para estes filtros");
  });

  it("shows the invalid field and reason returned by event validation", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/agenda/events" && init?.method === "POST") {
        return {
          ok: false,
          status: 400,
          json: async () => ({
            error: "Dados inválidos",
            issues: [{ path: ["state"], message: "Invalid" }],
          }),
        } as Response;
      }
      const url = String(input);
      if (url.startsWith("/api/agenda/balance")) {
        return { ok: true, json: async () => emptyBalance } as Response;
      }
      if (url.startsWith("/api/agenda/events")) {
        return { ok: true, json: async () => ({ data: eventsForRequest(url) }) } as Response;
      }
      return { ok: true, json: async () => ({}) } as Response;
    });

    await act(async () => {
      root.render(createElement(MeuPalco));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent?.includes("Novo show"))
        ?.click();
    });

    const dialog = container.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    if (!dialog) throw new Error("Event dialog not found");

    const setField = (labelText: string, value: string) => {
      const label = Array.from(dialog.querySelectorAll("label")).find((item) =>
        item.textContent?.trim().startsWith(labelText)
      );
      const input = label?.querySelector<HTMLInputElement>("input");
      if (!input) throw new Error(`Input not found for ${labelText}`);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    await act(async () => {
      setField("Nome do show", "Show teste");
      setField("Cidade", "Recife");
      setField("Estado (UF)", "PE");
    });
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).toContain("Dados inválidos — state: Invalid");
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/agenda/events" &&
          (init as RequestInit | undefined)?.method === "POST"
      )
    ).toBe(true);
  });

  it("fetches each visible month and marks only non-canceled show days", async () => {
    const now = new Date();
    const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const previousMonthFrom = dateKey(previousMonth);
    const previousMonthTo = dateKey(
      new Date(previousMonth.getFullYear(), previousMonth.getMonth() + 1, 0)
    );
    const canceledEventDate = dateKey(
      new Date(previousMonth.getFullYear(), previousMonth.getMonth(), 2)
    );
    eventsForRequest = (url) => {
      const from = new URL(url, "http://localhost").searchParams.get("from");
      if (from !== previousMonthFrom) return [];
      return [
        {
          id: "planned-event",
          title: "Show planejado",
          date: previousMonthFrom,
          startTime: "20:00",
          endTime: null,
          venueName: null,
          city: "Recife",
          state: "PE",
          status: "PLANNED",
          isPublic: false,
          fee: null,
          feeReceivedAt: null,
          notes: null,
          expenses: [],
        },
        {
          id: "canceled-event",
          title: "Show cancelado",
          date: canceledEventDate,
          startTime: "21:00",
          endTime: null,
          venueName: null,
          city: "Recife",
          state: "PE",
          status: "CANCELED",
          isPublic: false,
          fee: null,
          feeReceivedAt: null,
          notes: null,
          expenses: [],
        },
      ];
    };

    await act(async () => {
      root.render(createElement(MeuPalco));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const previousMonthButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mês anterior"]'
    );
    await act(async () => {
      previousMonthButton?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(
      fetchMock.mock.calls.some(([url]) => {
        const query = new URL(String(url), "http://localhost").searchParams;
        return (
          query.get("from") === previousMonthFrom &&
          query.get("to") === previousMonthTo &&
          query.get("pageSize") === "100"
        );
      })
    ).toBe(true);

    const markedDay = container.querySelector<HTMLButtonElement>(
      'button[aria-label*="Dia com show"]'
    );
    expect(markedDay?.className).toContain("ring-2");
    expect(markedDay?.className).toContain("opacity-70");
    expect(markedDay?.querySelector('span[aria-hidden="true"]')).not.toBeNull();
    expect(markedDay?.querySelector(".sr-only")?.textContent).toBe("Dia com show");
    expect(container.querySelectorAll("button[aria-label*='Dia com show']")).toHaveLength(1);
  });

  it("keeps December 25 marked after navigating away and back", async () => {
    const year = new Date().getFullYear();
    const decemberFrom = `${year}-12-01`;
    eventsForRequest = (url) => {
      const from = new URL(url, "http://localhost").searchParams.get("from");
      if (from !== decemberFrom) return [];
      return [
        {
          id: "christmas-show",
          title: "Show de Natal",
          date: `${year}-12-25`,
          startTime: "20:00",
          endTime: null,
          venueName: null,
          city: "Recife",
          state: "PE",
          status: "PLANNED",
          isPublic: false,
          fee: null,
          feeReceivedAt: null,
          notes: null,
          expenses: [],
        },
        {
          id: "canceled-holiday-show",
          title: "Show cancelado",
          date: `${year}-12-26`,
          startTime: "21:00",
          endTime: null,
          venueName: null,
          city: "Recife",
          state: "PE",
          status: "CANCELED",
          isPublic: false,
          fee: null,
          feeReceivedAt: null,
          notes: null,
          expenses: [],
        },
      ];
    };

    await act(async () => {
      root.render(createElement(MeuPalco));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const monthDelta = (year - new Date().getFullYear()) * 12 + (11 - new Date().getMonth());
    const monthButtonLabel = monthDelta < 0 ? "Mês anterior" : "Próximo mês";
    for (let step = 0; step < Math.abs(monthDelta); step += 1) {
      await act(async () => {
        container.querySelector<HTMLButtonElement>(
          `button[aria-label="${monthButtonLabel}"]`
        )?.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }

    const decemberDateLabel = new Date(year, 11, 25).toLocaleDateString("pt-BR");
    const findChristmasShow = () =>
      Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((button) =>
        button.getAttribute("aria-label")?.includes(`${decemberDateLabel}, Dia com show`)
      );
    expect(findChristmasShow()?.className).toContain("ring-2");
    expect(
      Array.from(container.querySelectorAll<HTMLButtonElement>("button")).some((button) =>
        button.getAttribute("aria-label")?.includes("Criar evento em") &&
        button.getAttribute("aria-label")?.includes(new Date(year, 11, 26).toLocaleDateString("pt-BR"))
      )
    ).toBe(true);
    expect(
      Array.from(container.querySelectorAll<HTMLButtonElement>("button")).filter((button) =>
        button.getAttribute("aria-label")?.includes("Dia com show")
      )
    ).toHaveLength(1);

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Próximo mês"]')?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Mês anterior"]')?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(findChristmasShow()?.className).toContain("ring-2");
    expect(
      fetchMock.mock.calls.filter(([url]) => {
        const query = new URL(String(url), "http://localhost").searchParams;
        return query.get("from") === decemberFrom;
      }).length
    ).toBeGreaterThanOrEqual(2);
  });
});
