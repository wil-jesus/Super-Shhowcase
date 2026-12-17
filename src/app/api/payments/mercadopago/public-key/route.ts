import { NextResponse } from "next/server";
import { getMercadoPagoPublicKey, isMercadoPagoConfigured } from "@/lib/mercadopago";

// GET /api/payments/mercadopago/public-key — devolve a chave pública do
// Mercado Pago para o front gerar o token do cartão (MercadoPago.js).
// A chave pública é pública por definição; o Access Token nunca sai do servidor.
export async function GET() {
  if (!isMercadoPagoConfigured()) {
    return NextResponse.json(
      { error: "Pagamento com cartão ainda não configurado" },
      { status: 503 }
    );
  }
  const publicKey = getMercadoPagoPublicKey();
  if (!publicKey) {
    return NextResponse.json(
      { error: "Chave pública do Mercado Pago não configurada" },
      { status: 503 }
    );
  }
  return NextResponse.json({ publicKey });
}
