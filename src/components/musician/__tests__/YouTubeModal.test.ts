/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { YouTubeModal } from "@/components/musician/YouTubeModal";

describe("YouTubeModal component", () => {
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

  it("creates the privacy-enhanced iframe only while the modal is open and closes on Escape", async () => {
    await act(async () => {
      root.render(createElement(YouTubeModal, { url: "youtu.be/abcdefghijk" }));
    });

    expect(container.querySelector("iframe")).toBeNull();
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-haspopup="dialog"]')?.click();
    });

    const iframe = container.querySelector<HTMLIFrameElement>("iframe");
    expect(iframe?.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1",
    );
    expect(container.querySelector('[role="dialog"]')?.getAttribute("aria-modal")).toBe("true");

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("does not turn unsupported URLs into links or embeds", async () => {
    await act(async () => {
      root.render(createElement(YouTubeModal, { url: "https://example.com/video" }));
    });

    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("Informe uma URL válida do YouTube.");
  });
});
