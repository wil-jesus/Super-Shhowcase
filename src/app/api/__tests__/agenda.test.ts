const mockGetServerSession = jest.fn();
const mockMusicianFindUnique = jest.fn();
const mockAgendaEventCreate = jest.fn();
const mockAgendaEventFindFirst = jest.fn();
const mockAgendaEventFindMany = jest.fn();
const mockAgendaEventCount = jest.fn();
const mockAgendaEventAggregate = jest.fn();
const mockBookingAggregate = jest.fn();
const mockAgendaEventGroupBy = jest.fn();
const mockAgendaExpenseAggregate = jest.fn();
const mockAgendaExpenseGroupBy = jest.fn();
const mockAgendaShareFindUnique = jest.fn();
const mockMonthlyNoticeCreate = jest.fn();
const mockNotificationCreate = jest.fn();
const mockUploadFiles = jest.fn();
const monthlyNoticeKeys = new Set<string>();
const mockTransaction = {
  monthlyNotice: { create: (...args: unknown[]) => mockMonthlyNoticeCreate(...args) },
  notification: { create: (...args: unknown[]) => mockNotificationCreate(...args) },
};

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    musician: { findUnique: (...args: unknown[]) => mockMusicianFindUnique(...args) },
    agendaEvent: {
      findFirst: (...args: unknown[]) => mockAgendaEventFindFirst(...args),
      findMany: (...args: unknown[]) => mockAgendaEventFindMany(...args),
      create: (...args: unknown[]) => mockAgendaEventCreate(...args),
      count: (...args: unknown[]) => mockAgendaEventCount(...args),
      aggregate: (...args: unknown[]) => mockAgendaEventAggregate(...args),
      groupBy: (...args: unknown[]) => mockAgendaEventGroupBy(...args),
    },
    agendaExpense: {
      aggregate: (...args: unknown[]) => mockAgendaExpenseAggregate(...args),
      groupBy: (...args: unknown[]) => mockAgendaExpenseGroupBy(...args),
    },
    agendaShare: { findUnique: (...args: unknown[]) => mockAgendaShareFindUnique(...args) },
    booking: { aggregate: (...args: unknown[]) => mockBookingAggregate(...args) },
    monthlyNotice: { create: (...args: unknown[]) => mockMonthlyNoticeCreate(...args) },
    notification: { create: (...args: unknown[]) => mockNotificationCreate(...args) },
    $transaction: (callback: (transaction: typeof mockTransaction) => unknown) =>
      callback(mockTransaction),
  },
}));
jest.mock("uploadthing/server", () => ({
  UTApi: jest
    .fn()
    .mockImplementation(() => ({ uploadFiles: mockUploadFiles, deleteFiles: jest.fn() })),
}));

import { Prisma } from "@prisma/client";
import { GET as getEvent } from "@/app/api/agenda/events/[id]/route";
import { GET as getEvents, POST as createEvent } from "@/app/api/agenda/events/route";
import { GET as getBalance } from "@/app/api/agenda/balance/route";
import { GET as getPublicAgenda } from "@/app/api/agenda/public/[slug]/route";
import { POST as uploadCard } from "@/app/api/agenda/card/route";

