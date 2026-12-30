"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { BackButton } from "@/components/layout/BackButton";
import { useBooking } from "@/lib/hooks/use-bookings";
import { BOOKING_STATUS_COLORS as statusColors } from "@/lib/booking-status";
import { updateBookingStatus } from "@/lib/hooks/use-bookings";
import { EVENT_TYPE_LABELS, formatBRL } from "@/lib/event-format";
import { getEventEndAt, hasEventEnded } from "@/lib/booking-flow";
import { Avatar } from "@/components/ui/Avatar";
import { RatingInput, RatingStars } from "@/components/ui/RatingStars";

const statusLabels: Record<string, string> = {
  REQUESTED: "Aguardando resposta", ACCEPTED: "Aceito pelo músico", CONFIRMED: "Confirmado",
  PENDING_PAYMENT: "Aguardando pagamento", PAYMENT_CLAIMED: "Aguardando confirmação do músico", PAID: "Pago",
  IN_PROGRESS: "Em andamento", COMPLETED: "Concluído", REJECTED: "Recusado",
  CANCELLED: "Cancelado", DISPUTED: "Em disputa",
};

interface MessageItem { id: string; content: string; createdAt: string; sender?: { name: string } }
interface BookingReview { id: string; rating: number; comment: string | null }

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Falha ao carregar as mensagens");
  return response.json() as Promise<{ messages?: MessageItem[]; data?: MessageItem[] }>;
};

// `useSearchParams()` exige um boundary <Suspense> no App Router: sem
// ele, a pré-renderização da página falha. O conteúdo fica num
// componente interno e a página exportada só envolve em Suspense.
export default function BookingDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      }
    >
      <BookingDetailContent />
    </Suspense>
  );
}

