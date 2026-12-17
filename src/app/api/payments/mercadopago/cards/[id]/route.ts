import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isMercadoPagoConfigured, removeSavedCard } from "@/lib/mercadopago";

// DELETE /api/payments/mercadopago/cards/[id] — remove um cartão salvo do
// cliente logado (apaga no Mercado Pago e no banco).
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json(
      { error: "Pagamento com cartão ainda não configurado" },
      { status: 503 }
    );
  }

  const removed = await removeSavedCard({ userId: session.user.id, savedCardId: params.id });
  if (!removed) {
    return NextResponse.json({ error: "Cartão não encontrado" }, { status: 404 });
  }
  return NextResponse.json({ removed: true });
}
