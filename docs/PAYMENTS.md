# Pagamentos (Fase 1: pagamento direto + take rate)

Nesta fase não há gateway no fluxo principal: o cliente paga o músico diretamente (Pix) e a plataforma
registra uma taxa (take rate) devida pelo músico.

## Fluxo de status da contratação

```
REQUESTED/PENDING_MUSICIAN -> ACCEPTED -> PENDING_PAYMENT -> PAYMENT_CLAIMED -> PAID -> (IN_PROGRESS) -> COMPLETED
```

| Transição                             | Quem             | Observação                                                                                                                                                 |
| ------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ACCEPTED/CONFIRMED -> PENDING_PAYMENT | cliente          | exige `value > 0`                                                                                                                                          |
| PENDING_PAYMENT -> PAYMENT_CLAIMED    | cliente          | "Já paguei"; grava `paymentClaimedAt`                                                                                                                      |
| PAYMENT_CLAIMED -> PAID               | músico           | confirma recebimento; exige `value > 0`; calcula a taxa                                                                                                    |
| PAYMENT_CLAIMED -> PENDING_PAYMENT    | músico           | "Não recebi"                                                                                                                                               |
| PAID/IN_PROGRESS -> COMPLETED         | cliente e músico | disponível após o fim do evento; as duas partes precisam confirmar (`clientConfirmedAt`, `musicianConfirmedAt`); só então `completedAt` e status COMPLETED |
| PAID -> CANCELLED                     | cliente          | cancela contratação paga; se foi paga com cartão, o pagamento é estornado no Mercado Pago (`cardRefund` na resposta) e a taxa vira `REFUNDED` |
| qualquer ativo -> DISPUTED            | cliente/músico   | resolvida (CANCELLED/COMPLETED) somente pelo admin                                                                                                         |

O admin pode executar qualquer transição existente, mas não pular etapas. As regras vivem em
`src/lib/booking-flow.ts`; a rota é `PATCH /api/bookings/[id]`. A atualização usa o status atual como
condição (`updateMany`), então requisições concorrentes não duplicam a transição nem a `FeeCharge`.

`CONFIRMED` é legado: só leva a pagamento ou cancelamento.

## Take rate

- Alíquota: constante única `PLATFORM_FEE_RATE_PERCENT = 6` (%) em `src/lib/booking-flow.ts` (decisão confirmada).
  Nenhum outro arquivo deve repetir o número; mover para variável de ambiente fica para depois (não prioritário).
- Aplicada sobre `Booking.value` ao entrar em PAID.
- Cálculo em centavos inteiros (sem ponto flutuante). Exemplo: R$ 1.000 -> `platformFee` 60, `netAmount` 940.
- Gravados no booking: `feeRate`, `platformFee`, `netAmount`. A taxa fica congelada mesmo se a alíquota mudar depois.
- Na mesma transação é criada uma `FeeCharge` (`PENDING`, única por booking).
- `Booking.value` é `Decimal(12,2)`; nas respostas JSON, campos Decimal chegam como string.

## Telas e APIs

| Tela                | Rota                                  | API                                                                   |
| ------------------- | ------------------------------------- | --------------------------------------------------------------------- |
| Pagar (cliente)     | `/dashboard/client/bookings/[id]/pay` | `PATCH /api/bookings/[id]`                                            |
| Financeiro (músico) | `/dashboard/musician/financeiro`      | `GET /api/fees`                                                       |
| Taxas (admin)       | `/admin/fees`                         | `GET /api/admin/fees`, `PATCH /api/admin/fees/[id]` (marca como paga) |

## Fase 2 (base implementada no PR #11; fluxo no PR #12)

Objetivo: cobrar o cliente pela plataforma antes do aceite e repassar ao músico após a conclusão.
O gateway escolhido é o Mercado Pago, com Pix dinâmico e cartão salvo por tokenização,
mediante mandato explícito aceito pelo cliente durante o cadastro.

- O cliente paga antes de o músico aceitar; o valor fica retido em escrow enquanto a contratação
  acontece.
- O split ocorre na fonte: 94% para o músico e 6% retidos pela plataforma no momento do pagamento.
  A taxa deixa de ser cobrada posteriormente; `FeeCharge` passa a ser apenas um registro histórico.
- A liberação ao músico ocorre após confirmação dupla da conclusão ou após 72 horas, mantendo a
  regra atual de confirmação/timeout.
- Pré-requisitos para implementação: CNPJ, KYC e subcontas dos músicos, além de webhooks assinados,
  idempotentes e monitorados.
- A integração exigirá rotas e persistência próprias, com tratamento explícito de reembolsos e
  disputas antes de entrar em produção.

### Base (PR #11) — o que já existe

- `src/lib/mercadopago.ts` — cliente do SDK (`mercadopago` v3), split do cartão
  (`calculateCardSplit`: a taxa do gateway é paga pela plataforma dentro dos 6% — o split
  94%/6% é aplicado sobre o líquido após o gateway; ex.: R$ 500 → gateway R$ 22,40,
  líquido R$ 477,60, plataforma R$ 28,66, músico R$ 448,94), validação da assinatura do
  webhook (validador oficial do SDK, HMAC-SHA256) e `confirmApprovedCardPayment`.
