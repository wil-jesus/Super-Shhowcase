import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  isMercadoPagoConfigured,
  listSavedCards,
  saveMercadoPagoCard,
} from "@/lib/mercadopago";

// GET /api/payments/mercadopago/cards — cartões salvos do cliente logado.
// Só devolve dados de exibição (bandeira e 4 últimos dígitos); o número
// do cartão e o CVV nunca passam pelo Showcase.
export async function GET() {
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

  const cards = await listSavedCards(session.user.id);
  return NextResponse.json({ cards });
}

// POST /api/payments/mercadopago/cards — salva o cartão do cliente no
// Mercado Pago (Customers API: customer + card).
// Corpo: { cardToken } — token de uso único gerado no front com a chave
// pública (MercadoPago.js). O número do cartão nunca passa por aqui.
export async function POST(req: Request) {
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const cardToken = typeof input?.cardToken === "string" ? input.cardToken.trim() : "";
  if (!cardToken) {
    return NextResponse.json({ error: "Informe o token do cartão" }, { status: 400 });
  }

  const email = typeof session.user.email === "string" ? session.user.email : "";
  const name = typeof session.user.name === "string" ? session.user.name : "";
  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "O usuário precisa ter um e-mail válido para salvar o cartão" },
      { status: 400 }
    );
  }

  try {
    const card = await saveMercadoPagoCard({
      userId: session.user.id,
      email,
      name: name || "Cliente Showcase",
      cardToken,
    });
    return NextResponse.json({ card }, { status: 201 });
  } catch (error) {
    console.error("[mercadopago-cards] falha ao salvar cartão", error);
    return NextResponse.json(
      { error: "Não foi possível salvar o cartão. Tente novamente." },
      { status: 502 }
    );
  }
}
