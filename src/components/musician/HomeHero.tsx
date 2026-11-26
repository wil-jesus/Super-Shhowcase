"use client";

export function HomeHero() {
  return (
    <section className="relative isolate flex h-[min(30dvh,324px)] min-h-[200px] items-center overflow-hidden sm:min-h-[230px] xl:min-h-0">
      <div
        aria-hidden="true"
        className="home-hero-backdrop pointer-events-none absolute inset-0 -z-10 bg-cover bg-center"
        style={{
          backgroundImage:
            "url('https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=2200&q=85')",
        }}
      />
      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <h1 className="font-display text-3xl font-bold leading-[1.12] text-primary sm:text-4xl lg:text-5xl">
            Música ao vivo, do seu jeito
          </h1>
        </div>
      </div>
    </section>
  );
}
