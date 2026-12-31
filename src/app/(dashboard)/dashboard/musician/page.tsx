"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { DiscoverAreas } from "@/components/musician/DiscoverAreas";
import { GettingStarted } from "@/components/musician/GettingStarted";
import { WelcomeTour } from "@/components/musician/WelcomeTour";
import { useBookings } from "@/lib/hooks/use-bookings";
import { ACTIVE_BOOKING_STATUSES } from "@/lib/booking-flow";
import {
  clearTourState,
  computeStepStatus,
  getTourState,
  type TourState,
} from "@/lib/welcome-tour";

interface NamedItem {
  id: string;
  name: string;
}

interface MusicianSummary {
  id: string;
  stageName: string;
  bio: string | null;
  photoUrl: string | null;
  verified: boolean;
  skills: NamedItem[];
  genres: NamedItem[];
  priceMin: number | null;
  priceMax: number | null;
  serviceRadiusKm: number | null;
  latitude: number | null;
  longitude: number | null;
}

interface MediaItem {
  id: string;
  type: "IMAGE" | "VIDEO" | "AUDIO";
  url: string;
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatPriceRange(min: number | null, max: number | null) {
  if (min != null && max != null) return `${currency.format(min)} – ${currency.format(max)}`;
  if (min != null) return `A partir de ${currency.format(min)}`;
  if (max != null) return `Até ${currency.format(max)}`;
  return "Preço não informado";
}

const linkClasses = "text-sm font-medium text-blue-600 hover:text-blue-700";

export default function MusicianDashboardPage() {
  const { bookings, isLoading: bookingsLoading, isError: bookingsError } = useBookings(1, 10);
  const [musician, setMusician] = useState<MusicianSummary | null>(null);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [mediaError, setMediaError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Contagens para o "Comece por aqui": null = não foi possível carregar,
  // e o passo fica pendente em vez de ser dado como concluído.
  const [agendaEventCount, setAgendaEventCount] = useState<number | null>(null);
  const [songCount, setSongCount] = useState<number | null>(null);
  const [playbackSongCount, setPlaybackSongCount] = useState<number | null>(null);
  // Estado do tour de boas-vindas: null = ainda não verificado.
  const [tourState, setTourState] = useState<TourState | null>(null);

  const stepStatus = useMemo(
    () =>
      computeStepStatus({
        photoUrl: musician?.photoUrl ?? null,
        bio: musician?.bio ?? null,
        agendaEventCount,
        songCount,
        playbackSongCount,
      }),
    [musician, agendaEventCount, songCount, playbackSongCount],
  );

  useEffect(() => {
    async function load() {
      try {
        const response = await fetch("/api/musicians/me");
        if (!response.ok) throw new Error("Falha ao carregar perfil");
        const data: MusicianSummary = await response.json();
        setMusician(data);
        setTourState(getTourState(data.id));

        // Contagens do checklist — melhor esforço: se falhar, o passo
        // continua pendente e nada quebra.
        try {
          const agendaResponse = await fetch("/api/agenda/events?page=1&pageSize=1");
          if (agendaResponse.ok) {
            const agendaData = await agendaResponse.json();
            const total = agendaData?.pagination?.total;
            if (typeof total === "number") setAgendaEventCount(total);
          }
        } catch {
          // Passo do Meu Palco fica pendente.
        }
        try {
          const songsResponse = await fetch("/api/repertorio/songs");
          if (songsResponse.ok) {
            const songsData = await songsResponse.json();
            if (Array.isArray(songsData?.songs)) {
              setSongCount(songsData.songs.length);
              // Passo do playback: conta as cifras com playback enviado,
              // no mesmo carregamento — se falhar, fica pendente.
              const songs = songsData.songs as Array<{ playbackUrl?: string | null }>;
              setPlaybackSongCount(songs.filter((song) => song.playbackUrl != null).length);
            }
          }
        } catch {
          // Passos do repertório e do playback ficam pendentes.
        }

        try {
          const mediaResponse = await fetch(`/api/musicians/${data.id}/media`);
          if (!mediaResponse.ok) throw new Error("Falha ao carregar portfólio");
          const mediaData = await mediaResponse.json();
          setMedia(Array.isArray(mediaData.data) ? mediaData.data : []);
        } catch {
          setMediaError(true);
        }
      } catch {
        setError("Não foi possível carregar o seu perfil");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const hasLocation = musician?.latitude != null && musician?.longitude != null;
  const pendingBookings = bookings.filter((booking) =>
    ["REQUESTED", "PENDING_MUSICIAN"].includes(booking.status),
  );
  const paymentConfirmations = bookings.filter((booking) => booking.status === "PAYMENT_CLAIMED");
  // Status ativos centralizados em ACTIVE_BOOKING_STATUSES (lib/booking-flow):
  // a lista literal duplicada aqui já divergiu do resto do app no passado.
  // booking.status vem da API como string, enquanto a lista é BookingStatus[]
  // (enum do Prisma) — o cast é só de tipo, em runtime os valores são strings.
  const activeBookings = bookings.filter((booking) =>
    (ACTIVE_BOOKING_STATUSES as readonly string[]).includes(booking.status),
  );
  const nextBooking = activeBookings
    .filter((booking) => new Date(booking.event.date).getTime() >= Date.now())
    .sort((a, b) => new Date(a.event.date).getTime() - new Date(b.event.date).getTime())[0];

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {tourState === "pending" && musician && (
        <WelcomeTour musicianId={musician.id} onClose={(state) => setTourState(state)} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Meu painel</h1>
        <div className="flex gap-2">
          <Link href="/dashboard/musician/financeiro" className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Financeiro
          </Link>
          <Link href="/dashboard/musician/profile" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Editar perfil
          </Link>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3"><p className="text-sm text-red-700">{error}</p></div>}

      {loading ? (
        <>
          <div className="flex items-center gap-4">
            <Skeleton className="h-20 w-20 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-7 w-1/2" />
              <Skeleton className="h-4 w-full" />
            </div>
          </div>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </>
      ) : musician ? (
        <>
          <div className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white p-3">
            <Avatar name={musician.stageName} photoUrl={musician.photoUrl} size="lg" />
            <div className="min-w-0">
              <h2 className="truncate text-2xl font-bold text-gray-900">{musician.stageName}</h2>
              {musician.bio && <p className="line-clamp-1 text-sm text-gray-600">{musician.bio}</p>}
              <div className="mt-1">
                <Badge color={musician.verified ? "green" : "yellow"}>{musician.verified ? "Verificado" : "Aguardando verificação"}</Badge>
              </div>
            </div>
          </div>

          <GettingStarted
            status={stepStatus}
            onReplayTour={() => {
              clearTourState(musician.id);
              setTourState("pending");
            }}
          />

          <DiscoverAreas />

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <SummaryStat
              href="/dashboard/musician/bookings?filter=requests"
              label="Solicitações"
              value={bookingsLoading ? null : pendingBookings.length}
              pulse={pendingBookings.length > 0}
              pulseTone="request"
            />
            <SummaryStat
              href="/dashboard/musician/bookings?filter=active"
              label="Contratações ativas"
              value={bookingsLoading ? null : activeBookings.length}
            />
            <SummaryStat
              href="/dashboard/musician/bookings?filter=completed"
              label="Concluídas"
              value={bookingsLoading ? null : bookings.filter((booking) => booking.status === "COMPLETED").length}
            />
            <SummaryStat
              href="/dashboard/musician/bookings?filter=payment-claimed"
              label="Confirmar pagamento"
              value={bookingsLoading ? null : paymentConfirmations.length}
              pulse={paymentConfirmations.length > 0}
              pulseTone="confirm"
            />
            <VerificationStat verified={musician.verified} />
          </div>

          <Card>
            <CardBody className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-gray-500">Próxima contratação</p>
                {bookingsLoading ? (
                  <Skeleton className="mt-1 h-5 w-48" />
                ) : bookingsError ? (
                  <p className="mt-1 text-sm text-red-700">Não foi possível carregar as contratações.</p>
                ) : nextBooking ? (
                  <Link href={`/dashboard/musician/bookings/${nextBooking.id}`} className="mt-1 block truncate text-sm font-semibold text-gray-900 hover:text-brand-700">
                    {nextBooking.event.title} · {new Date(nextBooking.event.date).toLocaleDateString("pt-BR")}
                  </Link>
                ) : (
                  <p className="mt-1 text-sm text-gray-600">Nenhuma contratação futura confirmada.</p>
                )}
              </div>
              <Link href="/dashboard/musician/financeiro" className={linkClasses}>Ver financeiro</Link>
            </CardBody>
          </Card>

          <Card>
            <CardHeader><h2 className="font-semibold text-gray-900">Seu perfil</h2></CardHeader>
            <CardBody className="grid gap-4 p-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs text-gray-500">Habilidades</p>
                {musician.skills.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {musician.skills.map((skill) => <Badge key={skill.id} color="blue">{skill.name}</Badge>)}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">
                    Nenhuma habilidade selecionada. <Link href="/dashboard/musician/profile" className={linkClasses}>Editar perfil</Link>
                  </p>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs text-gray-500">Gêneros</p>
                {musician.genres.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {musician.genres.map((genre) => <Badge key={genre.id} color="purple">{genre.name}</Badge>)}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">
                    Nenhum gênero selecionado. <Link href="/dashboard/musician/profile" className={linkClasses}>Editar perfil</Link>
                  </p>
                )}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-semibold text-gray-900">Portfólio</h2>
                {!mediaError && <Badge color="gray">{media.length} {media.length === 1 ? "mídia" : "mídias"}</Badge>}
              </div>
            </CardHeader>
            <CardBody className="space-y-3 p-4">
              {mediaError ? (
                <p className="text-sm text-red-700">Não foi possível carregar o portfólio.</p>
              ) : media.length === 0 ? (
                <p className="text-sm text-gray-500">Nenhuma mídia no portfólio ainda.</p>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  {media.slice(0, 3).map((item) => (
                    <div key={item.id} className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-gray-100 text-3xl">
                      {item.type === "IMAGE" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.url} alt="Mídia do portfólio" className="h-full w-full object-cover" />
                      ) : (
                        <span role="img" aria-label={item.type === "VIDEO" ? "Vídeo" : "Áudio"}>{item.type === "VIDEO" ? "🎬" : "🎵"}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <Link href="/dashboard/musician/profile#portfolio" className={linkClasses}>Gerenciar portfólio</Link>
            </CardBody>
          </Card>

          <Card>
            <CardHeader><h2 className="font-semibold text-gray-900">Atendimento</h2></CardHeader>
            <CardBody className="grid gap-3 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-gray-500">Faixa de preço</p>
                <p className="font-medium text-gray-900">{formatPriceRange(musician.priceMin, musician.priceMax)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Raio de atendimento</p>
                <p className="font-medium text-gray-900">{musician.serviceRadiusKm != null ? `${musician.serviceRadiusKm} km` : "Não informado"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Localização</p>
                {hasLocation ? (
                  <p className="font-medium text-gray-900">Localização definida</p>
                ) : (
                  <Link href="/dashboard/musician/profile" className={linkClasses}>Definir localização</Link>
                )}
              </div>
            </CardBody>
          </Card>
        </>
      ) : null}
    </div>
  );
}

function SummaryStat({
  href,
  label,
  value,
  pulse = false,
  pulseTone = "request",
}: {
  href: string;
  label: string;
  value: number | null;
  pulse?: boolean;
  pulseTone?: "request" | "confirm";
}) {
  return (
    <Link
      href={href}
      aria-label={`${label}: ${value ?? "carregando"}`}
      className="group block rounded-xl cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
    >
      <Card
        pulse={pulse}
        pulseTone={pulseTone}
        role={pulse ? "region" : undefined}
        aria-label={pulse ? `Ação pendente: ${label}, ${value}` : undefined}
        aria-live={pulse ? "polite" : undefined}
      >
        <CardBody className="h-full p-3 transition-colors group-hover:bg-brand-50/30 group-focus-visible:bg-brand-50/30">
          {value === null ? <Skeleton className="h-6 w-8" /> : <p className="text-xl font-bold text-gray-900">{value}</p>}
          <p className="text-xs text-gray-500">{label}</p>
        </CardBody>
      </Card>
    </Link>
  );
}

function VerificationStat({ verified }: { verified: boolean }) {
  const [showInfo, setShowInfo] = useState(false);

  return (
    <div>
      <button
        type="button"
        aria-expanded={showInfo}
        aria-controls="verification-info"
        onClick={() => setShowInfo((current) => !current)}
        className="group block w-full cursor-pointer rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
      >
        <Card>
          <CardBody className="transition-colors group-hover:bg-brand-50/30 group-focus-visible:bg-brand-50/30">
            <p className="text-xl font-bold text-gray-900">{verified ? 0 : 1}</p>
            <p className="text-xs text-gray-500">Aguardando verificação</p>
          </CardBody>
        </Card>
      </button>
      {showInfo && (
        <div
          id="verification-info"
          role="region"
          aria-label="Informações sobre verificação"
          className="mt-2 rounded-lg border border-subtle bg-surface p-3 text-sm text-muted"
        >
          <p>
            {verified
              ? "Seu perfil já está verificado."
              : "O selo depende da revisão administrativa. Confira seus dados para mantê-los atualizados."}
          </p>
          <Link
            href="/dashboard/musician/profile"
            className="mt-2 inline-block cursor-pointer font-semibold text-brand-600 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            Revisar perfil
          </Link>
        </div>
      )}
    </div>
  );
}