function BookingDetailContent() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const justCreated = useSearchParams().get("created") === "1";
  const { booking, isLoading, isError, mutate } = useBooking(id);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState("");
  // Confirmação embutida na página (sem window.confirm): o diálogo nativo
  // pode ser suprimido pelo navegador e, nesse caso, retorna false em
  // silêncio — o clique morre sem loading, sem erro e sem disparar o PATCH.
  const [pendingConfirmService, setPendingConfirmService] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [savedReview, setSavedReview] = useState<BookingReview | null>(null);

  if (isLoading) return <div className="mx-auto max-w-3xl space-y-4"><Skeleton className="h-8 w-1/3" /><Skeleton className="h-48 w-full rounded-xl" /></div>;
  // Erro ao carregar (ex.: API fora ou sem permissão): mostra mensagem e
  // volta, em vez de cair no "Application error" do error boundary.
  if (isError) return <div className="py-16 text-center"><p className="text-gray-500">Não foi possível carregar a contratação. Tente novamente.</p><Button variant="secondary" className="mt-4" onClick={() => router.back()}>Voltar</Button></div>;
  if (!booking) return <div className="py-16 text-center"><p className="text-gray-500">Contratação não encontrada</p><Button variant="secondary" className="mt-4" onClick={() => router.back()}>Voltar</Button></div>;

  // A API pode devolver a contratação sem as relações de músico/evento
  // (ou um payload de erro): os acessos abaixo usam `?.` com valores
  // de reserva, para o render não lançar exceção e cair no error boundary.
  const musician = booking.musician ?? null;
  const event = booking.event ?? null;
  const eventDate = event?.date ? new Date(event.date) : null;
  const eventEnd =
    eventDate && event?.durationHours != null
      ? getEventEndAt(eventDate, event.durationHours)
      : null;
  const eventEnded =
    eventDate && event?.durationHours != null
      ? hasEventEnded(eventDate, event.durationHours)
      : false;
  const hasValue = Number(booking.value ?? 0) > 0;
  const canPay = ["ACCEPTED", "CONFIRMED", "PENDING_PAYMENT"].includes(booking.status) && !booking.payment;
  const canConfirmService =
    ["PAID", "IN_PROGRESS"].includes(booking.status) && !booking.clientConfirmedAt && eventEnded;
  const awaitingEventEnd =
    ["PAID", "IN_PROGRESS"].includes(booking.status) && !booking.clientConfirmedAt && !eventEnded;
  const review = savedReview ?? booking.reviews?.[0] ?? null;
  const reviewEligible = booking.status === "COMPLETED" && eventEnded;

  const confirmService = async () => {
    // A confirmação já foi feita na página (pendingConfirmService); aqui o
    // PATCH é sempre disparado, com loading e erro visível — sem falha silenciosa.
    setPendingConfirmService(false);
    setActing(true);
    setActionError("");
    try {
      await updateBookingStatus(booking.id, "COMPLETED");
      await mutate();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Falha ao confirmar o serviço");
    } finally {
      setActing(false);
    }
  };

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reviewRating < 1 || reviewRating > 5) {
      setReviewError("Selecione uma nota de 1 a 5 estrelas.");
      return;
    }

    setReviewSubmitting(true);
    setReviewError("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: booking.id,
          rating: reviewRating,
          comment: reviewComment.trim() || undefined,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Não foi possível enviar a avaliação.");
      if (!body?.review) throw new Error("A API não retornou a avaliação salva.");
      setSavedReview(body.review as BookingReview);
    } catch (submitError) {
      setReviewError(
        submitError instanceof Error ? submitError.message : "Não foi possível enviar a avaliação.",
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackButton />
      {justCreated && <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3"><p className="text-sm text-green-700">Solicitação enviada com sucesso! O músico foi notificado e responderá em breve.</p></div>}
      <div className="flex items-center justify-between">
        <div><Link href="/dashboard/client/bookings" className="text-sm text-brand-600 hover:text-brand-700">← Voltar</Link><h1 className="mt-1 text-2xl font-bold text-gray-900">{event?.title ?? "Contratação"}</h1><p className="text-sm text-gray-600">{eventDate ? eventDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Data não informada"}</p></div>
        <Badge color={statusColors[booking.status] ?? "gray"}>{statusLabels[booking.status] ?? booking.status}</Badge>
      </div>

      <Card><CardBody className="flex items-center gap-4"><Avatar name={musician?.stageName ?? "Músico"} photoUrl={musician?.photoUrl ?? null} size="md" /><div className="flex-1"><div className="flex items-center gap-2"><h2 className="font-semibold text-gray-900">{musician?.stageName ?? "Músico"}</h2>{musician?.verified && <Badge color="green">Verificado</Badge>}</div>{musician?.id && <Link href={`/musicians/${musician.id}`} className="text-sm text-brand-600 hover:text-brand-700">Ver perfil</Link>}</div></CardBody></Card>

      <Card><CardHeader><h2 className="font-semibold text-gray-900">Detalhes do evento</h2></CardHeader><CardBody className="space-y-3"><DetailRow label="Tipo" value={event?.type ? (EVENT_TYPE_LABELS[event.type] ?? event.type) : "Não informado"} /><DetailRow label="Endereço" value={event?.addressLabel ?? "Não informado"} />{booking.value != null && <DetailRow label="Valor" value={formatBRL(booking.value)} />}{event?.notes && <div><p className="text-xs text-gray-500">Observações</p><p className="mt-1 text-sm text-gray-700">{event.notes}</p></div>}</CardBody></Card>

      {booking.payment && <Card><CardHeader><h2 className="font-semibold text-gray-900">Pagamento</h2></CardHeader><CardBody className="space-y-3"><DetailRow label="Status" value={<Badge color={booking.payment.status === "RELEASED" ? "green" : "yellow"}>{booking.payment.status}</Badge>} />      <DetailRow label="Valor" value={formatBRL(booking.payment.amount)} /><DetailRow label="Taxa da plataforma" value={formatBRL(booking.payment.platformFee)} /></CardBody></Card>}

            {canPay && <Card pulse pulseTone="payment" role="region" aria-label="Ação pendente: pagamento" aria-live="polite"><CardBody className="text-center"><p className="mb-4 text-sm text-gray-600">{hasValue ? "Pague o músico diretamente (Pix) e informe aqui o pagamento." : "Defina um valor maior que zero com o músico antes de pagar."}</p>{hasValue && <Link href={`/dashboard/client/bookings/${booking.id}/pay`}><Button size="lg">Pagar {formatBRL(booking.value as number | string)}</Button></Link>}</CardBody></Card>}
            {booking.status === "PAYMENT_CLAIMED" && <Card><CardBody className="text-center"><p className="text-sm text-gray-600">Você informou o pagamento. Aguardando o músico confirmar o recebimento.</p></CardBody></Card>}
            {awaitingEventEnd && <Card><CardBody className="text-center"><p className="text-sm text-gray-600">A confirmação do serviço ficará disponível após o término do evento{eventEnd ? `, em ${eventEnd.toLocaleString("pt-BR")}` : ""}.</p></CardBody></Card>}
            {canConfirmService && <Card><CardBody className="space-y-3 text-center"><p className="text-sm text-gray-600">Depois do evento, confirme que o serviço foi realizado.</p>{actionError && <p role="alert" className="text-sm text-red-600">{actionError}</p>}{pendingConfirmService ? (<div role="alertdialog" aria-label="Confirmar serviço realizado" className="space-y-3 rounded-lg border border-accent-start p-3 ring-1 ring-accent-start"><p className="text-sm font-medium text-gray-900">Confirmar que o serviço foi realizado?</p><div className="flex flex-wrap justify-center gap-3"><Button type="button" variant="secondary" disabled={acting} onClick={() => setPendingConfirmService(false)}>Cancelar</Button><Button type="button" loading={acting} disabled={acting} onClick={confirmService}>Confirmar</Button></div></div>) : (<Button type="button" size="lg" loading={acting} onClick={() => setPendingConfirmService(true)}>Confirmar serviço realizado</Button>)}</CardBody></Card>}
            {["PAID", "IN_PROGRESS"].includes(booking.status) && booking.clientConfirmedAt && <Card><CardBody className="text-center"><p className="text-sm text-gray-600">Você confirmou. Aguardando a confirmação do músico.</p></CardBody></Card>}
      {reviewEligible && (
        <Card
          pulse={!review}
          pulseTone="review"
          role="region"
          aria-label={review ? "Avaliação enviada" : "Ação pendente: avaliar o músico"}
          aria-live="polite"
        >
          <CardHeader><h2 className="font-semibold text-gray-900">Avaliação</h2></CardHeader>
          <CardBody>
            {review ? (
              <div role="status" className="space-y-2">
                <p className="font-medium text-gray-900">Avaliação enviada com sucesso.</p>
                <RatingStars value={review.rating} size="md" />
                {review.comment && <p className="text-sm text-gray-600">{review.comment}</p>}
              </div>
            ) : (
              <form onSubmit={submitReview} className="space-y-4">
                <fieldset>
                  <legend className="mb-2 text-sm font-medium text-gray-700">Como foi sua experiência?</legend>
                  <RatingInput value={reviewRating} onChange={setReviewRating} />
                </fieldset>
                <div>
                  <label htmlFor="booking-review-comment" className="mb-1 block text-sm font-medium text-gray-700">
                    Comentário (opcional)
                  </label>
                  <textarea
                    id="booking-review-comment"
                    value={reviewComment}
                    onChange={(event) => setReviewComment(event.target.value)}
                    maxLength={1000}
                    rows={3}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                  />
                </div>
                {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
                <Button type="submit" loading={reviewSubmitting} disabled={reviewRating === 0}>
                  Enviar avaliação
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      )}

      <Card><CardHeader><h2 className="font-semibold text-gray-900">Mensagens</h2></CardHeader><CardBody><ChatPanel bookingId={booking.id} /></CardBody></Card>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-center justify-between"><span className="text-sm text-gray-500">{label}</span><span className="text-sm font-medium text-gray-900">{value}</span></div>;
}

function ChatPanel({ bookingId }: { bookingId: string }) {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const { data, mutate } = useSWR(`/api/bookings/${bookingId}/messages`, fetcher, { refreshInterval: 5000 });

  useEffect(() => { setMessages(data?.messages ?? data?.data ?? []); }, [data]);

  const handleSend = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!input.trim()) return;
    setSending(true);
    try {
      const response = await fetch(`/api/bookings/${bookingId}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: input.trim() }) });
      if (!response.ok) throw new Error("Falha ao enviar mensagem");
      setInput("");
      await mutate();
    } finally { setSending(false); }
  };

  return <div className="space-y-3"><div className="max-h-64 space-y-2 overflow-y-auto">{messages.length === 0 ? <p className="py-4 text-center text-sm text-gray-400">Nenhuma mensagem ainda. Inicie a conversa!</p> : messages.map((message) => <div key={message.id} className="rounded-lg bg-gray-50 p-2"><p className="mb-0.5 text-xs text-gray-400">{new Date(message.createdAt).toLocaleString("pt-BR")}</p><p className="text-sm text-gray-700">{message.content}</p></div>)}</div><form onSubmit={handleSend} className="flex gap-2"><input type="text" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Digite uma mensagem..." className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-500" /><Button type="submit" size="sm" loading={sending}>Enviar</Button></form></div>;
}