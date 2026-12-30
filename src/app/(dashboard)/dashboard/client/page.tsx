"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { useEvents } from "@/lib/hooks/use-events";
import { useBookings } from "@/lib/hooks/use-bookings";
import { BOOKING_STATUS_COLORS as bookingStatusColors } from "@/lib/booking-status";
import { hasEventEnded } from "@/lib/booking-flow";
import { EVENT_STATUS_LABELS, EVENT_TYPE_LABELS } from "@/lib/event-format";

const eventStatusColors: Record<string, "gray" | "green" | "yellow" | "red" | "blue"> = {
  OPEN: "blue",
  BOOKED: "green",
  CLOSED: "gray",
  CANCELLED: "red",
};

export default function ClientDashboard() {
  const { events, isLoading: eventsLoading } = useEvents(1, 3);
  const { bookings, isLoading: bookingsLoading } = useBookings(1, 5);

  const upcomingBookings = bookings.filter(
    (booking) => !["COMPLETED", "CANCELLED", "REJECTED"].includes(booking.status),
  );
  const pendingActions: Array<{
    booking: (typeof bookings)[number];
    label: string;
    tone: "payment" | "review";
  }> = [];
  bookings.forEach((booking) => {
    const needsPayment =
      ["ACCEPTED", "CONFIRMED", "PENDING_PAYMENT"].includes(booking.status) && !booking.payment;
    const needsReview =
      booking.status === "COMPLETED" &&
      hasEventEnded(booking.event.date, booking.event.durationHours) &&
      (booking.reviews?.length ?? 0) === 0;
    if (needsPayment) {
      pendingActions.push({ booking, label: "Pagamento pendente", tone: "payment" });
    } else if (needsReview) {
      pendingActions.push({ booking, label: "Avaliação pendente", tone: "review" });
    }
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Meus eventos</h1>
          <p className="text-sm text-gray-600">Gerencie seus eventos e contratações</p>
        </div>
        <div className="flex gap-2">
          <Link href="/search">
            <Button variant="secondary">Buscar músicos</Button>
          </Link>
          <Link href="/dashboard/client/events/new">
            <Button>Criar evento</Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Eventos ativos" value={eventsLoading ? null : events.filter((event) => ["OPEN", "BOOKED"].includes(event.status)).length} icon="📅" />
        <StatCard label="Solicitações pendentes" value={bookingsLoading ? null : bookings.filter((booking) => booking.status === "REQUESTED").length} icon="⏳" />
        <StatCard label="Pagos" value={bookingsLoading ? null : bookings.filter((booking) => ["PAID", "IN_PROGRESS"].includes(booking.status)).length} icon="✅" />
        <StatCard label="Concluídos" value={bookingsLoading ? null : bookings.filter((booking) => booking.status === "COMPLETED").length} icon="🎉" />
      </div>

      {!bookingsLoading && pendingActions.length > 0 && (
        <Card
          pulse
          pulseTone={pendingActions.some(({ tone }) => tone === "payment") ? "payment" : "review"}
          role="region"
          aria-label="Ações pendentes"
          aria-live="polite"
        >
          <CardHeader><h2 className="font-semibold text-gray-900">Ações pendentes</h2></CardHeader>
          <CardBody className="space-y-2">
            {pendingActions.map(({ booking, label }) => (
              <Link
                key={`${booking.id}-${label}`}
                href={`/dashboard/client/bookings/${booking.id}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 p-3 text-sm transition hover:border-brand-300 hover:bg-brand-50/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
              >
                <span className="font-medium text-gray-900">
                  {label}: {booking.musician.stageName} · {booking.event.title}
                </span>
                <span aria-hidden="true" className="text-brand-600">→</span>
              </Link>
            ))}
          </CardBody>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">Eventos recentes</h2>
              <Link href="/dashboard/client/events" className="text-sm text-brand-600 hover:text-brand-700">
                Ver todos
              </Link>
            </div>
          </CardHeader>
          <CardBody>
            {eventsLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 2 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
              </div>
            ) : events.length === 0 ? (
              <EmptyState
                icon="📅"
                title="Nenhum evento ainda"
                desc="Crie seu primeiro evento para contratar músicos"
                action={<Link href="/dashboard/client/events/new"><Button size="sm" className="mt-2">Criar evento</Button></Link>}
              />
            ) : (
              <div className="space-y-2">
                {events.map((event) => (
                  <Link key={event.id} href={`/dashboard/client/events/${event.id}`} className="block rounded-lg border border-gray-100 p-2.5 transition-colors hover:border-brand-200 hover:bg-brand-50/50">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-gray-900">{event.title}</p>
                        <p className="text-xs text-gray-500">
                          {new Date(event.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })}
                          {" · "}{EVENT_TYPE_LABELS[event.type] ?? event.type}
                        </p>
                      </div>
                      <Badge color={eventStatusColors[event.status] ?? "gray"}>{EVENT_STATUS_LABELS[event.status] ?? event.status}</Badge>
                    </div>
                    {event.bookings && event.bookings.length > 0 && <p className="mt-1 text-xs text-gray-400">{event.bookings.length} solicitação(ões)</p>}
                  </Link>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">Contratações ativas</h2>
              <Link href="/dashboard/client/bookings" className="text-sm text-brand-600 hover:text-brand-700">Ver todas</Link>
            </div>
          </CardHeader>
          <CardBody>
            {bookingsLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 2 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
              </div>
            ) : upcomingBookings.length === 0 ? (
              <EmptyState icon="🎵" title="Sem contratações ativas" desc="Busque músicos e faça sua primeira contratação" />
            ) : (
              <div className="space-y-2">
                {upcomingBookings.slice(0, 3).map((booking) => (
                  <Link key={booking.id} href={`/dashboard/client/bookings/${booking.id}`} className="block rounded-lg border border-gray-100 p-2.5 transition-colors hover:border-brand-200 hover:bg-brand-50/50">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Avatar name={booking.musician.stageName} photoUrl={booking.musician.photoUrl} size="xs" />
                        <div>
                          <p className="text-sm font-medium text-gray-900">{booking.musician.stageName}</p>
                          <p className="text-xs text-gray-500">{booking.event.title}</p>
                        </div>
                      </div>
                      <Badge color={bookingStatusColors[booking.status] ?? "gray"}>{booking.status}</Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon }: { label: string; value: number | null; icon: string }) {
  // value null = ainda carregando: mostra Skeleton em vez de "0" transitório.
  return <Card><CardBody className="flex items-center gap-2 p-3"><span className="text-xl">{icon}</span><div>{value === null ? <Skeleton className="h-6 w-8" /> : <p className="text-xl font-bold text-gray-900">{value}</p>}<p className="text-xs text-gray-500">{label}</p></div></CardBody></Card>;
}

function EmptyState({ icon, title, desc, action }: { icon: string; title: string; desc: string; action?: React.ReactNode }) {
  return <div className="py-8 text-center"><div className="mb-2 text-3xl">{icon}</div><p className="text-sm font-medium text-gray-700">{title}</p><p className="mt-1 text-xs text-gray-400">{desc}</p>{action}</div>;
}