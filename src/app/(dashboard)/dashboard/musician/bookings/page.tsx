"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useBookings, type BookingItem } from "@/lib/hooks/use-bookings";
import { formatBRL, formatEventDate } from "@/lib/event-format";
import {
  BOOKING_STATUS_COLORS,
  BOOKING_STATUS_LABELS,
} from "@/lib/booking-status";

type BookingFilter = "all" | "requests" | "active" | "payment-claimed" | "completed";

const filters: { value: BookingFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "requests", label: "Solicitações" },
  { value: "active", label: "Ativas" },
  { value: "payment-claimed", label: "Confirmar pagamento" },
  { value: "completed", label: "Concluídas" },
];

function isBookingFilter(value: string | null): value is BookingFilter {
  return filters.some((filter) => filter.value === value);
}

function matchesFilter(booking: BookingItem, filter: BookingFilter) {
  if (filter === "requests") {
    return ["REQUESTED", "PENDING_MUSICIAN"].includes(booking.status);
  }
  if (filter === "active") {
    return [
      "ACCEPTED",
      "CONFIRMED",
      "PENDING_PAYMENT",
      "PAYMENT_CLAIMED",
      "PAID",
      "IN_PROGRESS",
    ].includes(booking.status);
  }
  if (filter === "payment-claimed") return booking.status === "PAYMENT_CLAIMED";
  if (filter === "completed") return booking.status === "COMPLETED";
  return true;
}

export default function MusicianBookingsPage() {
  const searchParams = useSearchParams();
  const rawFilter = searchParams.get("filter");
  const filter: BookingFilter = isBookingFilter(rawFilter) ? rawFilter : "all";
  const { bookings, isLoading, isError } = useBookings(1, 100);
  const visibleBookings = bookings.filter((booking) => matchesFilter(booking, filter));

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard/musician"
          className="text-sm font-medium text-brand-600 hover:text-brand-700"
        >
          Voltar ao painel
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">Contratações</h1>
      </div>

      <nav aria-label="Filtrar contratações" className="flex flex-wrap gap-2">
        {filters.map(({ value, label }) => {
          const href =
            value === "all" ? "/dashboard/musician/bookings" : `/dashboard/musician/bookings?filter=${value}`;
          return (
            <Link
              key={value}
              href={href}
              aria-current={filter === value ? "page" : undefined}
              className={`rounded-full border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
                filter === value
                  ? "border-brand-500 bg-brand-50 text-brand-700"
                  : "border-gray-200 text-gray-600 hover:border-brand-300 hover:bg-brand-50/50"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </nav>

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-24 w-full" />
          ))}
        </div>
      ) : isError ? (
        <Card>
          <CardBody>
            <p role="alert" className="text-sm text-red-700">
              Não foi possível carregar as contratações.
            </p>
          </CardBody>
        </Card>
      ) : visibleBookings.length === 0 ? (
        <Card>
          <CardBody className="py-10 text-center">
            <p className="text-sm font-medium text-gray-700">
              Nenhuma contratação nesta categoria
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleBookings.map((booking) => (
            <Link
              key={booking.id}
              href={`/dashboard/musician/bookings/${booking.id}`}
              className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
            >
              <Card>
                <CardBody className="flex flex-wrap items-center justify-between gap-3 transition-colors hover:bg-brand-50/30">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-900">{booking.event.title}</p>
                    <p className="text-sm text-gray-600">
                      Cliente: {booking.client?.user.name ?? "Não informado"}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatEventDate(booking.event.date)} ·{" "}
                      {booking.value != null ? formatBRL(booking.value) : "Valor a combinar"}
                    </p>
                  </div>
                  <Badge color={BOOKING_STATUS_COLORS[booking.status] ?? "gray"}>
                    {BOOKING_STATUS_LABELS[booking.status] ?? booking.status}
                  </Badge>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
