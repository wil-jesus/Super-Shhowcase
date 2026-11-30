import { Header } from "@/components/layout/Header";
import { HomeHero } from "@/components/musician/HomeHero";
import { HomeDiscovery } from "@/components/musician/HomeDiscovery";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return (
    <div className="min-h-[100dvh] bg-base xl:flex xl:h-[100dvh] xl:flex-col">
      <div className="shrink-0">
        <Header />
      </div>
      <main className="xl:min-h-0 xl:flex-1">
        <HomeHero />

        <div className="mx-auto max-w-7xl space-y-2 px-4 py-3 sm:px-6 lg:px-8 lg:py-2">
          <HomeDiscovery />
        </div>
      </main>
    </div>
  );
}
