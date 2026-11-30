import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function requireMusician() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Não autenticado" }, { status: 401 }) };
  }
  if (session.user.role !== "MUSICIAN") {
    return {
      error: NextResponse.json({ error: "Acesso restrito a músicos" }, { status: 403 }),
    };
  }
  const musician = await prisma.musician.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (!musician) {
    return {
      error: NextResponse.json({ error: "Perfil de músico não encontrado" }, { status: 404 }),
    };
  }
  return { musicianId: musician.id };
}
