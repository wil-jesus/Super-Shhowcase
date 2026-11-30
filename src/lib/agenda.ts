import { AgendaEventStatus, AgendaExpenseCategory, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { monthlyNoticeContent } from "../../content/diario";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const dateSchema = z.string().date();
const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const moneySchema = z
  .union([
    z.string().regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/),
    z.number().finite().min(0).max(9_999_999_999.99),
  ])
  .transform((value) => new Prisma.Decimal(String(value)));

const eventFields = z
  .object({
    title: z.string().trim().min(1).max(120),
    date: dateSchema,
    startTime: timeSchema,
    endTime: timeSchema.nullable().optional(),
    venueName: z.string().trim().max(160).nullable().optional(),
    city: z.string().trim().min(1).max(100),
    state: z
      .string()
      .regex(/^[a-z]{2}$/i)
      .transform((value) => value.toUpperCase()),
    status: z.nativeEnum(AgendaEventStatus),
    isPublic: z.boolean(),
    fee: moneySchema.nullable().optional(),
    feeReceivedAt: dateSchema.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const agendaEventCreateSchema = eventFields
  .extend({
    status: z.nativeEnum(AgendaEventStatus).default("PLANNED"),
    isPublic: z.boolean().default(false),
  })
  .superRefine((event, context) => {
    if (event.endTime && event.endTime <= event.startTime) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endTime"],
        message: "O horário de término deve ser posterior ao início",
      });
    }
  });

export const agendaEventUpdateSchema = eventFields
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Informe ao menos um campo")
  .superRefine((event, context) => {
    if (event.startTime && event.endTime && event.endTime <= event.startTime) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endTime"],
        message: "O horário de término deve ser posterior ao início",
      });
    }
  });

export const agendaExpenseSchema = z
  .object({
    category: z.nativeEnum(AgendaExpenseCategory),
    description: z.string().trim().min(1).max(250),
    amount: moneySchema,
    date: dateSchema,
  })
  .strict();

export const agendaExpenseDeleteSchema = z
  .object({ expenseId: z.string().trim().min(1).max(128) })
  .strict();

const dateFilterSchema = dateSchema.optional();
export const agendaEventsQuerySchema = z
  .object({
    from: dateFilterSchema,
    to: dateFilterSchema,
    city: z.string().trim().min(1).max(100).optional(),
    status: z.nativeEnum(AgendaEventStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ["to"],
    message: "A data final deve ser igual ou posterior à inicial",
  });

export const agendaBalanceQuerySchema = z
  .object({
    period: z.enum(["month", "quarter", "year"]).default("month"),
    year: z.coerce.number().int().min(2000).max(9999).optional(),
    month: z.coerce.number().int().min(1).max(12).optional(),
    quarter: z.coerce.number().int().min(1).max(4).optional(),
    city: z.string().trim().min(1).max(100).optional(),
  })
  .superRefine((query, context) => {
    if (query.period === "month" && query.quarter !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quarter"],
        message: "Período inválido",
      });
    }
    if (query.period !== "month" && query.month !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["month"],
        message: "Período inválido",
      });
    }
    if (query.period !== "quarter" && query.quarter !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quarter"],
        message: "Período inválido",
      });
    }
  });

export const agendaShareUpdateSchema = z
  .object({
    enabled: z.boolean(),
    regenerate: z.boolean().optional().default(false),
  })
  .strict();

export const agendaIdSchema = z.string().trim().min(1).max(128);
export const agendaSlugSchema = z.string().regex(/^[A-Za-z0-9_-]{32,64}$/);

export type AgendaEventInput = z.infer<typeof agendaEventCreateSchema>;
export type AgendaEventUpdateInput = z.infer<typeof agendaEventUpdateSchema>;

