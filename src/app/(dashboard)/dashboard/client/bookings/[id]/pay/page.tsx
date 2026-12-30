"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BackButton } from "@/components/layout/BackButton";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { updateBookingStatus, useBooking } from "@/lib/hooks/use-bookings";
import { formatBRL } from "@/lib/event-format";
import { calculateCardSplit, MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT } from "@/lib/card-split";
import { getTokenizationErrorMessage, getPayCardErrorMessage } from "@/lib/card-tokenization";

// Pagamento com cartão via Mercado Pago (MercadoPago.js, v2 — Orders API).
// O número do cartão, a validade e o CVV nunca passam pelo servidor do
// Showcase nem pelo nosso JavaScript: são digitados nos campos seguros
// do Mercado Pago (iframes, Core Methods) e o front só recebe o token.
// Parcelamento fixo em 1 parcela (à vista) neste PR — o parcelamento via
// `mp.getInstallments` ficou para depois (ver `docs/MERCADOPAGO.md`).

const MP_SDK_URL = "https://sdk.mercadopago.com/js/v2";

// Ids dos containers onde os campos seguros do Mercado Pago são montados.
const CARD_NUMBER_FIELD_ID = "mp-card-number";
const EXPIRATION_DATE_FIELD_ID = "mp-card-expiration-date";
const SECURITY_CODE_FIELD_ID = "mp-card-security-code";

interface MercadoPagoCardTokenResult {
  id?: string;
  payment_method_id?: string;
  status?: string;
  // Devolvido pelo MercadoPago.js quando a tokenização falha sem
  // rejeitar: lista de causas com código e descrição do Mercado Pago.
  cause?: Array<{ code?: string; description?: string }>;
  // Campos de diagnóstico do token (nunca incluem dados do cartão):
  // `live_mode` diz se o token foi criado em modo produção e
  // `luhn_validation` se o número passou na validação de Luhn.
  live_mode?: boolean;
  luhn_validation?: boolean;
}

// Campo seguro do MercadoPago.js (Core Methods): o input real vive num
// iframe do Mercado Pago; aqui só montamos, ouvimos o BIN e desmontamos.
interface MercadoPagoField {
  mount(containerId: string): MercadoPagoField;
  unmount(): void;
  on(event: "binChange", handler: (data: { bin?: string }) => void): void;
  on(event: string, handler: (data: unknown) => void): void;
  update(options: Record<string, unknown>): void;
}

interface MercadoPagoFields {
  create(
    type: "cardNumber" | "expirationDate" | "securityCode",
    options?: { placeholder?: string }
  ): MercadoPagoField;
  createCardToken(data: {
    cardholderName: string;
    identificationType: string;
    identificationNumber: string;
  }): Promise<MercadoPagoCardTokenResult>;
}

interface MercadoPagoInstance {
  fields: MercadoPagoFields;
  getPaymentMethods(data: { bin: string }): Promise<{
    results?: Array<{ id?: string; payment_type_id?: string }>;
  }>;
}

declare global {
  interface Window {
    MercadoPago?: new (publicKey: string, options?: { locale?: string }) => MercadoPagoInstance;
  }
}

// Tempo máximo para o SDK do Mercado Pago carregar antes de desistir:
// sem timeout, uma tag travada deixava a promise pendente para sempre e
// os campos seguros nunca montavam, sem erro visível.
const MP_SDK_LOAD_TIMEOUT_MS = 15_000;

function loadMercadoPagoSdk(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Sem navegador"));
  if (window.MercadoPago) return Promise.resolve();
  return new Promise((resolve, reject) => {
    // Uma tag antiga pode estar travada: se o `load`/`error` dela já
    // disparou antes de ouvirmos (ou o carregamento falhou sem definir
    // `window.MercadoPago`), nenhum listener novo dispara e a promise
    // ficaria pendente para sempre. Removê-la e criar uma tag nova
    // recupera o carregamento.
    document.querySelector(`script[src="${MP_SDK_URL}"]`)?.remove();
    const script = document.createElement("script");
    script.src = MP_SDK_URL;
    script.async = true;
    const timeout = window.setTimeout(() => {
      script.remove();
      reject(new Error("Tempo esgotado ao carregar o Mercado Pago"));
    }, MP_SDK_LOAD_TIMEOUT_MS);
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.MercadoPago) resolve();
      else reject(new Error("Não foi possível carregar o Mercado Pago"));
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("Não foi possível carregar o Mercado Pago"));
    };
    document.head.appendChild(script);
  });
}

