"use client";

import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { WELCOME_TOUR_STEPS, countDoneSteps, type StepStatus } from "@/lib/welcome-tour";

/**
 * Cartão "Comece por aqui" do painel do músico: os mesmos 4 passos do
 * tour, com o progresso. Um passo só aparece como concluído quando há
 * dado real por trás (foto + biografia no perfil, evento na agenda,
 * cifra no repertório, playback enviado) — ver computeStepStatus em lib/welcome-tour.ts.
 * Quando tudo está pronto, o cartão vira um resumo e oferece rever o tour.
 */
export function GettingStarted({
  status,
  onReplayTour,
}: {
  status: StepStatus;
  onReplayTour: () => void;
}) {
  const doneCount = countDoneSteps(status);
  const allDone = doneCount === WELCOME_TOUR_STEPS.length;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-gray-900">Comece por aqui</h2>
          <p className="text-sm text-gray-500">
            {doneCount} de {WELCOME_TOUR_STEPS.length} concluídos
          </p>
        </div>
      </CardHeader>
      <CardBody className="space-y-3 p-4">
        {allDone ? (
          <p className="text-sm text-gray-600">
            Tudo pronto — seu perfil está completo, sua agenda montada, seu repertório importado e
            seus playbacks enviados. Bom show!
          </p>
        ) : (
          <ul className="space-y-3">
            {WELCOME_TOUR_STEPS.map((step) => {
              const done = status[step.id];
              return (
                <li key={step.id} className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <span
                      aria-label={done ? "Concluído" : "Pendente"}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        done ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {done ? "✓" : "○"}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-gray-900">{step.title}</p>
                      <p className="text-sm text-gray-500">{step.description}</p>
                    </div>
                  </div>
                  <Link
                    href={step.href}
                    className="shrink-0 text-sm font-medium text-blue-600 hover:text-blue-700"
                  >
                    {done ? "Abrir" : "Fazer agora"}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <button
          type="button"
          onClick={onReplayTour}
          className="cursor-pointer text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          Ver o tour de boas-vindas de novo
        </button>
      </CardBody>
    </Card>
  );
}