export async function requireAgendaMusician() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return { response: NextResponse.json({ error: "Não autenticado" }, { status: 401 }) };
  }
  if (session.user.role !== "MUSICIAN") {
    return {
      response: NextResponse.json(
        { error: "Apenas músicos podem acessar o Meu Palco" },
        { status: 403 }
      ),
    };
  }

  const musician = await prisma.musician.findUnique({
    where: { userId: session.user.id },
    select: { id: true, userId: true },
  });
  if (!musician) {
    return {
      response: NextResponse.json({ error: "Perfil de músico não encontrado" }, { status: 404 }),
    };
  }
  return { musicianId: musician.id, userId: musician.userId };
}

export async function parseAgendaJson<T extends z.ZodTypeAny>(request: Request, schema: T) {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return {
      response: NextResponse.json({ error: "Corpo inválido" }, { status: 400 }),
    } as const;
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        {
          error: "Dados inválidos",
          issues: parsed.error.issues.map(({ path, message }) => ({ path, message })),
        },
        { status: 400 }
      ),
    } as const;
  }

  return { data: parsed.data } as const;
}

export function parseAgendaQuery<T extends z.ZodTypeAny>(params: URLSearchParams, schema: T) {
  const input = Object.fromEntries(params.entries());
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        {
          error: "Filtros inválidos",
          issues: parsed.error.issues.map(({ path, message }) => ({ path, message })),
        },
        { status: 400 }
      ),
    } as const;
  }
  return { data: parsed.data } as const;
}

export function dateFromInput(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

export async function ensureMonthlyNotice(musicianId: string, userId: string, now = new Date()) {
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  try {
    await prisma.$transaction(async (transaction) => {
      await transaction.monthlyNotice.create({
        data: { musicianId, monthKey, contentId: monthlyNoticeContent.id },
      });
      await transaction.notification.create({
        data: {
          userId,
          type: "MONTHLY_NOTICE",
          title: monthlyNoticeContent.title,
          body: monthlyNoticeContent.body,
        },
      });
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002" &&
      "meta" in error &&
      typeof error.meta === "object" &&
      error.meta !== null &&
      "target" in error.meta &&
      ((Array.isArray(error.meta.target) &&
        error.meta.target.includes("musicianId") &&
        error.meta.target.includes("monthKey")) ||
        (typeof error.meta.target === "string" &&
          error.meta.target.includes("MonthlyNotice_musicianId_monthKey")))
    ) {
      return;
    }
    throw error;
  }
}

export function asDateRange(from?: string, to?: string) {
  return {
    ...(from ? { gte: dateFromInput(from) } : {}),
    ...(to ? { lt: new Date(dateFromInput(to).getTime() + 24 * 60 * 60 * 1000) } : {}),
  };
}

export function toEventCreateData(
  input: AgendaEventInput,
  musicianId: string
): Prisma.AgendaEventCreateInput {
  return {
    musician: { connect: { id: musicianId } },
    title: input.title,
    date: dateFromInput(input.date),
    startTime: input.startTime,
    endTime: input.endTime || null,
    venueName: input.venueName?.trim() || null,
    city: input.city,
    state: input.state,
    status: input.status,
    isPublic: input.isPublic,
    fee: input.fee ?? null,
    feeReceivedAt: input.feeReceivedAt ? dateFromInput(input.feeReceivedAt) : null,
    notes: input.notes?.trim() || null,
  };
}

export function toEventUpdateData(input: AgendaEventUpdateInput): Prisma.AgendaEventUpdateInput {
  return {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.date !== undefined ? { date: dateFromInput(input.date) } : {}),
    ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
    ...(input.endTime !== undefined ? { endTime: input.endTime || null } : {}),
    ...(input.venueName !== undefined ? { venueName: input.venueName?.trim() || null } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.state !== undefined ? { state: input.state } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
    ...(input.fee !== undefined ? { fee: input.fee } : {}),
    ...(input.feeReceivedAt !== undefined
      ? { feeReceivedAt: input.feeReceivedAt ? dateFromInput(input.feeReceivedAt) : null }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
  };
}