- `POST /api/bookings/[id]/pay-card` — cobrança com o token do cartão (gerado no front
  com a chave pública; o número do cartão nunca passa pelo servidor), idempotente por
  `idempotencyKey`. Aceita também `{ savedCardId }` para cobrar com um cartão já salvo
  (o token é gerado na hora a partir do cartão salvo). Aprovado → booking vira PAID e a `FeeCharge` nasce já `PAID`
  (registro histórico). Em análise → 202 e o webhook confirma depois. O Pix direto
  continua existindo e não foi alterado.
- `POST /api/payments/mercadopago/cards` — salva o cartão do cliente no Mercado Pago
  (Customers API: customer + card, a partir do token gerado no front); `GET` lista os
  cartões salvos (só bandeira e 4 últimos dígitos) e `DELETE .../cards/[id]` remove.
  O Showcase guarda só as referências e os 4 últimos dígitos — nunca o número nem o CVV.
- `POST /api/webhooks/mercadopago` — valida `x-signature` (401 sem assinatura válida),
  busca o pagamento no Mercado Pago e confirma o aprovado. Idempotente: notificações
  repetidas não duplicam transição nem `FeeCharge`.
- `GET /api/payments/mercadopago/public-key` — chave pública para o front gerar o token
  do cartão (uso no PR #12).
- `MercadoPagoPayment` (Prisma + migration `20261217123000_mercado_pago_base`) — registro
  de cada cobrança: `mpPaymentId`, status, taxa do gateway, `platformShare`,
  `musicianShare` e `idempotencyKey` única. `MercadoPagoSavedCard` (migration
  `20261217124500_mercado_pago_saved_cards`) — um registro por cartão salvo.
- Variáveis de ambiente (`.env.example`, valores só na Vercel, nunca em código):
  `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_PUBLIC_KEY`, `MERCADOPAGO_WEBHOOK_SECRET`.
  Sem elas, a rota de cartão responde 503 e o webhook, 401.
- O que falta do dono do projeto (conta Negócio, aplicação, chaves, webhook) e os
  cartões de teste estão em `docs/MERCADOPAGO.md`.

### Fluxo (PR #12) — o que já existe

- **Formulário de cartão** na tela de pagamento do cliente
  (`/dashboard/client/bookings/[id]/pay`): tokenização via MercadoPago.js
  (o número e o CVV nunca passam pelo servidor), prévia do split
  (`src/lib/card-split.ts`, mesma conta do servidor), cartão salvo como opção
  (listar, usar, salvar o novo e remover) e confirmação embutida na página.
  Parcelamento fixo em 1 parcela (à vista); o parcelamento via
  `mp.getInstallments` ficou para depois. O Pix direto continua na mesma tela.
- **Cobrança automática no aceite**: quando o músico aceita e o cliente tem
  cartão salvo padrão, o servidor tenta a cobrança sozinho (credencial
  guardada: `payer.id` + `point_of_interaction.type: "CREDENTIAL_ON_FILE"`).
  O aceite nunca falha por causa da cobrança — se falhar, a contratação fica
  em `PENDING_PAYMENT` para pagamento manual. Falta validar com cartão de
  teste se o Mercado Pago aprova sem CVV (ver `docs/MERCADOPAGO.md`).
- **Estorno no cancelamento**: `PAID -> CANCELLED` existe (cliente e admin);
  cancelar uma contratação paga com cartão estorna o pagamento
  (`PaymentRefund.total`) e marca `MercadoPagoPayment` e `FeeCharge` como
  `REFUNDED`. O estorno nunca falha o cancelamento.
- **Financeiro do músico**: `GET /api/fees` devolve `cardPayments` e
  `cardTotals` (repasse `musicianShare` dos cartões aprovados); a página
  mostra a seção "Repasse de pagamentos com cartão", sem mexer no Pix.
- A cobrança manual e a automática usam a mesma função
  (`createCardPaymentCharge` em `src/lib/mercadopago.ts`); a rota manual
  bloqueia nova cobrança enquanto houver pagamento com cartão em análise.

### Falta (depois do PR #12)

- **Pix via Mercado Pago**: ficou fora do PR #12; segue como segunda opção
  a desenhar (QR Code dinâmico + webhook).
- **OAuth do músico e `application_fee`**: ficam para o próximo PR — dependem
  da autorização do app da plataforma pelo músico.
- **Repasse ao músico**: hoje o valor fica na conta Mercado Pago da plataforma; o
  saque/repasse (94% ao músico após a conclusão) ainda será desenhado — depende de
  conta, KYC e dados bancários dos músicos.
- Reembolsos e disputas (chargeback) antes de entrar em produção.

## Legado removido

`/api/payments` (POST, `[id]`, `release`, `webhook`) e `src/lib/stripe.ts` / `stripe-server.ts` foram removidos.
Os pacotes `stripe`, `@stripe/stripe-js` e `@stripe/react-stripe-js` continuam no `package.json` até a Fase 2 ser definida.
Se um webhook Stripe ainda estiver cadastrado no painel do Stripe, desative-o (a rota agora responde 404).

## Migração

`20261107194500_manual_payment_flow_and_fees`: 3 status novos, 5 timestamps, `feeRate/platformFee/netAmount`,
`FeeCharge` + índices e `value` Float -> `DECIMAL(12,2) USING "value"::decimal(12,2)`.
A tabela `playing_with_neon` (exemplo do Neon, fora do schema Prisma) foi mantida; por isso `migrate diff`
ainda a lista como `DROP TABLE`.
