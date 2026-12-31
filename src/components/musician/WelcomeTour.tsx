"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  WELCOME_TOUR_STEPS,
  markTourDone,
  markTourSkipped,
  type TourState,
} from "@/lib/welcome-tour";

/**
 * Tour de boas-vindas do músico: 3 passos, em modal, sem bloquear o painel
 * (o painel continua por trás e o tour pode ser pulado a qualquer momento).
 * Aparece só no primeiro login — depois de concluído ou pulado, o estado
 * fica salvo no localStorage e o tour não reaparece. O botão "Ir para"
 * de cada passo também conclui o tour, para ele não voltar quando o
 * músico voltar ao painel.
 */
export function WelcomeTour({
  musicianId,
  onClose,
}: {
  musicianId: string;
  onClose: (state: TourState) => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = WELCOME_TOUR_STEPS[stepIndex];
  const isLast = stepIndex === WELCOME_TOUR_STEPS.length - 1;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        markTourSkipped(musicianId);
        onClose("skipped");
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [musicianId, onClose]);

  function skip() {
    markTourSkipped(musicianId);
    onClose("skipped");
  }

  function finish() {
    markTourDone(musicianId);
    onClose("done");
  }

  function goToStepArea() {
    // Quem vai para a área a partir do tour já está usando o tour:
    // conclui para o modal não reaparecer ao voltar ao painel.
    markTourDone(musicianId);
    onClose("done");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-tour-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
          Bem-vindo à Showcase · Passo {stepIndex + 1} de {WELCOME_TOUR_STEPS.length}
        </p>
        <h2 id="welcome-tour-title" className="mt-2 text-xl font-bold text-gray-900">
          {step.title}
        </h2>
        <p className="mt-2 text-sm text-gray-600">{step.description}</p>
        <Link
          href={step.href}
          onClick={goToStepArea}
          className="mt-3 inline-block text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          {step.cta} →
        </Link>

        <div className="mt-4 flex gap-1.5" aria-hidden="true">
          {WELCOME_TOUR_STEPS.map((item, index) => (
            <span
              key={item.id}
              className={`h-1.5 flex-1 rounded-full ${index <= stepIndex ? "bg-blue-600" : "bg-gray-200"}`}
            />
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={skip}
            className="cursor-pointer rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100"
          >
            Pular tour
          </button>
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex(stepIndex - 1)}
                className="cursor-pointer rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Voltar
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={finish}
                className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Concluir tour
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIndex(stepIndex + 1)}
                className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Próximo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
