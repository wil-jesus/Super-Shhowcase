import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RoleStatsRow = {
  role: string;
  total: number;
  demoMusicians: number;
  realMusicians: number;
};

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const rows = await prisma.$queryRaw<RoleStatsRow[]>`
    SELECT
      "role"::text AS "role",
      COUNT(*)::int AS "total",
      COUNT(*) FILTER (
        WHERE "role" = 'MUSICIAN' AND LOWER("email") LIKE '%@showcase.demo'
      )::int AS "demoMusicians",
      COUNT(*) FILTER (
        WHERE "role" = 'MUSICIAN' AND LOWER("email") NOT LIKE '%@showcase.demo'
      )::int AS "realMusicians"
    FROM "User"
    GROUP BY "role"
  `;

  const stats = {
    clients: 0,
    musicians: 0,
    admins: 0,
    demoMusicians: 0,
    realMusicians: 0,
  };

  for (const row of rows) {
    if (row.role === "CLIENT") stats.clients = row.total;
    else if (row.role === "MUSICIAN") {
      stats.musicians = row.total;
      stats.demoMusicians = row.demoMusicians;
      stats.realMusicians = row.realMusicians;
    } else if (row.role === "ADMIN") stats.admins = row.total;
  }

  return NextResponse.json(stats);
}
