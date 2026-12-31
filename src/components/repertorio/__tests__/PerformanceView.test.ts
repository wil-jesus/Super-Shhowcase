/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PerformanceView, type PerformSong } from "@/components/repertorio/PerformanceView";

const songs: PerformSong[] = [
  { id: "song-1", title: "Canção um", content: "Letra um" },
  {
    id: "song-2",
    title: "Canção dois",
    artist: "Artista",
    musicalKey: "Am",
    content: "Letra dois",
  },
];

describe("PerformanceView", () => {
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

  it("navigates songs with arrow keys and closes with Escape", async () => {
    const onClose = jest.fn();
    await act(async () => {
      root.render(createElement(PerformanceView, { songs, startIndex: 0, onClose }));
    });

    expect(container.textContent).toContain("Canção um");
    const previousButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Música anterior"]'
    );
    expect(previousButton?.disabled).toBe(true);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });
    expect(container.textContent).toContain("Canção dois");
    expect(previousButton?.disabled).toBe(false);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    });
    expect(container.textContent).toContain("Canção um");
    expect(previousButton?.disabled).toBe(true);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("changes font size and exposes playback speed selection", async () => {
    await act(async () => {
      root.render(createElement(PerformanceView, { songs, startIndex: 0, onClose: jest.fn() }));
    });

    const increaseFont = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Aumentar letra"]'
    );
    await act(async () => increaseFont?.click());
    expect(container.querySelector("pre")?.style.fontSize).toBe("22px");

    const slowSpeed = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Lenta"
    );
    await act(async () => slowSpeed?.click());
    expect(slowSpeed?.getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the audio player and download link when the song has a playback", async () => {
    const withPlayback: PerformSong[] = [
      {
        id: "song-1",
        title: "Canção um",
        content: "Letra um",
        playbackUrl: "https://utfs.io/f/playback-key",
        playbackName: "base.mp3",
        playbackSizeBytes: 1024,
      },
    ];
    await act(async () => {
      root.render(
        createElement(PerformanceView, { songs: withPlayback, startIndex: 0, onClose: jest.fn() })
      );
    });

    expect(container.querySelector("audio")).not.toBeNull();
    const downloadLink = container.querySelector<HTMLAnchorElement>('a[download="base.mp3"]');
    expect(downloadLink).not.toBeNull();
    expect(downloadLink?.getAttribute("href")).toBe("/api/repertorio/songs/song-1/playback");
  });
});
