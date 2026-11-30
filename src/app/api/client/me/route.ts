import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function getClientId(userId: string) {
  const client = await prisma.client.findUnique({
    where: { userId },
    select: { id: true },
  });
  return client?.id ?? null;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (session.user.role !== "CLIENT") {
    return NextResponse.json({ error: "Apenas clientes podem consultar este perfil" }, { status: 403 });
  }

  const client = await prisma.client.findUnique({
    where: { userId: session.user.id },
    select: { latitude: true, longitude: true },
  });
  if (!client) return NextResponse.json({ error: "Perfil de cliente não encontrado" }, { status: 404 });

  return NextResponse.json(client);
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (session.user.role !== "CLIENT") {
    return NextResponse.json({ error: "Apenas clientes podem atualizar este perfil" }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }

  const { latitude, longitude } = body as Record<string, unknown>;
  if (
    (latitude !== null && (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
    (longitude !== null && (typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180)) ||
    ((latitude === null) !== (longitude === null))
  ) {
    return NextResponse.json({ error: "Coordenadas inválidas" }, { status: 400 });
  }

  const clientId = await getClientId(session.user.id);
  if (!clientId) return NextResponse.json({ error: "Perfil de cliente não encontrado" }, { status: 404 });

  const client = await prisma.client.update({
    where: { id: clientId },
    data: { latitude, longitude },
    select: { latitude: true, longitude: true },
  });
  return NextResponse.json(client);
}
