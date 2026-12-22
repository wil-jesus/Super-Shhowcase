// Erro de tokenização do MercadoPago.js v2 (Core Methods).
//
// O `mp.fields.createCardToken` rejeita com um objeto que NÃO é instância de
// Error — `{ cause: [{ code, description }] }` — e o catch final de
// `handleCardPay` mostrava só "Erro ao pagar com cartão", sem o motivo
// real. Este helper extrai o código e a descrição da primeira causa,
// quando existirem, para exibir uma mensagem útil ao cliente. Também
// cobre o caso em que a tokenização resolve sem `token.id` (a página
// registra "[pay-card] token sem id" e monta o erro com o código da
// causa, quando houver).

export function getTokenizationErrorMessage(error: unknown): string | null {
  const cause = (error as { cause?: unknown } | null | undefined)?.cause;
  const first = Array.isArray(cause)
    ? (cause[0] as { code?: unknown; description?: unknown } | undefined)
    : undefined;
  const code = typeof first?.code === "string" ? first.code : undefined;
  const description = typeof first?.description === "string" ? first.description : undefined;
  if (!code && !description) return null;
  return `Não foi possível validar o cartão${code ? ` (código ${code})` : ""}. Confira os dados do cartão.${description ? ` ${description}` : ""}`;
}
