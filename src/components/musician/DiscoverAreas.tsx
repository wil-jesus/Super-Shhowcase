"use client";

import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import { DISCOVERY_AREAS } from "@/lib/welcome-tour";

/**
 * Cartões de descoberta do painel do músico: as áreas que antes só
 * apareciam dentro do menu da conta (Meu Palco e Meu Repertório) e o
 * Financeiro, cada uma com uma frase do que serve e o botão para entrar.
 * Não duplica a lista de contratações — é só o mapa das áreas.
 */
export function DiscoverAreas() {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {DISCOVERY_AREAS.map((area) => (
        <Card key={area.id}>
          <CardBody className="flex h-full flex-col p-4">
            <h2 className="font-semibold text-gray-900">{area.title}</h2>
            <p className="mt-1 flex-1 text-sm text-gray-600">{area.description}</p>
            <Link
              href={area.href}
              className="mt-3 inline-block text-sm font-medium text-blue-600 hover:text-blue-700"
            >
              {area.cta} →
            </Link>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
