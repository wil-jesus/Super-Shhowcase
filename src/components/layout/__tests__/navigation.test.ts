/** @jest-environment jsdom */

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

const mockUseSession = jest.fn();
const mockUseNotifications = jest.fn();
const mockMarkNotificationRead = jest.fn();
const mockRouterPush = jest.fn();
const mockMutate = jest.fn();
const mockFetch = jest.fn();
const originalFetch = global.fetch;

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
jest.mock("next-auth/react", () => ({
  signOut: jest.fn(),
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));
jest.mock("@/lib/use-session", () => ({
  useSession: () => mockUseSession(),
}));
jest.mock("@/lib/hooks/use-notifications", () => ({
  markNotificationRead: (...args: unknown[]) => mockMarkNotificationRead(...args),
  useNotifications: () => mockUseNotifications(),
}));

import { Header } from "@/components/layout/Header";
import { NotificationBell } from "@/components/layout/NotificationBell";

describe("role-aware navigation", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mockRouterPush.mockReset();
    mockMarkNotificationRead.mockReset().mockResolvedValue(undefined);
    mockMutate.mockReset().mockResolvedValue(undefined);
    mockFetch.mockReset().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "musician-profile-1" }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;
    mockUseNotifications.mockReturnValue({
      notifications: [],
      unreadCount: 0,
      isLoading: false,
      mutate: mockMutate,
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    global.fetch = originalFetch;
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  async function render(node: ReactNode) {
    await act(async () => root.render(createElement(() => node)));
  }

  it("shows only account links to visitors", async () => {
    mockUseSession.mockReturnValue({ isLoading: false, session: null });
    await render(createElement(Header));

    expect(container.textContent).toContain("Entrar");
    expect(container.textContent).toContain("Criar conta");
    expect(container.textContent).not.toContain("Explorar");
    expect(container.textContent).not.toContain("Administração");
    expect(container.querySelector('[aria-label="Notificações"]')).toBeNull();
    expect(container.textContent).not.toContain("Sair");
  });

  it("shows role links and account actions only inside the signed-in menu", async () => {
    mockUseSession.mockReturnValue({
      isLoading: false,
      session: { user: { id: "musician-1", name: "Musician", role: "MUSICIAN" } },
    });
    await render(createElement(Header));
    expect(container.querySelector('[aria-label="Menu da conta"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Editar perfil");
    expect(container.textContent).not.toContain("Sair");
    expect(container.textContent).not.toContain("Explorar");
    expect(container.textContent).not.toContain("Entrar");
    expect(container.textContent).not.toContain("Criar conta");
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Menu da conta"]')?.click()
    );
    expect(container.textContent).toContain("Meu painel");
    expect(container.textContent).toContain("Meu Palco");
    expect(container.textContent).toContain("Meu Repertório");
    const repertoireLink = Array.from(container.querySelectorAll("a")).find((link) =>
      link.textContent?.includes("Meu Repertório")
    );
    expect(repertoireLink?.getAttribute("href")).toBe(
      "/dashboard/musician/meu-repertorio"
    );
    expect(container.textContent).toContain("Editar perfil");
    // O link do perfil público usa o ID real do perfil do músico logado.
    await act(async () => {});
    const publicProfileLink = Array.from(container.querySelectorAll("a")).find((link) =>
      link.textContent?.includes("Ver meu perfil público")
    );
    expect(publicProfileLink?.getAttribute("href")).toBe("/musicians/musician-profile-1");
    const settingsLink = Array.from(container.querySelectorAll("a")).find((link) =>
      link.textContent?.includes("Configurações")
    );
    expect(settingsLink?.getAttribute("href")).toBe("/dashboard/settings");
    expect(container.textContent).toContain("Sair");
    expect(container.querySelector('[aria-label="Notificações"]')).not.toBeNull();
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Menu da conta"]')?.click()
    );

    mockUseSession.mockReturnValue({
      isLoading: false,
      session: { user: { id: "client-1", name: "Client", role: "CLIENT" } },
    });
    await act(async () => root.render(createElement(Header)));
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Menu da conta"]')?.click()
    );
    expect(container.textContent).toContain("Buscar músicos");
    expect(container.textContent).toContain("Configurações");
    expect(container.textContent).not.toContain("Ver meu perfil público");
    expect(container.textContent).not.toContain("Meu Repertório");
    expect(container.textContent).not.toContain("Entrar");
    expect(container.textContent).not.toContain("Criar conta");
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Menu da conta"]')?.click()
    );

    mockUseSession.mockReturnValue({
      isLoading: false,
      session: { user: { id: "admin-1", name: "Admin", role: "ADMIN" } },
    });
    await act(async () => root.render(createElement(Header)));
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Menu da conta"]')?.click()
    );
    expect(container.textContent).toContain("Administração");
    expect(container.textContent).toContain("Sair");
    expect(container.textContent).not.toContain("Meu Repertório");
    expect(container.textContent).not.toContain("Explorar");
    expect(container.textContent).not.toContain("Entrar");
    expect(container.textContent).not.toContain("Criar conta");
  });

  it("does not guess a public profile link when the musician profile fails to load", async () => {
    mockUseSession.mockReturnValue({
      isLoading: false,
      session: { user: { id: "musician-1", name: "Musician", role: "MUSICIAN" } },
    });
    mockFetch.mockRejectedValue(new Error("Falha de rede"));
    await render(createElement(Header));
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Menu da conta"]')?.click()
    );
    await act(async () => {});
    expect(container.textContent).toContain("Meu Palco");
    expect(container.textContent).not.toContain("Ver meu perfil público");
    expect(container.textContent).toContain("Configurações");
  });

  it.each([
    ["MUSICIAN", "NEW_REQUEST", "/dashboard/musician/bookings/booking-1"],
    ["CLIENT", "ACCEPTED", "/dashboard/client/bookings/booking-1"],
    ["ADMIN", "FEE_CHARGE_CREATED", "/admin/fees"],
  ])("marks %s notification read and routes it correctly", async (role, type, destination) => {
    mockUseSession.mockReturnValue({
      isLoading: false,
      session: { user: { id: "user-1", role } },
    });
    mockUseNotifications.mockReturnValue({
      notifications: [
        {
          id: "notification-1",
          type,
          title: "Notificação de teste",
          body: "Detalhes",
          read: false,
          readAt: null,
          createdAt: new Date().toISOString(),
          bookingId: "booking-1",
        },
      ],
      unreadCount: 1,
      isLoading: false,
      mutate: mockMutate,
    });

    await render(createElement(NotificationBell));
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Notificações"]')?.click();
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[role="menuitem"]')?.click();
    });

    expect(mockMarkNotificationRead).toHaveBeenCalledWith("notification-1");
    expect(mockRouterPush).toHaveBeenCalledWith(destination);
  });
});
