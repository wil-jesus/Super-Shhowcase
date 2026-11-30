const mockMusicianFindMany = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockReviewGroupBy = jest.fn();
const mockReviewAggregate = jest.fn();
const mockReviewFindMany = jest.fn();
const mockSkillFindMany = jest.fn();
const mockRateLimit = jest.fn();
const mockComputeMusicianReputation = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: {
      findMany: (...args: unknown[]) => mockMusicianFindMany(...args),
      findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args),
    },
    review: {
      groupBy: (...args: unknown[]) => mockReviewGroupBy(...args),
      aggregate: (...args: unknown[]) => mockReviewAggregate(...args),
      findMany: (...args: unknown[]) => mockReviewFindMany(...args),
    },
    skill: { findMany: (...args: unknown[]) => mockSkillFindMany(...args) },
  },
}));
jest.mock("@/lib/rate-limit", () => ({
  rateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));
jest.mock("@/lib/reputation", () => ({
  computeMusicianReputation: (...args: unknown[]) =>
    mockComputeMusicianReputation(...args),
}));
jest.mock("next-auth", () => ({ getServerSession: jest.fn() }));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));

import { GET as getMusicians } from "@/app/api/musicians/route";
import { GET as getMusician } from "@/app/api/musicians/[id]/route";
import { GET as getMusicianReviews } from "@/app/api/musicians/[id]/reviews/route";
import { GET as searchMusicians } from "@/app/api/search/route";

const reviewStats = {
  revieweeId: "user-1",
  _avg: { rating: 4.5 },
  _count: { _all: 2 },
};

describe("musician ratings and discovery filters", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRateLimit.mockResolvedValue({ allowed: true });
    mockReviewGroupBy.mockResolvedValue([reviewStats]);
    mockReviewAggregate.mockResolvedValue({
      _avg: { rating: 4.5 },
      _count: { _all: 2 },
    });
    mockReviewFindMany.mockResolvedValue([]);
    mockComputeMusicianReputation.mockResolvedValue({
      avgRating: 4.5,
      reviewCount: 2,
      trustScore: 10,
      flags: [],
    });
  });

  it("returns database-aggregated rating and count from the musician list", async () => {
    mockMusicianFindMany.mockResolvedValue([
      {
        id: "musician-1",
        userId: "user-1",
        stageName: "Artista",
        photoUrl: null,
        verified: true,
        latitude: null,
        longitude: null,
        serviceRadiusKm: 50,
        priceMin: null,
        priceMax: null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        skills: [],
        genres: [],
      },
    ]);

    const response = await getMusicians(
      new Request("http://localhost/api/musicians?limit=5&page=1")
    );
    const payload = await response.json();

    expect(payload.musicians[0]).toMatchObject({
      rating: 4.5,
      totalReviews: 2,
      verified: true,
    });
    expect(mockReviewGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ["revieweeId"],
        where: expect.objectContaining({ type: "CLIENT_TO_MUSICIAN" }),
      })
    );
    expect(payload).toMatchObject({ total: 1, page: 1, limit: 5 });
  });

  it("returns database-aggregated rating and count from musician detail and reviews", async () => {
    mockMusicianFindUnique.mockResolvedValue({
      id: "musician-1",
      userId: "user-1",
      latitude: null,
      longitude: null,
      stripeAccountId: null,
      user: { name: "Artista", reviewsReceived: [] },
      skills: [],
      genres: [],
      media: [],
      availability: [],
    });

    const detailResponse = await getMusician(
      new Request("http://localhost/api/musicians/musician-1"),
      { params: { id: "musician-1" } }
    );
    const detail = await detailResponse.json();
    expect(detail.musician).toMatchObject({ avgRating: 4.5, totalReviews: 2 });

    mockMusicianFindUnique.mockResolvedValue({ userId: "user-1" });
    const reviewsResponse = await getMusicianReviews(
      new Request("http://localhost/api/musicians/musician-1/reviews"),
      { params: { id: "musician-1" } }
    );
    const reviews = await reviewsResponse.json();
    expect(reviews).toMatchObject({ avgRating: 4.5, totalReviews: 2 });
  });

  it("applies instrument and genre filters in search", async () => {
    mockSkillFindMany.mockResolvedValue([
      { id: "skill-1", name: "Guitarra", synonyms: [], category: "INSTRUMENT" },
    ]);
    mockMusicianFindMany.mockResolvedValue([
      {
        id: "musician-1",
        userId: "user-1",
        stageName: "Artista",
        photoUrl: null,
        latitude: null,
        longitude: null,
        verified: true,
        priceMin: null,
        priceMax: null,
        serviceRadiusKm: 50,
        skills: [{ skill: { id: "skill-1", name: "Guitarra", category: "INSTRUMENT" } }],
        genres: [{ genre: { id: "genre-1", name: "Rock" } }],
        availability: [],
      },
    ]);

    const response = await searchMusicians(
      new Request(
        "http://localhost/api/search?q=Guitarra&instrument=Guitarra&genre=Rock&sort=rating&limit=1"
      )
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockMusicianFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          genres: {
            some: { genre: { name: { equals: "Rock", mode: "insensitive" } } },
          },
        }),
      })
    );
    expect(payload.results[0]).toMatchObject({
      avgRating: 4.5,
      totalReviews: 2,
      skills: [{ category: "INSTRUMENT" }],
    });
  });
});
