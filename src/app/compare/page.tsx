"use client";

import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { formatBRL } from "@/lib/event-format";
import { useSelection } from "@/lib/use-selection";

export default function ComparePage() {
  const { selected, remove, clear } = useSelection();

  return (
    <div className="min-h-screen bg-base pb-24">
      <Header />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-primary">Comparar músicos</h1>
            <p className="mt-1 text-sm text-muted">{selected.length} de 4 separados</p>
          </div>
          {selected.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={clear}>Limpar seleção</Button>
          )}
        </div>

        {selected.length === 0 ? (
          <Card>
            <CardBody className="py-12 text-center">
              <p className="font-semibold text-primary">Nenhum músico separado ainda.</p>
              <p className="mt-1 text-sm text-muted">Volte à busca e selecione até quatro músicos para comparar.</p>
              <Link href="/search" className="mt-4 inline-block">
                <Button type="button">Buscar músicos</Button>
              </Link>
            </CardBody>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {selected.map((musician) => (
              <Card key={musician.id} className="min-w-0">
                <CardBody className="flex h-full flex-col gap-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={musician.stageName} photoUrl={musician.photoUrl} size="md" />
                    <h2 className="min-w-0 font-display font-semibold text-primary">{musician.stageName}</h2>
                  </div>
                  <dl className="space-y-3 text-sm">
                    <div>
                      <dt className="text-muted">Avaliação</dt>
                      <dd className="font-semibold text-primary">
                        {musician.avgRating == null ? "Sem avaliações" : `★ ${musician.avgRating.toFixed(1)}`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Gêneros</dt>
                      <dd className="mt-1 flex flex-wrap gap-1">
                        {musician.genres.length
                          ? musician.genres.map((genre) => <Badge key={genre.id} color="purple">{genre.name}</Badge>)
                          : <span className="text-primary">Não informado</span>}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Preço a partir de</dt>
                      <dd className="font-semibold text-primary">
                        {musician.priceMin == null ? "A combinar" : formatBRL(musician.priceMin)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Distância</dt>
                      <dd className="font-semibold text-primary">
                        {musician.distance == null ? "Não informada" : `${musician.distance.toFixed(1)} km`}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-auto space-y-2 pt-2">
                    <Link
                      href={`/musicians/${musician.id}/book`}
                      className="flex min-h-11 items-center justify-center rounded-xl bg-accent-gradient px-3 text-center text-sm font-semibold text-accent-foreground transition hover:brightness-110"
                    >
                      Enviar solicitação de apresentação
                    </Link>
                    <button
                      type="button"
                      onClick={() => remove(musician.id)}
                      className="w-full py-2 text-xs text-muted hover:text-primary"
                    >
                      Remover da comparação
                    </button>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
