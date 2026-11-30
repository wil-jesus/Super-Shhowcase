/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

jest.mock("@/components/layout/BackButton", () => ({
  BackButton: () => require("react").createElement("button", null, "Voltar"),
}));
jest.mock("@/lib/hooks/use-musicians", () => ({
  useSkills: () => ({ skills: [] }),
}));

import EditMusicianProfilePage from "@/app/(dashboard)/dashboard/musician/profile/page";

const jsonResponse = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as Response;

describe("musician portfolio upload", () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalFetch: typeof fetch | undefined;
  let originalXhr: typeof XMLHttpRequest;
  let originalCreateObjectUrl: typeof URL.createObjectURL | undefined;
  let originalRevokeObjectUrl: typeof URL.revokeObjectURL | undefined;
  let uploadedFormData: FormData | null;
  let mediaReads: number;
  let xhrConstructor: jest.Mock;
  let xhr: {
    open: jest.Mock;
    send: jest.Mock;
    upload: { onprogress: ((event: ProgressEvent) => void) | null };
    onload: (() => void) | null;
    onerror: (() => void) | null;
    status: number;
    responseText: string;
  };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    originalFetch = global.fetch;
    originalXhr = globalThis.XMLHttpRequest;
    originalCreateObjectUrl = URL.createObjectURL;
    originalRevokeObjectUrl = URL.revokeObjectURL;
    uploadedFormData = null;
    mediaReads = 0;
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: jest.fn(() => "blob:portfolio-preview"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: jest.fn(),
    });

    xhr = {
      open: jest.fn(),
      send: jest.fn((body: FormData) => {
        uploadedFormData = body;
        xhr.upload.onprogress?.(
          new ProgressEvent("progress", { lengthComputable: true, loaded: 10, total: 10 }),
        );
        xhr.status = 207;
        xhr.responseText = JSON.stringify({
          results: [
            {
              index: 0,
              fileName: "accepted.png",
              media: { id: "media-1", type: "IMAGE", url: "https://media.example/accepted.png" },
            },
            { index: 1, fileName: "rejected.gif", error: "Formato de arquivo não permitido" },
          ],
        });
        xhr.onload?.();
      }),
      upload: { onprogress: null },
      onload: null,
      onerror: null,
      status: 0,
      responseText: "",
    };
    xhrConstructor = jest.fn(() => xhr);
    Object.defineProperty(globalThis, "XMLHttpRequest", {
      configurable: true,
      value: xhrConstructor,
    });

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/musicians/me") {
        return jsonResponse({
          id: "musician-1",
          stageName: "Artista",
          bio: null,
          photoUrl: null,
          latitude: null,
          longitude: null,
          serviceRadiusKm: 50,
          priceMin: null,
          priceMax: null,
          youtubeUrl: null,
          instagramUrl: null,
          skills: [],
          genres: [],
        });
      }
      if (url === "/api/genres") return jsonResponse({ data: [] });
      if (url === "/api/musicians/musician-1/media") {
        mediaReads += 1;
        return jsonResponse({
          data: mediaReads === 1
            ? []
            : [{ id: "media-1", type: "IMAGE", url: "https://media.example/accepted.png" }],
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as typeof fetch;

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    if (originalFetch) global.fetch = originalFetch;
    else Reflect.deleteProperty(globalThis, "fetch");
    Object.defineProperty(globalThis, "XMLHttpRequest", {
      configurable: true,
      value: originalXhr,
    });
    if (originalCreateObjectUrl) {
      Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        value: originalCreateObjectUrl,
      });
    } else {
      Reflect.deleteProperty(URL, "createObjectURL");
    }
    if (originalRevokeObjectUrl) {
      Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        value: originalRevokeObjectUrl,
      });
    } else {
      Reflect.deleteProperty(URL, "revokeObjectURL");
    }
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  it("uploads dropped files together and keeps a per-file failure visible", async () => {
    await act(async () => {
      root.render(createElement(EditMusicianProfilePage));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(mediaReads).toBe(1);

    const dropzone = container.querySelector('[aria-label="Área para arrastar e soltar arquivos de mídia"]');
    expect(dropzone).not.toBeNull();
    const droppedFiles = [
      new File(["image"], "accepted.png", { type: "image/png" }),
      new File(["image"], "rejected.gif", { type: "image/gif" }),
    ];
    const dropEvent = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, "dataTransfer", { value: { files: droppedFiles } });

    await act(async () => {
      dropzone?.dispatchEvent(dropEvent);
    });
    expect(container.textContent).toContain("accepted.png");
    expect(container.textContent).toContain("rejected.gif");

    const uploadButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Enviar arquivos",
    );
    expect(uploadButton).toBeDefined();
    expect(uploadButton?.disabled).toBe(false);
    await act(async () => {
      uploadButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(xhrConstructor).toHaveBeenCalledTimes(1);
    expect(xhr.open).toHaveBeenCalledWith("POST", "/api/musicians/musician-1/media");
    expect(uploadedFormData?.getAll("file")).toHaveLength(2);
    expect(container.textContent).toContain("1 arquivo enviado");
    expect(container.textContent).toContain("1 arquivo falhou");
    expect(container.textContent).toContain("Formato de arquivo não permitido");
  });
});
