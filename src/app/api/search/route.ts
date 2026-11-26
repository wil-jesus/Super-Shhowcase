import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalize, tokenize } from "@/lib/search";
import { geographicBoundingBox, haversineDistanceKm } from "@/lib/geo";
import { calculateMatchScore, DEFAULT_WEIGHTS } from "@/lib/matching";

function finiteNumber(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim() || "";
  const date = searchParams.get("date");
  const skillFilter = searchParams.get("skill")?.trim();
  const instrumentFilter = searchParams.get("instrument")?.trim();
  const genreFilter = searchParams.get("genre")?.trim();
  const latitude = finiteNumber(searchParams.get("lat"));
  const longitude = finiteNumber(searchParams.get("lng"));
  const radius = finiteNumber(searchParams.get("radius"));
  const sort = searchParams.get("sort");
  const maxPrice = finiteNumber(searchParams.get("maxPrice"));
  const minRating = finiteNumber(searchParams.get("minRating"));
  const requestedLimit = finiteNumber(searchParams.get("limit"));
  const requestedOffset = finiteNumber(searchParams.get("offset"));
  const numericFilters = [
    searchParams.get("lat"),
    searchParams.get("lng"),
    searchParams.get("radius"),
    searchParams.get("maxPrice"),
    searchParams.get("minRating"),
    searchParams.get("limit"),
    searchParams.get("offset"),
  ];
  const limit = Math.min(Math.max(Math.floor(requestedLimit ?? 20), 1), 50);
  const offset = Math.max(Math.floor(requestedOffset ?? 0), 0);

  if (!query) {
    return NextResponse.json({ error: "Parâmetro 'q' obrigatório" }, { status: 400 });
  }

  if (
    numericFilters.some((value) => value !== null && value.trim() !== "" && finiteNumber(value) === null) ||
    (latitude !== null && (latitude < -90 || latitude > 90)) ||
    (longitude !== null && (longitude < -180 || longitude > 180)) ||
    (radius !== null && (radius <= 0 || radius > 20_038)) ||
    ((latitude === null) !== (longitude === null)) ||
    (radius !== null && latitude === null) ||
    (sort !== null &&
      !["distance", "relevance", "rating", "price_asc", "price_desc"].includes(sort)) ||
    (sort === "distance" && latitude === null) ||
    (maxPrice !== null && maxPrice < 0) ||
    (minRating !== null && (minRating < 0 || minRating > 5))
  ) {
    return NextResponse.json({ error: "Filtros inválidos" }, { status: 400 });
  }

  const tokens = tokenize(query);
  const allSkills = await prisma.skill.findMany({
    where: { active: true },
    select: { id: true, name: true, synonyms: true, category: true },
  });
  const matchedSkillIds = new Set<string>();
  const matchedSkills: { name: string; exact: boolean }[] = [];

  for (const skill of allSkills) {
    const skillName = normalize(skill.name);
    const synonyms = skill.synonyms.map(normalize);
    let matched = false;
    let exact = false;

    for (const token of tokens) {
      const tokenExact = skillName === token || synonyms.some((synonym) => synonym === token);
      const tokenFuzzy = skillName.includes(token) || synonyms.some((synonym) => synonym.includes(token));
      matched ||= tokenExact || tokenFuzzy;
      exact ||= tokenExact;
    }

    if (matched) {
      matchedSkillIds.add(skill.id);
      matchedSkills.push({ name: skill.name, exact });
    }
  }

  if (skillFilter || instrumentFilter) {
    const filter = normalize(instrumentFilter ?? skillFilter ?? "");
    const selectedSkillIds = new Set(
      allSkills
        .filter((skill) =>
          normalize(skill.name) === filter ||
          skill.synonyms.some((synonym) => normalize(synonym) === filter),
        )
        .filter((skill) => !instrumentFilter || skill.category === "INSTRUMENT")
        .map(({ id }) => id),
    );
    for (const skillId of matchedSkillIds) {
      if (!selectedSkillIds.has(skillId)) matchedSkillIds.delete(skillId);
    }
  }

  if (matchedSkillIds.size === 0) {
    return NextResponse.json({ query, matchedSkills: [], total: 0, limit, offset, results: [] });
  }

  const musicians = await prisma.musician.findMany({
    where: {
      user: { is: { role: "MUSICIAN", status: "ACTIVE" } },
      skills: { some: { skillId: { in: [...matchedSkillIds] } } },
      ...(genreFilter
        ? { genres: { some: { genre: { name: { equals: genreFilter, mode: "insensitive" as const } } } } }
        : {}),
      ...(maxPrice !== null ? { priceMin: { lte: maxPrice } } : {}),
      ...(latitude !== null && radius !== null
        ? (() => {
            const box = geographicBoundingBox(latitude, longitude!, radius);
            return {
              OR: [
                { latitude: null },
                { longitude: null },
                {
                  latitude: { gte: box.minLatitude, lte: box.maxLatitude },
                  ...(box.longitudeRanges
                    ? {
                        OR: box.longitudeRanges.map((range) => ({
                          longitude: { gte: range.min, lte: range.max },
                        })),
                      }
                    : {}),
                },
              ],
            };
          })()
        : {}),
    },
    select: {
      id: true,
      userId: true,
      stageName: true,
      photoUrl: true,
      latitude: true,
      longitude: true,
      verified: true,
      priceMin: true,
      priceMax: true,
      serviceRadiusKm: true,
      skills: { select: { skill: { select: { id: true, name: true, category: true } } } },
      genres: { select: { genre: { select: { id: true, name: true } } } },
      availability: { select: { blocked: true, startAt: true, endAt: true } },
    },
  });

  const reviewGroups = musicians.length
    ? await prisma.review.groupBy({
        by: ["revieweeId"],
        where: {
          revieweeId: { in: musicians.map(({ userId }) => userId) },
          type: "CLIENT_TO_MUSICIAN",
        },
        _avg: { rating: true },
        _count: { _all: true },
      })
    : [];
  const reviewStats = new Map(reviewGroups.map((entry) => [entry.revieweeId, entry]));

  const eventDate = date ? new Date(date) : null;
  if (eventDate && Number.isNaN(eventDate.getTime())) {
    return NextResponse.json({ error: "Data inválida" }, { status: 400 });
  }

  const results = musicians
    .filter((musician) => {
      if (!eventDate) return true;
      const eventEnd = new Date(eventDate.getTime() + 3 * 60 * 60 * 1000);
      return !musician.availability.some(
        (availability) => availability.blocked && availability.startAt < eventEnd && availability.endAt > eventDate
      );
    })
    .map((musician) => {
      const stats = reviewStats.get(musician.userId);
      const avgRating = stats?._avg.rating ?? null;
      const totalReviews = stats?._count._all ?? 0;
      let distanceKm: number | null = null;
      let rawDistanceKm: number | null = null;
      let distanceScore = 0.5;

      if (latitude !== null && longitude !== null && musician.latitude !== null && musician.longitude !== null) {
        rawDistanceKm = haversineDistanceKm(latitude, longitude, musician.latitude, musician.longitude);
        distanceKm = rawDistanceKm;
        const effectiveRadius = radius ?? musician.serviceRadiusKm;
        distanceScore = Math.max(0, 1 - rawDistanceKm / effectiveRadius);
      }

      const priceScore = maxPrice !== null && musician.priceMax !== null
        ? musician.priceMax <= maxPrice ? 1 : 0
        : 0.5;
      const result = {
        id: musician.id,
        _distanceKm: rawDistanceKm,
        stageName: musician.stageName,
        photoUrl: musician.photoUrl,
        avgRating: avgRating === null ? null : Number(avgRating.toFixed(1)),
        reviewCount: totalReviews,
        totalReviews,
        verified: musician.verified,
        priceMin: musician.priceMin,
        priceMax: musician.priceMax,
        serviceRadiusKm: musician.serviceRadiusKm,
        distanceKm: distanceKm === null ? null : Number(distanceKm.toFixed(1)),
        matchScore: calculateMatchScore(
          {
            skillScore: 1,
            distanceScore,
            ratingScore: (avgRating ?? 0) / 5,
            reviewCountScore: Math.min(1, totalReviews / 50),
            availabilityScore: eventDate ? 1 : 0.5,
            priceScore,
            verificationScore: musician.verified ? 1 : 0,
          },
          DEFAULT_WEIGHTS
        ),
        skills: musician.skills.map(({ skill }) => skill),
        genres: musician.genres.map(({ genre }) => genre),
      };

      return result;
    })
    .filter((musician) =>
      (minRating === null || (musician.avgRating !== null && musician.avgRating >= minRating)) &&
      (radius === null ||
        musician._distanceKm === null ||
        musician._distanceKm <= Math.min(radius, musician.serviceRadiusKm))
    );

  const orderByDistance = latitude !== null || sort === "distance";
  results.sort((first, second) => {
    if (sort === "rating") {
      return (second.avgRating ?? -1) - (first.avgRating ?? -1) ||
        second.reviewCount - first.reviewCount ||
        second.matchScore - first.matchScore;
    }
    if (sort === "price_asc") {
      return (first.priceMin ?? Infinity) - (second.priceMin ?? Infinity) ||
        second.matchScore - first.matchScore;
    }
    if (sort === "price_desc") {
      return (second.priceMin ?? -1) - (first.priceMin ?? -1) ||
        second.matchScore - first.matchScore;
    }
    return (orderByDistance ? 0 : second.matchScore - first.matchScore) ||
      (first._distanceKm ?? Infinity) - (second._distanceKm ?? Infinity) ||
      (second.avgRating ?? -1) - (first.avgRating ?? -1) ||
      second.reviewCount - first.reviewCount;
  });

  return NextResponse.json({
    query,
    matchedSkills,
    total: results.length,
    limit,
    offset,
    results: results
      .slice(offset, offset + limit)
      .map(({ _distanceKm: _privateDistance, ...result }) => result),
  });
}