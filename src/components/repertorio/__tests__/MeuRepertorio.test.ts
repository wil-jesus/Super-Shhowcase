/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MeuRepertorio } from "@/components/repertorio/MeuRepertorio";

function jsonResponse(payload: unknown): Response {
  return { ok: true, json: async () => payload } as Response;
}

describe("MeuRepertorio", () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalFetch: typeof fetch | undefined;
  let fetchMock: jest.Mock;
  let songsResponse: unknown[];

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    originalFetch = global.fetch;
    songsResponse = [];
    fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/repertorio/folders") return jsonResponse({ folders: [] });
      if (url.startsWith("/api/repertorio/songs") && init?.method === "POST") {
        return jsonResponse({ song: { id: "song-1" } });
      }
      if (url.startsWith("/api/repertorio/songs")) return jsonResponse({ songs: songsResponse });
      return jsonResponse({});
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
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  it("imports supported text files into the selected folder", async () => {
    await act(async () => {
      root.render(createElement(MeuRepertorio));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const file = new File(["conteúdo"], "Minha música.txt", { type: "text/plain" });
    Object.defineProperty(file, "text", {
      configurable: true,
      value: jest.fn().mockResolvedValue("conteúdo da cifra"),
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    if (!input) throw new Error("Import input not found");
    Object.defineProperty(input, "files", { configurable: true, value: [file] });

    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/repertorio/songs" &&
          (init as RequestInit | undefined)?.method === "POST" &&
          JSON.parse(String((init as RequestInit).body)).title === "Minha música"
      )
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/repertorio/songs" &&
          (init as RequestInit | undefined)?.method === "POST" &&
          JSON.parse(String((init as RequestInit).body)).content === "conteúdo da cifra"
      )
    ).toBe(true);
  });

  it("rejects unsupported file extensions without posting them", async () => {
    await act(async () => {
      root.render(createElement(MeuRepertorio));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const file = new File(["image"], "cifra.png", { type: "image/png" });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    if (!input) throw new Error("Import input not found");
    Object.defineProperty(input, "files", { configurable: true, value: [file] });

    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).toContain("formato não permitido");
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/repertorio/songs" &&
          (init as RequestInit | undefined)?.method === "POST"
      )
    ).toBe(false);
  });

  it("continues importing the batch and reports an oversized file", async () => {
    await act(async () => {
      root.render(createElement(MeuRepertorio));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const makeFile = (name: string, content: string) => {
      const file = new File([""], name, { type: "text/plain" });
      Object.defineProperty(file, "text", {
        configurable: true,
        value: jest.fn().mockResolvedValue(content),
      });
      return file;
    };
    const files = [
      makeFile("primeira.txt", "letra um"),
      makeFile("grande.txt", "x".repeat(50001)),
      makeFile("terceira.cho", "letra três"),
    ];
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    if (!input) throw new Error("Import input not found");
    Object.defineProperty(input, "files", { configurable: true, value: files });

    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const importedBodies = fetchMock.mock.calls
      .filter(
        ([url, init]) =>
          String(url) === "/api/repertorio/songs" &&
          (init as RequestInit | undefined)?.method === "POST"
      )
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)));
    expect(importedBodies.map((body) => body.title)).toEqual(["primeira", "terceira"]);
    expect(container.textContent).toContain("grande.txt: excede 50 mil caracteres");
  });

  it("keeps a failed file listed and allows resending it", async () => {
    let failFirstPost = true;
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/repertorio/songs" && init?.method === "POST" && failFirstPost) {
        failFirstPost = false;
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: "database unavailable" }),
        } as Response;
      }
      const url = String(input);
      if (url === "/api/repertorio/folders") return jsonResponse({ folders: [] });
      if (url.startsWith("/api/repertorio/songs") && init?.method === "POST") {
        return jsonResponse({ song: { id: "song-1" } });
      }
      if (url.startsWith("/api/repertorio/songs")) return jsonResponse({ songs: songsResponse });
      return jsonResponse({});
    });

    await act(async () => {
      root.render(createElement(MeuRepertorio));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const file = new File(["conteúdo"], "Minha música.txt", { type: "text/plain" });
    Object.defineProperty(file, "text", {
      configurable: true,
      value: jest.fn().mockResolvedValue("conteúdo da cifra"),
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    if (!input) throw new Error("Import input not found");
    Object.defineProperty(input, "files", { configurable: true, value: [file] });

    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).toContain("Não foi possível salvar agora. Tente novamente.");
    expect(container.textContent).toContain("Minha música.txt");
    const retryButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Reenviar arquivos"
    );
    expect(retryButton).toBeDefined();

    await act(async () => {
      retryButton?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).not.toContain("Minha música.txt");
    expect(
      fetchMock.mock.calls.filter(
        ([url, init]) =>
          String(url) === "/api/repertorio/songs" &&
          (init as RequestInit | undefined)?.method === "POST"
      )
    ).toHaveLength(2);
  });

  it("shows the playback player and download link for a song with playback", async () => {
    songsResponse = [
      {
        id: "song-1",
        title: "Canção",
        artist: "Artista",
        musicalKey: "Am",
        content: "Letra",
        folderId: null,
        position: 0,
        deletedAt: null,
        playbackUrl: "https://utfs.io/f/playback-key",
        playbackName: "base.mp3",
        playbackSizeBytes: 1024,
      },
    ];
    await act(async () => {
      root.render(createElement(MeuRepertorio));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.querySelector("audio")).not.toBeNull();
    const downloadLink = container.querySelector<HTMLAnchorElement>('a[download="base.mp3"]');
    expect(downloadLink).not.toBeNull();
    expect(downloadLink?.getAttribute("href")).toBe("/api/repertorio/songs/song-1/playback");
    expect(container.textContent).toContain("Baixar playback");
  });

  it("uploads an MP3 as the song playback", async () => {
    songsResponse = [
      {
        id: "song-1",
        title: "Canção",
        artist: null,
        musicalKey: null,
        content: "Letra",
        folderId: null,
        position: 0,
        deletedAt: null,
        playbackUrl: null,
        playbackName: null,
        playbackSizeBytes: null,
      },
    ];
    await act(async () => {
      root.render(createElement(MeuRepertorio));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const file = new File(["audio"], "base.mp3", { type: "audio/mpeg" });
    const input = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="file"]')
    ).find((element) => element.accept.includes(".mp3"));
    expect(input).not.toBeUndefined();
    if (!input) throw new Error("Playback input not found");
    Object.defineProperty(input, "files", { configurable: true, value: [file] });

    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/repertorio/songs/song-1/playback" &&
          (init as RequestInit | undefined)?.method === "POST" &&
          (init as RequestInit | undefined)?.body instanceof FormData
      )
    ).toBe(true);
  });
});
