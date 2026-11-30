import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  readAt: string | null;
  createdAt: string;
  bookingId: string | null;
};

type NotificationsQueryResult = {
  unreadCount: number;
  notifications: NotificationRow[];
};

// Lista as notificações do usuário autenticado.
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const unreadOnly = searchParams.get("unread") === "true";
  const requestedLimit = Number(searchParams.get("limit") ?? 20);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 50)
    : 20;

  const [result] = await prisma.$queryRaw<NotificationsQueryResult[]>`
    WITH unread AS (
      SELECT COUNT(*)::int AS "unreadCount"
      FROM "Notification"
      WHERE "userId" = ${session.user.id} AND "read" = false
    ),
    recent AS (
      SELECT "id", "type", "title", "body", "read", "readAt", "createdAt", "bookingId"
      FROM "Notification"
      WHERE "userId" = ${session.user.id}
        AND (${unreadOnly} = false OR "read" = false)
      ORDER BY "createdAt" DESC, "id" DESC
      LIMIT ${limit}
    )
    SELECT
      unread."unreadCount",
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', recent."id",
            'type', recent."type",
            'title', recent."title",
            'body', recent."body",
            'read', recent."read",
            'readAt', recent."readAt",
            'createdAt', recent."createdAt",
            'bookingId', recent."bookingId"
          )
          ORDER BY recent."createdAt" DESC, recent."id" DESC
        ) FILTER (WHERE recent."id" IS NOT NULL),
        '[]'::jsonb
      ) AS "notifications"
    FROM unread
    LEFT JOIN recent ON true
    GROUP BY unread."unreadCount"
  `;

  return NextResponse.json(result ?? { notifications: [], unreadCount: 0 });
}

// Marca notificações do usuário autenticado como lidas.
export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 });
  }

  const ids = (body as { ids?: unknown })?.ids;

  if (ids === "all") {
    await prisma.notification.updateMany({
      where: { userId: session.user.id, read: false },
      data: { read: true, readAt: new Date() },
    });
  } else if (Array.isArray(ids) && ids.every((id) => typeof id === "string")) {
    await prisma.notification.updateMany({
      where: { id: { in: ids }, userId: session.user.id },
      data: { read: true, readAt: new Date() },
    });
  } else {
    return NextResponse.json({ error: "IDs inválidos" }, { status: 400 });
  }

  return NextResponse.json({ message: "Notificações atualizadas" });
}