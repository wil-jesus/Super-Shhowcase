"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Header } from "@/components/layout/Header";
import { BackButton } from "@/components/layout/BackButton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { RatingStars } from "@/components/ui/RatingStars";
import { YouTubeModal } from "@/components/musician/YouTubeModal";
import {
  useMusicianProfile,
  useMusicianReviews,
} from "@/lib/hooks/use-musicians";

export default function MusicianProfilePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { musician, isLoading } = useMusicianProfile(id);
  const { reviews } = useMusicianReviews(id);

  if (isLoading) {
    return (
      <div className="min-h-screen">
        <Header />
        <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    );
  }

  if (!musician) {
    return (
      <div className="min-h-screen">
        <Header />
        <div className="mx-auto max-w-4xl px-4 py-16 text-center">
          <div className="mb-4 text-5xl">🔍</div>
          <h1 className="text-xl font-semibold text-gray-900">
            Músico não encontrado
          </h1>
          <Link href="/search" className="mt-4 inline-block">
            <Button variant="secondary">Voltar para busca</Button>
          </Link>
        </div>
      </div>
    );
  }

  const rating =
    musician.avgRating !== null && musician.totalReviews !== null && musician.totalReviews > 0
      ? Number(musician.avgRating).toFixed(1)
      : null;

  return (
    <div className="min-h-screen">
      <Header />

      <div className="mx-auto max-w-4xl px-4 pt-4 sm:px-6 lg:px-8">
        <BackButton />
      </div>

      <section className="relative isolate mb-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-br from-brand-500 to-brand-900"
        />
        <div className="relative z-10 mx-auto max-w-4xl px-4 pt-8 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-subtle bg-surface/95 p-4 shadow-xl sm:flex-row sm:items-center sm:gap-5">
            <Avatar name={musician.stageName} photoUrl={musician.photoUrl} size="xl" />
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <h1 className="text-2xl font-bold text-gray-900">
                  {musician.stageName}
                </h1>
                {musician.verified && <Badge color="green">Verificado</Badge>}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-gray-600 sm:justify-start">
                {rating ? (
                  <span className="flex items-center gap-1">
                    <RatingStars value={Number(musician.avgRating)} size="md" />
                    <span className="font-medium">{rating}</span>
                    <span className="text-gray-400">
                      ({musician.totalReviews} avaliações)
                    </span>
                  </span>
                ) : (
                  <span className="text-sm text-gray-600">Sem avaliações ainda</span>
                )}
                {musician.latitude !== null && musician.longitude !== null && (
                  <span>📍 Atende raio de {musician.serviceRadiusKm}km</span>
                )}
              </div>
            </div>

            <div className="w-full sm:w-auto">
              <Link href={`/musicians/${musician.id}/book`}>
                <Button type="button" size="lg" className="w-full">Solicitar contratação</Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-6 pb-12 md:grid-cols-3">
          <div className="space-y-6 md:col-span-2">
            <Card>
              <CardBody>
                <h2 className="mb-2 font-semibold text-gray-900">Sobre</h2>
                {musician.bio ? (
                  <p className="whitespace-pre-wrap text-sm text-gray-600">
                    {musician.bio}
                  </p>
                ) : (
                  <p className="text-sm text-gray-400">
                    Este músico ainda não adicionou uma biografia.
                  </p>
                )}
              </CardBody>
            </Card>

            {musician.skills.length > 0 && (
              <Card>
                <CardBody>
                  <h2 className="mb-3 font-semibold text-gray-900">
                    Habilidades
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {musician.skills.map((skill) => (
                      <Badge key={skill.id} color="blue">
                        {skill.name}
                        {skill.level && (
                          <span className="ml-1 text-xs opacity-60">
                            · {skill.level}
                          </span>
                        )}
                      </Badge>
                    ))}
                  </div>
                </CardBody>
              </Card>
            )}

            {musician.genres.length > 0 && (
              <Card>
                <CardBody>
                  <h2 className="mb-3 font-semibold text-gray-900">Gêneros</h2>
                  <div className="flex flex-wrap gap-2">
                    {musician.genres.map((genre) => (
                      <Badge key={genre.id} color="purple">
                        {genre.name}
                      </Badge>
                    ))}
                  </div>
                </CardBody>
              </Card>
            )}

            {(musician.media.length > 0 || musician.youtubeUrl) && (
              <Card>
                <CardBody>
                  <h2 className="mb-3 font-semibold text-gray-900">Portfólio</h2>
                  {musician.youtubeUrl && (
                    <div className="mb-4">
                      <YouTubeModal url={musician.youtubeUrl} label="Assistir vídeo no YouTube" />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {musician.media.map((media) => (
                      <div
                        key={media.id}
                        className="group relative aspect-square overflow-hidden rounded-lg bg-gray-100"
                      >
                        {media.type === "IMAGE" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={media.url}
                            alt="Portfolio"
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                        ) : media.type === "VIDEO" ? (
                          <video src={media.url} className="h-full w-full object-cover" controls />
                        ) : (
                          <audio src={media.url} controls className="w-full" />
                        )}
                      </div>
                    ))}
                  </div>
                </CardBody>
              </Card>
            )}

            {(musician.instagramUrl || musician.whatsappUrl || musician.websiteUrl || musician.spotifyUrl) && (
              <Card>
                <CardBody>
                  <h2 className="mb-3 font-semibold text-gray-900">Links</h2>
                  <p className="mb-3 text-sm text-gray-500">Links externos, abrem em uma nova aba.</p>
                  <div className="flex flex-wrap gap-2">
                    {musician.instagramUrl && (
                      <a
                        href={musician.instagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center rounded-lg border border-subtle px-4 py-2 text-sm font-semibold text-primary transition hover:border-accent-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
                      >
                        Instagram
                      </a>
                    )}
                    {musician.whatsappUrl && (
                      <a
                        href={musician.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center rounded-lg border border-subtle px-4 py-2 text-sm font-semibold text-primary transition hover:border-accent-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
                      >
                        WhatsApp
                      </a>
                    )}
                    {musician.websiteUrl && (
                      <a
                        href={musician.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center rounded-lg border border-subtle px-4 py-2 text-sm font-semibold text-primary transition hover:border-accent-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
                      >
                        Site
                      </a>
                    )}
                    {musician.spotifyUrl && (
                      <a
                        href={musician.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center rounded-lg border border-subtle px-4 py-2 text-sm font-semibold text-primary transition hover:border-accent-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
                      >
                        Spotify
                      </a>
                    )}
                  </div>
                </CardBody>
              </Card>
            )}

            <Card>
              <CardBody>
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="font-semibold text-gray-900">Avaliações</h2>
                  {rating ? (
                    <div className="flex items-center gap-1">
                      <RatingStars value={Number(musician.avgRating)} size="md" />
                      <span className="font-semibold">{rating}</span>
                      <span className="text-sm text-gray-400">
                        ({musician.totalReviews})
                      </span>
                    </div>
                  ) : (
                    <span className="text-sm text-gray-500">Sem avaliações ainda</span>
                  )}
                </div>
                {reviews.length === 0 ? (
                  <p className="text-sm text-gray-400">Sem avaliações ainda.</p>
                ) : (
                  <div className="space-y-4">
                    {reviews.map((review) => (
                      <div
                        key={review.id}
                        className="border-b border-gray-50 pb-4 last:border-0"
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-sm font-medium text-gray-900">
                            {review.client?.name ?? "Anônimo"}
                          </span>
                          <span className="text-xs text-gray-400">
                            {new Date(review.createdAt).toLocaleDateString("pt-BR")}
                          </span>
                        </div>
                        <RatingStars value={review.rating} size="sm" className="mb-1" />
                        {review.comment && (
                          <p className="text-sm text-gray-600">{review.comment}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardBody className="space-y-4">
                <h2 className="font-semibold text-gray-900">Valor</h2>
                {musician.priceMin !== null ? (
                  <div>
                    <p className="text-sm text-gray-500">A partir de</p>
                    <p className="text-2xl font-bold text-brand-600">
                      R$ {musician.priceMin.toFixed(0)}
                    </p>
                    {musician.priceMax !== null && (
                      <p className="text-sm text-gray-500">
                        até R$ {musician.priceMax.toFixed(0)}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-gray-400">
                    Valor a combinar conforme o evento
                  </p>
                )}

                <Link href={`/musicians/${musician.id}/book`}>
                  <Button type="button" size="lg" className="w-full">Contratar</Button>
                </Link>
                <div className="space-y-2 border-t border-gray-50 pt-4 text-xs text-gray-500">
                  <p className="flex items-center gap-2">🔒 Pagamento seguro via escrow</p>
                  <p className="flex items-center gap-2">✅ Cancelamento gratuito até 48h antes</p>
                  <p className="flex items-center gap-2">💬 Chat direto com o músico</p>
                </div>
              </CardBody>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}