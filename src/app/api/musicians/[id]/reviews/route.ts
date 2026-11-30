import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { computeMusicianReputation } from "@/lib/reputation";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const musician = await prisma.musician.findUnique({
    where: { id: params.id },
    select: { userId: true },
  });

  if (!musician) {
    return NextResponse.json({ error: "Músico não encontrado" }, { status: 404 });
  }

  const where = { revieweeId: musician.userId, type: "CLIENT_TO_MUSICIAN" as const };
  const [reviews, reviewStats, reputation] = await Promise.all([
    prisma.review.findMany({
      where,
      select: {
        id: true,
        bookingId: true,
        rating: true,
        comment: true,
        createdAt: true,
        reviewer: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.review.aggregate({
      where,
      _avg: { rating: true },
      _count: { _all: true },
    }),
    computeMusicianReputation(params.id),
  ]);

  return NextResponse.json({
    reviews,
    avgRating: reviewStats._avg.rating,
    totalReviews: reviewStats._count._all,
    reputation: {
      ...reputation,
      avgRating: reviewStats._avg.rating ?? 0,
      reviewCount: reviewStats._count._all,
    },
  });
}