/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, Root } from "react-dom/client";

const mockSignIn = jest.fn();
const mockMutate = jest.fn();
const mockRouter = { replace: jest.fn(), refresh: jest.fn() };

jest.mock("next-auth/react", () => ({
  signIn: (...args: unknown[]) => mockSignIn(...args),
}));
jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: import("react").ReactNode }) =>
    require("react").createElement("a", { href }, children),
}));
jest.mock("swr", () => ({
  mutate: (...args: unknown[]) => mockMutate(...args),
}));
jest.mock("@/lib/use-session", () => ({
  useSession: () => ({ session: undefined }),
}));

import LoginPage from "@/app/(auth)/login/page";

describe("LoginPage", () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalFetch: typeof fetch | undefined;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    originalFetch = global.fetch;
    global.fetch = jest.fn() as typeof fetch;
    mockSignIn.mockReset();
    mockMutate.mockReset();
    mockRouter.replace.mockReset();
    mockRouter.refresh.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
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

  async function submitValidLogin() {
    await act(async () => {
      root.render(createElement(LoginPage));
    });

    const email = container.querySelector<HTMLInputElement>('input[type="email"]');
    const password = container.querySelector<HTMLInputElement>('input[type="password"]');
    const form = container.querySelector("form");
    if (!email || !password || !form) throw new Error("Formulário de login não renderizado.");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setValue) throw new Error("Setter de input indisponível.");

    await act(async () => {
      setValue.call(email, "admin@example.com");
      email.dispatchEvent(new Event("input", { bubbles: true }));
      email.dispatchEvent(new Event("change", { bubbles: true }));
      setValue.call(password, "senha-valida");
      password.dispatchEvent(new Event("input", { bubbles: true }));
      password.dispatchEvent(new Event("change", { bubbles: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }

  it("mostra erro quando a autenticação retorna ok=false sem error", async () => {
    mockSignIn.mockResolvedValueOnce({ ok: false, error: null });

    await submitValidLogin();

    expect(container.textContent).toContain("Não foi possível autenticar. Tente novamente.");
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("mostra erro quando signIn lança uma exceção", async () => {
    const logError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockSignIn.mockRejectedValueOnce(new Error("network failure"));

    await submitValidLogin();

    expect(container.textContent).toContain("Não foi possível conectar para entrar. Tente novamente.");
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });

  it("mostra erro quando a validação da sessão falha após o login", async () => {
    const logError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockSignIn.mockResolvedValueOnce({ ok: true, error: null });
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500 });

    await submitValidLogin();

    expect(container.textContent).toContain("Não foi possível validar sua sessão após entrar. Tente novamente.");
    expect(mockRouter.replace).not.toHaveBeenCalled();
    logError.mockRestore();
  });
});
