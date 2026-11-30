import Link from "next/link";
import { diaryEntries } from "../../../content/diario";

const statusClasses = {
  "Em construção": "border-yellow-500/60 text-yellow-200",
  Lançado: "border-green-500/60 text-green-200",
  Planejado: "border-subtle text-muted",
};

export default function MeuPalcoLandingPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-12 sm:px-6 lg:py-20">
      <section className="grid gap-8 rounded-3xl border border-subtle bg-surface p-6 sm:p-10 lg:grid-cols-[1.4fr_0.8fr] lg:items-center">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent-start">
            Para músicos
          </p>
          <h1 className="mt-3 break-words text-2xl font-bold sm:text-5xl">
            Seu palco começa com a sua carreira.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-muted">
            O Meu Palco ajuda você a organizar datas e locais dos shows, acompanhar cachês e
            despesas e compartilhar uma agenda pública com seu cartão digital.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/register?role=MUSICIAN"
              className="rounded-xl bg-accent-gradient px-5 py-3 font-semibold text-accent-foreground shadow-lg shadow-purple-950/30"
            >
              Criar conta de músico
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-subtle px-5 py-3 font-semibold text-primary"
            >
              Já tenho conta
            </Link>
          </div>
        </div>
        <div className="grid min-w-0 gap-3">
          {[
            ["Agenda", "Reúna seus shows, horários, locais e status em um só lugar."],
            ["Caixa", "Veja cachês, custos por categoria e resultado por período."],
            ["Divulgação", "Compartilhe os shows públicos e seu cartão digital."],
          ].map(([title, text]) => (
            <article key={title} className="rounded-2xl border border-subtle bg-base p-4">
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="diario-title">
        <div className="mb-5">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-start">
            Transparência
          </p>
          <h2 id="diario-title" className="mt-1 text-2xl font-bold">
            Diário da Showcase
          </h2>
          <p className="mt-2 text-muted">
            Acompanhe o que já está disponível e o que ainda estamos preparando.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {diaryEntries.map((entry) => (
            <article key={entry.id} className="rounded-2xl border border-subtle bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-semibold">{entry.title}</h3>
                <span
                  className={`rounded-full border px-2 py-1 text-xs font-semibold ${statusClasses[entry.status]}`}
                >
                  {entry.status}
                </span>
              </div>
              <p className="mt-3 line-clamp-2 text-sm text-muted">{entry.text}</p>
              <time className="mt-4 block text-xs text-muted" dateTime={entry.date}>
                {new Date(`${entry.date}T12:00:00`).toLocaleDateString("pt-BR")}
              </time>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