describe("Meu Palco API", () => {
  const originalUploadThingToken = process.env.UPLOADTHING_TOKEN;

  beforeEach(() => {
    jest.clearAllMocks();
    monthlyNoticeKeys.clear();
    process.env.UPLOADTHING_TOKEN = "test-token";
    mockGetServerSession.mockResolvedValue({
      user: { id: "musician-user", role: "MUSICIAN" },
    });
    mockMusicianFindUnique.mockResolvedValue({ id: "musician-1", userId: "musician-user" });
    mockAgendaEventFindFirst.mockResolvedValue(null);
    mockAgendaEventFindMany.mockResolvedValue([]);
    mockAgendaEventCreate.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => data
    );
    mockAgendaEventCount.mockResolvedValue(0);
    mockAgendaEventAggregate.mockResolvedValue({ _sum: { fee: new Prisma.Decimal("250.00") } });
    // Sem contratações pagas no mock: o balanço do PR #7 soma 0 de bookings.
    mockBookingAggregate.mockResolvedValue({
      _sum: { netAmount: new Prisma.Decimal("0") },
      _count: { _all: 0 },
    });
    mockAgendaEventGroupBy.mockResolvedValue([{ city: "Recife", _count: { city: 2 } }]);
    mockAgendaExpenseAggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal("75.00") } });
    mockAgendaExpenseGroupBy.mockResolvedValue([
      { category: "TRANSPORT", _sum: { amount: new Prisma.Decimal("75.00") } },
    ]);
    mockAgendaShareFindUnique.mockResolvedValue(null);
    mockMonthlyNoticeCreate.mockImplementation(
      async ({ data }: { data: { musicianId: string; monthKey: string } }) => {
        const key = `${data.musicianId}:${data.monthKey}`;
        if (monthlyNoticeKeys.has(key)) {
          throw Object.assign(new Error("Unique constraint"), {
            code: "P2002",
            meta: { target: ["musicianId", "monthKey"] },
          });
        }
        monthlyNoticeKeys.add(key);
        return {};
      }
    );
    mockNotificationCreate.mockResolvedValue({});
  });

  it("creates events for the session musician and applies private planned defaults", async () => {
    const response = await createEvent(
      new Request("http://localhost/api/agenda/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Show",
          date: "2026-11-20",
          startTime: "20:00",
          endTime: null,
          venueName: null,
          city: "Recife",
          state: "pe",
          status: "PLANNED",
          isPublic: false,
          fee: null,
          feeReceivedAt: null,
          notes: null,
        }),
      })
    );
    if (!response) throw new Error("Route returned no response");
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.event).toMatchObject({
      title: "Show",
      city: "Recife",
      state: "PE",
      status: "PLANNED",
      isPublic: false,
    });
    expect(mockAgendaEventCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        musician: { connect: { id: "musician-1" } },
        status: "PLANNED",
        isPublic: false,
        state: "PE",
        date: new Date("2026-11-20T00:00:00.000Z"),
      }),
    });
  });

  it("returns the field and reason for invalid event input without relaxing validation", async () => {
    const response = await createEvent(
      new Request("http://localhost/api/agenda/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Show",
          date: "2026-11-20",
          startTime: "20:00",
          city: "Recife",
          state: "P",
        }),
      })
    );
    if (!response) throw new Error("Route returned no response");
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toMatchObject({
      error: "Dados inválidos",
      issues: [expect.objectContaining({ path: ["state"], message: expect.any(String) })],
    });
    expect(mockAgendaEventCreate).not.toHaveBeenCalled();
  });

  afterAll(() => {
    if (originalUploadThingToken === undefined) {
      delete process.env.UPLOADTHING_TOKEN;
    } else {
      process.env.UPLOADTHING_TOKEN = originalUploadThingToken;
    }
  });

  it.each(["CLIENT", "ADMIN"])("blocks %s from private Meu Palco routes", async (role) => {
    mockGetServerSession.mockResolvedValue({ user: { id: "other-user", role } });

    const response = await getEvents(new Request("http://localhost/api/agenda/events"));

    if (!response) throw new Error("Route returned no response");
    expect(response.status).toBe(403);
    expect(mockMusicianFindUnique).not.toHaveBeenCalled();
  });

  it("scopes event detail reads to the authenticated musician", async () => {
    const response = await getEvent(new Request("http://localhost/api/agenda/events/other-event"), {
      params: { id: "other-event" },
    });

    if (!response) throw new Error("Route returned no response");
    expect(response.status).toBe(404);
    expect(mockAgendaEventFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "other-event", musicianId: "musician-1" } })
    );
  });

  it("aggregates quarterly balances in the database and calculates the resulting profit", async () => {
    const response = await getBalance(
      new Request(
        "http://localhost/api/agenda/balance?period=quarter&year=2026&quarter=2&city=Recife"
      )
    );
    if (!response) throw new Error("Route returned no response");
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      period: { type: "quarter", year: 2026, quarter: 2, from: "2026-04-01", to: "2026-06-30" },
      revenue: "250.00",
      totalCosts: "75.00",
      profit: "175.00",
      showCount: 0,
      cityCount: 1,
    });
    expect(mockAgendaEventAggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          date: {
            gte: new Date("2026-04-01T00:00:00.000Z"),
            lt: new Date("2026-07-01T00:00:00.000Z"),
          },
        }),
        _sum: { fee: true },
      })
    );
    expect(mockAgendaExpenseGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({ by: ["category"], _sum: { amount: true } })
    );
  });

  it("returns public events without financial or booking fields", async () => {
    const slug = "a".repeat(43);
    mockAgendaShareFindUnique.mockResolvedValue({
      enabled: true,
      musician: {
        stageName: "Artista",
        musicianCard: { fileUrl: "https://cdn.example/card.pdf", fileType: "PDF", sizeBytes: 123 },
        agendaEvents: [
          {
            id: "event-1",
            title: "Show público",
            date: new Date("2026-11-20T00:00:00.000Z"),
            startTime: "20:00",
            endTime: null,
            venueName: "Casa de shows",
            city: "Recife",
            state: "PE",
            status: "PLANNED",
            fee: "500.00",
            expenses: [{ amount: "20.00" }],
            bookingId: "booking-private",
            notes: "nota privada",
          },
        ],
      },
    });

    const response = await getPublicAgenda(
      new Request(`http://localhost/api/agenda/public/${slug}`),
      {
        params: { slug },
      }
    );
    const payload = await response.json();
    const serialized = JSON.stringify(payload);

    expect(response.status).toBe(200);
    expect(payload.events).toHaveLength(1);
    expect(serialized).not.toContain("500.00");
    expect(serialized).not.toContain("20.00");
    expect(serialized).not.toContain("booking-private");
    expect(serialized).not.toContain("nota privada");
    expect(payload.card).toEqual({ fileUrl: "https://cdn.example/card.pdf", fileType: "PDF" });
  });

  it("creates at most one monthly in-app notice when two tabs open concurrently", async () => {
    const request = new Request("http://localhost/api/agenda/events");
    await Promise.all([getEvents(request), getEvents(request)]);

    expect(mockMonthlyNoticeCreate).toHaveBeenCalledTimes(2);
    expect(mockNotificationCreate).toHaveBeenCalledTimes(1);
    expect(mockNotificationCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "musician-user",
        type: "MONTHLY_NOTICE",
      }),
    });
  });

  it("rejects card uploads whose file signature is not PNG, JPG, or PDF", async () => {
    const formData = new FormData();
    formData.append("file", new File(["not an image"], "fake.png", { type: "image/png" }));

    const response = await uploadCard(
      new Request("http://localhost/api/agenda/card", { method: "POST", body: formData })
    );

    if (!response) throw new Error("Route returned no response");
    expect(response.status).toBe(400);
    expect(mockUploadFiles).not.toHaveBeenCalled();
  });
});
