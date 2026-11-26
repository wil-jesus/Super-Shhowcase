"use client";

import Link from "next/link";
import useSWR from "swr";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatBRL, formatEventDate } from "@/lib/event-format";
import {
  BOOKING_STATUS_COLORS,
  BOOKING_STATUS_LABELS,
} from "@/lib/booking-status";
import type { BookingItem } from "@/lib/hooks/use-bookings";

const fetcher = async (url: string): Promise<{ bookings: BookingItem[] }> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Não foi possível carregar as contratações em disputa");
  return response.json();
};

export default function AdminDisputedBookingsPage() {
  const { data, error, isLoading } = useSWR(
    "/api/bookings?role=admin&status=DISPUTED",
    fetcher,
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin" className="text-sm font-medium text-brand-600 hover:text-brand-700">
          Voltar ao painel
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">Bookings em disputa</h1>
        <p className="text-sm text-gray-600">Contratações que aguardam resolução administrativa.</p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((item) => <Skeleton key={item} className="h-24 w-full" />)}
        </div>
      ) : error ? (
        <Card><CardBody><p role="alert" className="text-sm text-red-700">{error.message}</p></CardBody></Card>
      ) : data?.bookings.length ? (
        <div className="space-y-3">
          {data.bookings.map((booking) => (
            <Card key={booking.id}>
              <CardBody className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-900">{booking.event.title}</p>
                  <p className="text-sm text-gray-600">
                    {booking.client?.user.name ?? "Cliente"} · {booking.musician.stageName}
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
          ))}
        </div>
      ) : (
        <Card>
          <CardBody className="py-10 text-center">
            <p className="text-sm text-gray-600">Nenhuma contratação em disputa.</p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