interface SavedCard {
  id: string;
  lastFourDigits: string | null;
  paymentMethodId: string | null;
  brand: string | null;
  expirationMonth: number | null;
  expirationYear: number | null;
  isDefault: boolean;
}

function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

const inputClass =
  "mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-none";

// Container dos campos seguros do Mercado Pago: mesma aparência dos
// inputs, com altura fixa para o iframe do campo preencher.
const secureFieldClass =
  "mt-1 flex h-10 w-full items-center rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus-within:border-brand-500 focus-within:outline-none";

export default function PaymentPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { booking, isLoading, mutate } = useBooking(id);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  // Confirmação embutida na página (sem window.confirm): o diálogo nativo
  // pode ser suprimido pelo navegador e, nesse caso, retorna false em
  // silêncio — o clique morre sem loading, sem erro e sem disparar o PATCH.
  const [pendingClaim, setPendingClaim] = useState(false);

  // --- Cartão via Mercado Pago ---
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [cardUnavailable, setCardUnavailable] = useState(false);
  const [savedCards, setSavedCards] = useState<SavedCard[]>([]);
  const [selectedCard, setSelectedCard] = useState<string>("new");
  const [cardholderName, setCardholderName] = useState("");
  const [cardCpf, setCardCpf] = useState("");
  const [saveCard, setSaveCard] = useState(false);
  const [pendingCard, setPendingCard] = useState(false);
  const [removeCardId, setRemoveCardId] = useState<string | null>(null);
  const [payerEmail, setPayerEmail] = useState("");
  // Depois de um 202, a cobrança fica em análise: não deixar pagar de novo
  // nesta sessão (a rota também bloqueia, enquanto houver pagamento aberto).
  const [cardInReview, setCardInReview] = useState(false);
  // Campos seguros (Core Methods): a bandeira vem do BIN digitado no
  // campo do número; os campos só existem quando "Usar outro cartão"
  // está selecionado.
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [cardFieldsReady, setCardFieldsReady] = useState(false);
  // `true` quando o BIN de 6 dígitos foi consultado e o Mercado Pago não
  // devolveu nenhuma bandeira: o botão fica desabilitado e a página
  // explica o motivo, em vez de travar em silêncio.
  const [brandNotDetected, setBrandNotDetected] = useState(false);
  // Contador das consultas de bandeira: respostas de BINs antigos (que
  // chegam depois de uma consulta mais recente) são ignoradas, para uma
  // rejeição atrasada não apagar uma bandeira já detectada.
  const binRequestRef = useRef(0);
  const mpInstanceRef = useRef<MercadoPagoInstance | null>(null);
  const mpFieldsRef = useRef<MercadoPagoField[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const keyResponse = await fetch("/api/payments/mercadopago/public-key");
        if (!keyResponse.ok) {
          if (!cancelled) setCardUnavailable(true);
          return;
        }
        const keyBody = (await keyResponse.json()) as { publicKey?: string };
        if (!keyBody.publicKey) {
          if (!cancelled) setCardUnavailable(true);
          return;
        }
        if (!cancelled) setPublicKey(keyBody.publicKey);

        const cardsResponse = await fetch("/api/payments/mercadopago/cards");
        if (cardsResponse.ok) {
          const cardsBody = (await cardsResponse.json()) as { cards?: SavedCard[] };
          const cards = cardsBody.cards ?? [];
          if (!cancelled) {
            setSavedCards(cards);
            const defaultCard = cards.find((card) => card.isDefault) ?? cards[0];
            if (defaultCard) setSelectedCard(defaultCard.id);
          }
        }

        const meResponse = await fetch("/api/auth/me");
        if (meResponse.ok) {
          const meBody = (await meResponse.json()) as { user?: { email?: string } };
          if (!cancelled && typeof meBody.user?.email === "string") {
            setPayerEmail(meBody.user.email);
          }
        }
      } catch {
        if (!cancelled) setCardUnavailable(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Monta os campos seguros do Mercado Pago (número, validade e CVV, em
  // iframes) quando o cliente vai pagar com um cartão novo. O número do
  // cartão nunca fica no nosso JavaScript: só o BIN sai do campo, para
  // descobrir a bandeira (`mp.getPaymentMethods`).
  const showNewCard = selectedCard === "new";
  // Os containers dos campos só existem no DOM depois que a contratação
  // carrega: enquanto `isLoading`, a página mostra <Skeleton/> no lugar
  // deles. Sem esperar, o efeito corria com a chave pública (fetch mais
  // rápido) e tentava montar os campos em containers inexistentes —
  // após F5 os campos às vezes não montavam. `bookingLoaded` é um
  // booleano estável para o efeito não remontar a cada revalidação do SWR.
  const bookingLoaded = !isLoading && booking != null;
  useEffect(() => {
    if (!publicKey || !showNewCard || !bookingLoaded) {
      mpFieldsRef.current.forEach((field) => field.unmount());
      mpFieldsRef.current = [];
      setCardFieldsReady(false);
      setPaymentMethodId("");
      setBrandNotDetected(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await loadMercadoPagoSdk();
        if (cancelled || !window.MercadoPago) return;
        const mp = new window.MercadoPago(publicKey, { locale: "pt-BR" });
        mpInstanceRef.current = mp;
        const cardNumberField = mp.fields
          .create("cardNumber", { placeholder: "Número do cartão" })
          .mount(CARD_NUMBER_FIELD_ID);
        const expirationDateField = mp.fields
          .create("expirationDate", { placeholder: "MM/AA" })
          .mount(EXPIRATION_DATE_FIELD_ID);
        const securityCodeField = mp.fields
          .create("securityCode", { placeholder: "CVV" })
          .mount(SECURITY_CODE_FIELD_ID);
        mpFieldsRef.current = [cardNumberField, expirationDateField, securityCodeField];
        cardNumberField.on("binChange", async (data) => {
          const bin = data?.bin ?? "";
          // O BIN só é confiável com 6 dígitos: consultar antes disso
          // devolve vazio e o `catch` antigo apagava a bandeira.
          if (bin.length < 6) {
            setPaymentMethodId("");
            setBrandNotDetected(false);
            return;
          }
          const requestId = ++binRequestRef.current;
          try {
            const { results } = await mp.getPaymentMethods({ bin });
            // Resposta de um BIN antigo: ignora, para não apagar a
            // bandeira do BIN atual.
            if (requestId !== binRequestRef.current) return;
            const method = results?.[0];
            if (method?.id) {
              setPaymentMethodId(method.id);
              setBrandNotDetected(false);
            } else {
              // BIN válido, mas sem bandeira reconhecida pelo Mercado
              // Pago (ex.: cartão de teste descontinuado): o botão fica
              // desabilitado e a página mostra o motivo.
              setPaymentMethodId("");
              setBrandNotDetected(true);
            }
          } catch {
            if (requestId !== binRequestRef.current) return;
            // Sem bandeira, a tokenização devolve o erro com a causa.
            setPaymentMethodId("");
          }
        });
        if (!cancelled) setCardFieldsReady(true);
      } catch {
        if (!cancelled) setCardUnavailable(true);
      }
    })();
    return () => {
      cancelled = true;
      mpFieldsRef.current.forEach((field) => field.unmount());
      mpFieldsRef.current = [];
      setCardFieldsReady(false);
      setBrandNotDetected(false);
    };
  }, [publicKey, showNewCard, bookingLoaded]);

  if (isLoading) return <Skeleton className="mx-auto h-64 w-full max-w-md rounded-xl" />;
  if (!booking) return <p className="text-gray-500">Contratação não encontrada</p>;

  const payable = Number(booking.value ?? 0) > 0;
  const canClaim = ["ACCEPTED", "CONFIRMED", "PENDING_PAYMENT"].includes(booking.status);
  const split = payable ? calculateCardSplit(booking.value) : null;
  const selectedSavedCard = savedCards.find((card) => card.id === selectedCard);
  const cardReady = !cardUnavailable && publicKey !== null && !cardInReview;
  // Número, validade e CVV vivem nos campos seguros do Mercado Pago e
  // não dá para validar aqui: o que dá para checar é o nome, o CPF e a
  // bandeira (detectada pelo BIN). O resto a tokenização valida e devolve
  // o motivo com código (ver `getTokenizationErrorMessage`).
  const newCardValid =
    cardFieldsReady &&
    paymentMethodId.length > 0 &&
    cardholderName.trim().length > 1 &&
    onlyDigits(cardCpf).length === 11;
  const canPayCard = payable && canClaim && cardReady && (selectedSavedCard ? true : newCardValid);

  // ACCEPTED/CONFIRMED passam primeiro por PENDING_PAYMENT; depois o cliente informa o pagamento.
  const handleClaim = async () => {
    // A confirmação já foi feita na página (pendingClaim); aqui o PATCH
    // é sempre disparado, com loading e erro visível — sem falha silenciosa.
    setPendingClaim(false);
    setProcessing(true);
    setError("");
    try {
      if (receiptFile) {
        const formData = new FormData();
        formData.set("file", receiptFile);
        const uploadResponse = await fetch(`/api/bookings/${booking.id}/receipt`, {
          method: "POST",
          body: formData,
        });
        if (!uploadResponse.ok) {
          const body = await uploadResponse.json().catch(() => null);
          throw new Error(body?.error ?? "Não foi possível enviar o comprovante");
        }
        setReceiptFile(null);
      }
      if (booking.status !== "PENDING_PAYMENT")
        await updateBookingStatus(booking.id, "PENDING_PAYMENT");
      await updateBookingStatus(booking.id, "PAYMENT_CLAIMED");
      await mutate();
      router.push(`/dashboard/client/bookings/${booking.id}`);
      router.refresh();
    } catch (claimError) {
      setError(claimError instanceof Error ? claimError.message : "Erro ao informar o pagamento");
      await mutate();
      setProcessing(false);
    }
  };

  const handleRemoveCard = async (cardId: string) => {
    setRemoveCardId(null);
    setProcessing(true);
    setError("");
    try {
      const response = await fetch(`/api/payments/mercadopago/cards/${cardId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Não foi possível remover o cartão");
      }
      const remaining = savedCards.filter((card) => card.id !== cardId);
      setSavedCards(remaining);
      if (selectedCard === cardId) setSelectedCard(remaining[0]?.id ?? "new");
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Erro ao remover o cartão");
    } finally {
      setProcessing(false);
    }
  };

  const handleCardPay = async () => {
    // A confirmação já foi feita na página (pendingCard).
    setPendingCard(false);
    setProcessing(true);
    setError("");
    setInfo("");
    try {
      if (!publicKey) throw new Error("Pagamento com cartão indisponível no momento");
      if (booking.status !== "PENDING_PAYMENT") {
        await updateBookingStatus(booking.id, "PENDING_PAYMENT");
      }

      // Uma chave por tentativa: repetir a mesma não cobra duas vezes.
      const idempotencyKey = crypto.randomUUID();
      let savedCardId: string | undefined;
      let cardToken: string | undefined;
      let resolvedPaymentMethodId: string | undefined;

      if (selectedSavedCard) {
        savedCardId = selectedSavedCard.id;
      } else {
        if (!newCardValid) throw new Error("Confira os dados do cartão");
        const mp = mpInstanceRef.current;
        if (!mp) throw new Error("Não foi possível carregar o Mercado Pago");
        // O token vai direto do navegador ao Mercado Pago: o número do
        // cartão, a validade e o CVV nunca passam pelo servidor do
        // Showcase — nem pelo nosso JavaScript, pois vivem nos campos
        // seguros (iframes) do Mercado Pago.
        const token = await mp.fields.createCardToken({
          cardholderName: cardholderName.trim(),
          identificationType: "CPF",
          identificationNumber: onlyDigits(cardCpf),
        });
        // A bandeira veio do BIN (estado paymentMethodId); o token pode
        // trazê-la também. Não usar variável local com o mesmo nome do
        // estado: ela sombrearia a bandeira detectada pelo binChange.
        const tokenPaymentMethodId = token.payment_method_id ?? paymentMethodId;
        if (!token.id || !tokenPaymentMethodId) {
          // Diagnóstico: a tokenização resolveu sem token, então a falha
          // aconteceu no navegador, antes de qualquer chamada ao servidor.
          // Registra só campos de diagnóstico — chaves do objeto, causa,
          // status, live_mode, luhn_validation, o id (nulo aqui) e a
          // bandeira detectada pelo BIN (estado paymentMethodId) — nunca
          // o token, o número do cartão, o CVV, o CPF, o nome do titular
          // nem a chave pública (o objeto traz `public_key`, que não é
          // registrado).
          console.error("[pay-card] token sem id", {
            keys: Object.keys(token ?? {}),
            cause: token?.cause ?? null,
            status: token?.status ?? null,
            liveMode: token?.live_mode ?? null,
            luhnValidation: token?.luhn_validation ?? null,
            tokenId: token?.id ?? null,
            paymentMethodId: paymentMethodId || null,
          });
          const causeCode = token?.cause?.[0]?.code;
          const causeDescription = token?.cause?.[0]?.description;
          if (typeof causeCode === "string" && causeCode) {
            throw new Error(
              `Não foi possível validar o cartão (código ${causeCode}).${typeof causeDescription === "string" && causeDescription ? ` ${causeDescription}` : ""}`
            );
          }
          throw new Error("Não foi possível validar o cartão. Confira os dados.");
        }
        cardToken = token.id;
        resolvedPaymentMethodId = tokenPaymentMethodId;

        if (saveCard) {
          // Salva primeiro e cobra com o cartão salvo: o token de uso
          // único já foi consumido no cadastro, então a cobrança usa o
          // cartão salvo — sem cobrar duas vezes.
          const saveResponse = await fetch("/api/payments/mercadopago/cards", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cardToken }),
          });
          if (!saveResponse.ok) {
            const body = await saveResponse.json().catch(() => null);
            throw new Error(body?.error ?? "Não foi possível salvar o cartão");
          }
          const savedBody = (await saveResponse.json()) as { card?: SavedCard };
          if (!savedBody.card?.id) throw new Error("Não foi possível salvar o cartão");
          savedCardId = savedBody.card.id;
          setSavedCards((current) => [savedBody.card as SavedCard, ...current]);
          cardToken = undefined;
          resolvedPaymentMethodId = undefined;
        }
      }

      const response = await fetch(`/api/bookings/${booking.id}/pay-card`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(savedCardId
            ? { savedCardId }
            : {
                cardToken,
                paymentMethodId: resolvedPaymentMethodId,
                payerEmail,
                // CPF do titular (só os dígitos): a Orders API o usa como
                // `payer.identification { type: "CPF", number }` — sem ele
                // a order pode ser recusada na validação.
                payerIdentification: onlyDigits(cardCpf),
              }),
          installments: 1,
          idempotencyKey,
        }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 200) {
        await mutate();
        router.push(`/dashboard/client/bookings/${booking.id}`);
        router.refresh();
        return;
      }
      if (response.status === 202) {
        setCardInReview(true);
        setInfo(
          "Pagamento em análise pelo Mercado Pago. Confirmaremos por aqui quando for aprovado — não é preciso pagar de novo."
        );
        await mutate();
        return;
      }
      // A rota devolve o código do erro quando há um (`errorCode` /
      // `causeCodes`): a tela mostra "Não foi possível pagar com cartão
      // (código: X)". Sem código, mantém a mensagem atual da rota.
      throw new Error(
        getPayCardErrorMessage({
          errorCode: body?.errorCode,
          causeCodes: body?.causeCodes,
          fallbackMessage:
            body?.error ??
            (response.status === 402
              ? "Pagamento com cartão não aprovado. Confira os dados ou tente outro cartão."
              : "Não foi possível processar o pagamento com cartão. Tente novamente."),
        })
      );
    } catch (cardError) {
      const tokenizationMessage = getTokenizationErrorMessage(cardError);
      if (tokenizationMessage) {
        console.error("[pay-card] falha na tokenização", cardError);
        setError(tokenizationMessage);
      } else {
        setError(cardError instanceof Error ? cardError.message : "Erro ao pagar com cartão");
      }
      await mutate();
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <BackButton />
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Pagamento</h1>
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}
      {info && (
        <div role="status" className="mb-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3">
          <p className="text-sm text-sky-800">{info}</p>
        </div>
      )}

      <Card className="mb-4">
        <CardBody>
          <div className="space-y-2 border-b border-gray-100 pb-4">
            <Row label="Músico" value={booking.musician?.stageName ?? "Músico"} />
            <Row label="Evento" value={booking.event?.title ?? "Evento"} />
            <Row
              label="Data"
              value={
                booking.event?.date
                  ? new Date(booking.event.date).toLocaleDateString("pt-BR")
                  : "Data não informada"
              }
            />
          </div>
          <div className="flex items-center justify-between py-4">
            <span className="text-gray-600">Valor combinado</span>
            <span className="text-2xl font-bold text-brand-600">
              {payable ? formatBRL(booking.value as number | string) : "—"}
            </span>
          </div>
          {!payable && (
            <p className="mb-4 text-sm text-red-600">
              Esta contratação não tem valor definido; defina um valor maior que zero antes de
              pagar.
            </p>
          )}
          {!canClaim && (
            <p className="mb-4 text-sm text-gray-500">
              Esta contratação não está aguardando pagamento.
            </p>
          )}
        </CardBody>
      </Card>

      {pendingCard && canClaim && (
        <Card
          className="mb-4 border-accent-start ring-1 ring-accent-start"
          role="alertdialog"
          aria-label="Confirmar pagamento com cartão"
        >
          <CardBody className="space-y-3">
            <p className="text-sm font-medium text-gray-900">
              Confirmar o pagamento de {payable ? formatBRL(booking.value as number | string) : "—"}{" "}
              com cartão?
            </p>
            <p className="text-sm text-gray-600">
              {selectedSavedCard
                ? `Cartão ${selectedSavedCard.brand ?? ""} •••• ${selectedSavedCard.lastFourDigits ?? ""}`
                : "Cartão informado agora"}{" "}
              · à vista (1 parcela)
            </p>
            {split && <SplitPreview split={split} />}
            <div className="flex flex-wrap justify-end gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={processing}
                onClick={() => setPendingCard(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                loading={processing}
                disabled={processing}
                onClick={handleCardPay}
              >
                Confirmar pagamento
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <Card className="mb-4">
        <CardBody className="space-y-4">
          <h2 className="font-semibold text-gray-900">Pagar com cartão</h2>
          {cardUnavailable ? (
            <p className="text-sm text-gray-500">
              Pagamento com cartão indisponível no momento. Você pode pagar com Pix direto abaixo.
            </p>
          ) : !publicKey ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : (
            <>
              <p className="text-xs text-gray-500">
                O número do cartão é enviado direto ao Mercado Pago e não passa pelo Showcase.
                Pagamento à vista (1 parcela).
              </p>
              {cardInReview && (
                <p className="text-sm text-sky-800">
                  Há um pagamento com cartão em análise para esta contratação. Aguarde a confirmação
                  antes de tentar de novo.
                </p>
              )}
              {savedCards.length > 0 && (
                <fieldset disabled={processing || cardInReview}>
                  <legend className="mb-2 text-sm font-medium text-gray-700">Cartão salvo</legend>
                  <div className="space-y-2">
                    {savedCards.map((card) => (
                      <label
                        key={card.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="saved-card"
                            checked={selectedCard === card.id}
                            onChange={() => setSelectedCard(card.id)}
                          />
                          <span className="font-medium text-gray-900">
                            {card.brand ?? "Cartão"} •••• {card.lastFourDigits ?? "••••"}
                          </span>
                          {card.expirationMonth && card.expirationYear && (
                            <span className="text-gray-500">
                              {String(card.expirationMonth).padStart(2, "0")}/{card.expirationYear}
                            </span>
                          )}
                          {card.isDefault && <span className="text-xs text-gray-400">Padrão</span>}
                        </span>
                        {removeCardId === card.id ? (
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              className="text-xs font-medium text-red-600"
                              onClick={() => handleRemoveCard(card.id)}
                            >
                              Confirmar remoção
                            </button>
                            <button
                              type="button"
                              className="text-xs text-gray-500"
                              onClick={() => setRemoveCardId(null)}
                            >
                              Voltar
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="text-xs text-gray-500 underline"
                            onClick={() => setRemoveCardId(card.id)}
                          >
                            Remover
                          </button>
                        )}
                      </label>
                    ))}
                    <label className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
                      <input
                        type="radio"
                        name="saved-card"
                        checked={selectedCard === "new"}
                        onChange={() => setSelectedCard("new")}
                      />
                      <span className="font-medium text-gray-900">Usar outro cartão</span>
                    </label>
                  </div>
                </fieldset>
              )}

              {selectedCard === "new" && (
                <div className="space-y-3">
                  <div className="block text-sm text-gray-600">
                    Número do cartão
                    <div id={CARD_NUMBER_FIELD_ID} className={secureFieldClass} />
                    {brandNotDetected && (
                      <p role="status" className="mt-1 text-sm text-amber-600">
                        Bandeira não detectada — confira o número do cartão.
                      </p>
                    )}
                  </div>
                  <label className="block text-sm text-gray-600">
                    Nome impresso no cartão
                    <input
                      type="text"
                      autoComplete="cc-name"
                      placeholder="Como está no cartão"
                      value={cardholderName}
                      onChange={(event) => setCardholderName(event.target.value)}
                      disabled={processing || cardInReview}
                      className={inputClass}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="block text-sm text-gray-600">
                      Validade
                      <div id={EXPIRATION_DATE_FIELD_ID} className={secureFieldClass} />
                    </div>
                    <div className="block text-sm text-gray-600">
                      CVV
                      <div id={SECURITY_CODE_FIELD_ID} className={secureFieldClass} />
                    </div>
                  </div>
                  <label className="block text-sm text-gray-600">
                    CPF do titular
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="000.000.000-00"
                      value={cardCpf}
                      onChange={(event) => setCardCpf(onlyDigits(event.target.value).slice(0, 11))}
                      disabled={processing || cardInReview}
                      className={inputClass}
                    />
                  </label>
                  <p className="text-xs text-gray-400">
                    Número, validade e CVV são digitados nos campos seguros do Mercado Pago e não
                    passam pelo Showcase.
                  </p>
                  <label className="flex items-center gap-2 text-sm text-gray-600">
                    <input
                      type="checkbox"
                      checked={saveCard}
                      onChange={(event) => setSaveCard(event.target.checked)}
                      disabled={processing || cardInReview}
                    />
                    Salvar este cartão para as próximas contratações
                  </label>
                </div>
              )}

              {split && (
                <div className="rounded-lg bg-gray-50 px-3 py-2">
                  <SplitPreview split={split} />
                </div>
              )}
              <Button
                type="button"
                onClick={() => setPendingCard(true)}
                loading={processing}
                disabled={!canPayCard || processing}
                size="lg"
                className="w-full"
              >
                {selectedSavedCard ? "Pagar com cartão salvo" : "Pagar com cartão"}
              </Button>
            </>
          )}
        </CardBody>
      </Card>

      {pendingClaim && canClaim && (
        <Card
          className="mb-4 border-accent-start ring-1 ring-accent-start"
          role="alertdialog"
          aria-label="Confirmar pagamento"
        >
          <CardBody className="space-y-3">
            <p className="text-sm font-medium text-gray-900">
              Confirma que você já fez o pagamento diretamente ao músico?
            </p>
            <p className="text-sm text-gray-600">
              O músico será notificado e deverá confirmar o recebimento.
            </p>
            <div className="flex flex-wrap justify-end gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={processing}
                onClick={() => setPendingClaim(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                loading={processing}
                disabled={processing}
                onClick={handleClaim}
              >
                Confirmar
              </Button>
            </div>
          </CardBody>
        </Card>
      )}
      <Card>
        <CardBody>
          <h2 className="mb-3 font-semibold text-gray-900">Pix direto ao músico</h2>
          <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-gray-600">
            <li>Combine com o músico, pelo chat da contratação, a chave Pix.</li>
            <li>Faça o Pix diretamente ao músico no valor acima.</li>
            <li>
              Volte aqui e clique em &quot;Já paguei&quot;. O músico confirmará o recebimento.
            </li>
          </ol>
          {canClaim && (
            <label className="mb-4 block text-sm text-gray-600">
              Comprovante do Pix (opcional)
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(event) => setReceiptFile(event.target.files?.[0] ?? null)}
                className="mt-2 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-medium file:text-brand-700"
              />
              <span className="mt-1 block text-xs text-gray-400">Imagem ou PDF, até 5 MB.</span>
            </label>
          )}
          <Button
            type="button"
            onClick={() => setPendingClaim(true)}
            loading={processing}
            disabled={!payable || !canClaim}
            size="lg"
            className="w-full"
          >
            Já paguei
          </Button>
          <p className="mt-4 text-center text-xs text-gray-400">
            O pagamento é feito diretamente ao músico. A plataforma cobra uma taxa do músico após a
            confirmação.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}

function SplitPreview({ split }: { split: ReturnType<typeof calculateCardSplit> }) {
  return (
    <div className="space-y-1 text-sm">
      <Row label="Valor" value={formatBRL(split.gross)} />
      <Row
        label={`Taxa do Mercado Pago (estimada, ${MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT}%)`}
        value={formatBRL(split.gatewayFee)}
      />
      <Row label="Parte da plataforma (6%)" value={formatBRL(split.platformShare)} />
      <Row label="Repasse ao músico" value={formatBRL(split.musicianShare)} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-gray-500">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
