# Mercado Pago — o que falta do dono do projeto (Wilson)

O código da base (PR #11) já está pronto, mas **nada de cartão funciona em
produção até estes passos serem feitos**. Nenhum deles pode ser feito pelo
assistente: todos exigem a conta e a confirmação do dono do projeto.

## 1. Criar a conta Negócio do Mercado Pago

1. Entrar em https://www.mercadopago.com.br/ com a conta do Showcase.
2. Criar/confirmar a **conta Negócio** (é ela que recebe os pagamentos; a
   conta pessoal não serve para receber como empresa).
3. Completar a verificação pedida pelo Mercado Pago (dados da empresa e
   dados bancários para o saque — o dinheiro do cartão cai na conta
   Mercado Pago e depois é sacado para o banco).

## 2. Criar a aplicação

1. Entrar em https://www.mercadopago.com.br/developers/panel/app
   ("Suas integrações").
2. Criar uma aplicação (nome sugerido: `Showcase`) e anotar:
   - **Access Token** (chave privada — em produção começa com `APP_USR-`;
     as credenciais de teste são outras, selecionadas com o seletor
     Teste/Produção no painel, e também podem começar com `APP_USR-`).
   - **Public Key** (chave pública).
3. As credenciais de **teste** e de **produção** são diferentes: para os
   testes com cartão de teste, usam-se as de teste (seletor em "Teste").

## 3. Colocar as chaves na Vercel

No painel da Vercel, projeto `showcase`, aba **Settings > Environment
Variables** (Production):

| Variável                     | Valor                     |
| ---------------------------- | ------------------------- |
| `MERCADOPAGO_ACCESS_TOKEN`   | Access Token da aplicação |
| `MERCADOPAGO_PUBLIC_KEY`     | Public Key da aplicação   |
| `MERCADOPAGO_WEBHOOK_SECRET` | ver o passo 4             |

Depois de salvar, fazer **Redeploy** (aba Deployments > ⋯ > Redeploy).
Sem essas variáveis, a rota de cartão responde 503 e o webhook, 401.
Nunca colar as chaves em chat, e-mail ou commit — só no painel da Vercel.

## 4. Configurar o webhook

1. No painel da aplicação, menu **Webhooks > Configure notifications**.
2. URL de produção:
   `https://showcase-two-eosin.vercel.app/api/webhooks/mercadopago`
3. Marcar o tópico **Pagamentos** (`payment`).
4. Salvar: o painel gera a **Secret signature** (chave secreta do webhook).
   Copiar esse valor para a variável `MERCADOPAGO_WEBHOOK_SECRET` na
   Vercel (passo 3) e refazer o redeploy.
5. Testar com o botão de simulação do próprio painel do Mercado Pago.

## 5. Testar com cartão de teste (sem dinheiro de verdade)

Com as credenciais de **teste** na Vercel (ambiente Preview ou
variável de teste local), pagar uma contratação de teste com um cartão de
teste do Mercado Pago. Cartões de teste oficiais (Brasil):

| Bandeira                 | Número                | CVV    | Validade                          |
| ------------------------ | --------------------- | ------ | --------------------------------- |
| Visa (crédito)           | `4235 6477 2802 5682` | `123`  | `11/30` (ou qualquer data futura) |
| Mastercard (crédito)     | `5031 4332 1540 6351` | `123`  | `11/30` (ou qualquer data futura) |
| American Express (crédito) | `3753 651535 56885` | `1234` | `11/30` (ou qualquer data futura) |
| Elo (débito)             | `5067 7667 8388 8311` | `123`  | `11/30` (ou qualquer data futura) |

- **O resultado é decidido pelo nome do titular:** `APRO` = aprovado
  (usar CPF `12345678909`), `OTHE` = recusado (erro geral), `FUND` =
  saldo insuficiente, `CONT` = pendente (entre outros: `CALL`, `SECU`,
  `EXPI`, `FORM`). Ou seja: o mesmo número de cartão aprova com o
  titular `APRO` e rejeita com o titular `FUND`.
- E-mail do pagador: usar o e-mail de um **usuário de teste** criado no
  painel do Mercado Pago Developers (o pagador não pode ser o mesmo usuário
  dono da aplicação).
- O pagamento aprovado deve virar a contratação em `PAID`, criar a
  `FeeCharge` como `PAID` (registro histórico) e aparecer em
  `MercadoPagoPayment` com o split (ex.: R$ 500 → gateway R$ 22,40;
  plataforma R$ 28,66; músico R$ 448,94).
- **Pagamentos de teste não enviam notificações de webhook.** Para testar
  o webhook, usar a simulação no próprio painel da aplicação (passo 4);
  o webhook tem 22 segundos para responder 200, senão o Mercado Pago
  retenta a cada 15 minutos.

Lista completa de cartões e usuários de teste:
https://www.mercadopago.com.br/developers/pt/docs/your-integrations/test/cards

## O que já está pronto no código (PR #11)

- `src/lib/mercadopago.ts` — cliente do SDK, split 94%/6% sobre o líquido
  após a taxa do gateway, validação da assinatura do webhook e confirmação
  do pagamento aprovado (PAID + FeeCharge PAID).
- `POST /api/bookings/[id]/pay-card` — cobrança com token do cartão,
  idempotente (mesma `idempotencyKey` não cobra duas vezes). Aceita
  também `{ savedCardId }`: o token é gerado na hora a partir do cartão
  salvo, sem o número passar pelo servidor.
- `GET /api/payments/mercadopago/cards` — lista os cartões salvos do
  cliente logado (só bandeira e 4 últimos dígitos, para exibir).
- `POST /api/payments/mercadopago/cards` — salva o cartão do cliente no
  Mercado Pago (Customers API: cria o customer com o e-mail/nome do
  usuário, se ainda não existir, e salva o cartão com o token de uso
  único gerado no front). O Showcase guarda só as referências
  (`mpCustomerId`, `mpCardId`) e os 4 últimos dígitos — nunca o número
  nem o CVV. `DELETE /api/payments/mercadopago/cards/[id]` remove o
  cartão (no Mercado Pago e no banco).
- `MercadoPagoSavedCard` (Prisma + migration
  `20261217124500_mercado_pago_saved_cards`) — um registro por cartão
  salvo, ligado ao usuário.
- `POST /api/webhooks/mercadopago` — recebe e valida notificações,
  confirma o pagamento aprovado; notificações repetidas não duplicam nada.
- `GET /api/payments/mercadopago/public-key` — chave pública para o front
  gerar o token do cartão (uso no PR #12, formulário de cartão).
- `MercadoPagoPayment` (Prisma + migration) — registro de cada cobrança.
- Testes em `src/lib/__tests__/mercadopago.test.ts`,
  `src/app/api/__tests__/pay-card.test.ts` e
  `src/app/api/__tests__/mercadopago-webhook.test.ts`.

## O que falta (próximos PRs)

- **PR #12 — fluxo**: formulário de cartão na tela de pagamento do cliente
  (`/dashboard/client/bookings/[id]/pay`), com tokenização via
  MercadoPago.js, usando as rotas de cartão salvo já prontas (o cliente
  cadastra o cartão uma vez e cobra as próximas com ele) e Pix via Mercado Pago
  como segunda opção.
- **Repasse ao músico**: hoje o valor fica na conta Mercado Pago da
  plataforma; o saque/repasse (94% ao músico após a conclusão) ainda será
  desenhado — depende de conta, KYC e dados bancários dos músicos.
- **Cobrança automática no aceite (validar no PR #12):** o cliente não
  está online quando o músico aceita, então a cobrança com o cartão salvo
  é iniciada pelo comerciante. Validar com cartões de teste se o token
  gerado do cartão salvo dispensa o CVV nesse fluxo, ou se é preciso
  informar `payer.id` + `point_of_interaction.type: "CREDENTIAL_ON_FILE"`
  na criação do pagamento (fluxo de credencial guardada do Mercado Pago).
- Reembolsos e disputas (chargeback) antes de entrar em produção.
