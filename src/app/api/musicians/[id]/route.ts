import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { normalizeSocialUrl } from "@/lib/social-links";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const musician = await prisma.musician.findUnique({
    where: { id: params.id },
    include: {
      user: {
        select: {
          name: true,
          reviewsReceived: {
            where: { type: "CLIENT_TO_MUSICIAN" },
            select: {
              id: true,
              bookingId: true,
              rating: true,
              comment: true,
              createdAt: true,
              reviewer: { select: { name: true } },
            },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      skills: { include: { skill: true } },
      genres: { include: { genre: true } },
      media: true,
      availability: true,
    },
  });

  if (!musician) {
    return NextResponse.json({ error: "Músico não encontrado" }, { status: 404 });
  }

  const reviewStats = await prisma.review.aggregate({
    where: { revieweeId: musician.userId, type: "CLIENT_TO_MUSICIAN" },
    _avg: { rating: true },
    _count: { _all: true },
  });

  // Privacidade (ADR-006): nunca expõe latitude/longitude exatas nem a conta Stripe
  const { latitude, longitude, stripeAccountId: _stripeAccountId, user, ...publicProfile } = musician;

  return NextResponse.json({
    musician: {
      ...publicProfile,
      // Preço sempre como número (ou null): o frontend compara com null e
      // formata com toFixed — Decimal/string do Prisma quebraria a exibição.
      priceMin: publicProfile.priceMin != null ? Number(publicProfile.priceMin) : null,
      priceMax: publicProfile.priceMax != null ? Number(publicProfile.priceMax) : null,
      // Achata as junções no mesmo formato das outras rotas (/me, /api/musicians,
      // /api/search): o frontend espera { name } e não { skill: { name } }.
      skills: musician.skills.map((s) => ({ ...s.skill, level: s.level })),
      genres: musician.genres.map((g) => g.genre),
      avgRating: reviewStats._avg.rating,
      totalReviews: reviewStats._count._all,
      user: { name: user.name },
      reviews: user.reviewsReceived,
    },
  });
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  try {
    const musician = await prisma.musician.findUnique({ where: { id: params.id } });
    if (!musician) {
      return NextResponse.json({ error: "Músico não encontrado" }, { status: 404 });
    }

    const isOwner = musician.userId === session.user.id;
    const isAdmin = session.user.role === "ADMIN";
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Sem permissão para editar este perfil" }, { status: 403 });
    }

    const body = await req.json();
    const {
      stageName,
      bio,
      photoUrl,
      priceMin,
      priceMax,
      serviceRadiusKm,
      latitude,
      longitude,
      stripeAccountId,
      youtubeUrl,
      instagramUrl,
      whatsappUrl,
      websiteUrl,
      spotifyUrl,
    } = body;

    const normalizeField = (field: string, platform: "youtube" | "instagram" | "whatsapp" | "website" | "spotify") =>
      Object.prototype.hasOwnProperty.call(body, field)
        ? normalizeSocialUrl(body[field], platform)
        : null;
    const normalizedYoutubeUrl = normalizeField("youtubeUrl", "youtube");
    const normalizedInstagramUrl = normalizeField("instagramUrl", "instagram");
    const normalizedWhatsappUrl = normalizeField("whatsappUrl", "whatsapp");
    const normalizedWebsiteUrl = normalizeField("websiteUrl", "website");
    const normalizedSpotifyUrl = normalizeField("spotifyUrl", "spotify");
    if (
      (normalizedYoutubeUrl && !normalizedYoutubeUrl.valid) ||
      (normalizedInstagramUrl && !normalizedInstagramUrl.valid) ||
      (normalizedWhatsappUrl && !normalizedWhatsappUrl.valid) ||
      (normalizedWebsiteUrl && !normalizedWebsiteUrl.valid) ||
      (normalizedSpotifyUrl && !normalizedSpotifyUrl.valid)
    ) {
      return NextResponse.json(
        { error: "Informe URLs válidas de YouTube, Instagram, WhatsApp, site ou Spotify" },
        { status: 400 }
      );
    }

    if (priceMin != null && priceMax != null && priceMin > priceMax) {
      return NextResponse.json({ error: "priceMin não pode ser maior que priceMax" }, { status: 400 });
    }
    if (priceMin != null && priceMin < 0) {
      return NextResponse.json({ error: "Preço mínimo inválido" }, { status: 400 });
    }
    if (serviceRadiusKm != null && (serviceRadiusKm < 1 || serviceRadiusKm > 500)) {
      return NextResponse.json(
        { error: "Raio de atendimento deve estar entre 1 e 500 km" },
        { status: 400 }
      );
    }

    if (stripeAccountId != null && (typeof stripeAccountId !== "string" || !stripeAccountId.startsWith("acct_"))) {
      return NextResponse.json(
        { error: "stripeAccountId deve ser uma conta Stripe Connect (acct_...)" },
        { status: 400 }
      );
    }

    const updated = await prisma.musician.update({
      where: { id: params.id },
      data: {
        stageName,
        bio,
        photoUrl,
        priceMin,
        priceMax,
        serviceRadiusKm,
        latitude,
        longitude,
        ...(normalizedYoutubeUrl ? { youtubeUrl: normalizedYoutubeUrl.url } : {}),
        ...(normalizedInstagramUrl ? { instagramUrl: normalizedInstagramUrl.url } : {}),
        ...(normalizedWhatsappUrl ? { whatsappUrl: normalizedWhatsappUrl.url } : {}),
        ...(normalizedWebsiteUrl ? { websiteUrl: normalizedWebsiteUrl.url } : {}),
        ...(normalizedSpotifyUrl ? { spotifyUrl: normalizedSpotifyUrl.url } : {}),
        ...(typeof stripeAccountId === "string" ? { stripeAccountId } : {}),
      },
    });

    const { latitude: _lat, longitude: _lng, ...safeMusician } = updated;
    return NextResponse.json({ musician: safeMusician });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}