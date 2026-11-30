import { Header } from "@/components/layout/Header";
import { Skeleton } from "@/components/ui/Skeleton";

export default function HomeLoading() {
  return (
    <div className="min-h-screen bg-base">
      <Header />
      <main aria-label="Carregando artistas">
        <Skeleton className="h-[440px] w-full rounded-none sm:h-[520px]" />
        <div className="mx-auto max-w-7xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
          {["Destaques da semana", "Novos artistas", "Artistas por gênero"].map((row) => (
            <section key={row} aria-label={`Carregando ${row}`}>
              <Skeleton className="mb-4 h-8 w-64 border-0 bg-surface" />
              <div className="flex gap-5 overflow-hidden">
                {[0, 1, 2, 3].map((item) => (
                  <Skeleton key={item} className="h-[400px] w-[280px] flex-none" />
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
