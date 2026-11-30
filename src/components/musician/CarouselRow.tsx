"use client";

import { Children, ReactNode, useCallback, useEffect, useRef, useState } from "react";

export function CarouselRow({
  title,
  children,
  itemClassName = "w-[min(86vw,340px)]",
  depth = false,
}: {
  title: string;
  children: ReactNode;
  itemClassName?: string;
  depth?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const itemCount = Children.count(children);

  function scroll(direction: -1 | 1) {
    if (!scroller.current) return;
    scroller.current.scrollBy({
      left: direction * scroller.current.clientWidth * 0.8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  const scrollToIndex = useCallback((index: number) => {
    const track = scroller.current;
    const item = track?.children[index] as HTMLElement | undefined;
    if (!track || !item) return;
    track.scrollTo({
      left: item.offsetLeft - (track.clientWidth - item.clientWidth) / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, []);

  const updateActiveIndex = useCallback(() => {
    const track = scroller.current;
    if (!track || !depth) return;
    const center = track.getBoundingClientRect().left + track.clientWidth / 2;
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;
    Array.from(track.children).forEach((child, index) => {
      const bounds = child.getBoundingClientRect();
      const distance = Math.abs(bounds.left + bounds.width / 2 - center);
      if (distance < closestDistance) {
        closestIndex = index;
        closestDistance = distance;
      }
    });
    setActiveIndex(closestIndex);
  }, [depth]);

  useEffect(() => {
    const track = scroller.current;
    if (!track || !depth || itemCount === 0) return;
    const initialIndex = Math.min(
      Math.floor(track.clientWidth / (track.children[0]?.clientWidth || track.clientWidth) / 2),
      itemCount - 1,
    );
    const initialItem = track.children[initialIndex] as HTMLElement | undefined;
    if (initialItem) {
      track.scrollLeft = initialItem.offsetLeft - (track.clientWidth - initialItem.clientWidth) / 2;
    }
    updateActiveIndex();
    track.addEventListener("scroll", updateActiveIndex, { passive: true });
    window.addEventListener("resize", updateActiveIndex);
    return () => {
      track.removeEventListener("scroll", updateActiveIndex);
      window.removeEventListener("resize", updateActiveIndex);
    };
  }, [depth, itemCount, updateActiveIndex]);

  return (
    <section aria-label={title}>
      <div className="mb-1 flex items-center justify-between gap-4">
        <h2 className="font-display text-base font-semibold text-primary sm:text-lg">{title}</h2>
        <div className="hidden gap-2 sm:flex">
          <button
            type="button"
            aria-label={`Rolar ${title} para a esquerda`}
            onClick={() => scroll(-1)}
            className="carousel-arrow"
          >
            <ArrowIcon direction="left" />
          </button>
          <button
            type="button"
            aria-label={`Rolar ${title} para a direita`}
            onClick={() => scroll(1)}
            className="carousel-arrow"
          >
            <ArrowIcon direction="right" />
          </button>
        </div>
      </div>
      <div
        ref={scroller}
        className={`showcase-carousel flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-1 ${
          depth ? "showcase-carousel-depth" : ""
        }`}
      >
        {Children.map(children, (child, index) => (
          <div
            key={index}
            data-carousel-active={depth && index === activeIndex ? "true" : undefined}
            className={`${itemClassName} flex-none ${depth ? "snap-center" : "snap-start"}`}
            style={
              depth
                ? {
                    transform: `rotateY(${Math.max(-10, Math.min(10, (index - activeIndex) * 7))}deg) translateZ(${index === activeIndex ? 14 : 0}px) scale(${index === activeIndex ? 1.035 : 0.96})`,
                    opacity: Math.abs(index - activeIndex) > 2 ? 0.82 : 1,
                  }
                : undefined
            }
          >
            {child}
          </div>
        ))}
      </div>
      {depth && itemCount > 1 && (
        <div className="carousel-dots sm:hidden" role="group" aria-label={`${title}: posição`}>
          {Array.from({ length: itemCount }, (_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`${title}: item ${index + 1} de ${itemCount}`}
              aria-current={index === activeIndex ? "true" : undefined}
              onClick={() => scrollToIndex(index)}
              className="carousel-dot"
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="h-6 w-6"
    >
      {direction === "left" ? (
        <path d="M19 12H5m0 0 7 7m-7-7 7-7" />
      ) : (
        <path d="M5 12h14m0 0-7-7m7 7-7 7" />
      )}
    </svg>
  );
}
