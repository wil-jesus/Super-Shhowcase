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

## 2a. Credenciais por ambiente (regra obrigatória)

- A **Public Key** e o **Access Token** usados juntos devem pertencer ao
  **mesmo app** e ao **mesmo ambiente** (teste ou produção). Misturar a
  chave pública de um ambiente com o token do outro (ou de outro app)
  faz a tokenização do cartão falhar.
- **Preview usa credenciais de teste** (seletor "Teste" no painel do
  Mercado Pago, valores Preview nas mesmas variáveis da Vercel —
  `MERCADOPAGO_ACCESS_TOKEN` e `MERCADOPAGO_PUBLIC_KEY`); **Production
  usa credenciais de produção** (seletor "Produção", valores Production
  nas mesmas variáveis). Nunca sobrescrever o valor de Production com o
  de teste, nem o contrário.
- O **pagador de teste deve ser um usuário de teste** criado no painel
  do Mercado Pago Developers, **diferente do dono da aplicação** — o
  pagador não pode ser o dono do app nem um e-mail dele (nem com `+`).
  O código usa o e-mail da sessão do cliente como pagador, então o
  cliente de teste precisa estar logado com o e-mail do usuário de
  teste.

## 2b. Divergência de API: Payments API x Orders API (migração feita — caminho B)

A cobrança do Showcase usava `Payment.create`, da **Payments API**
(`/v1/payments`) — ver o histórico no git. Em teste, a Payments API usa
credencial com prefixo **`TEST-`** (Public Key e Access Token de teste),
mas o painel do Mercado Pago não emite credencial `TEST-` para os apps
do Showcase ("supershowcase" Checkout Pro e
"supershowcase-checkout-api" Checkout Transparente): as credenciais de
teste dos dois começam com **`APP_USR-`**, que pertence à **Orders API**
(`/v1/orders`). Servir uma chave `APP_USR-` para o código antigo fazia
a tokenização do cartão falhar no navegador — o `mp.createCardToken`
resolvia sem `token.id` e a página mostrava "Não foi possível validar
o cartão" — antes de qualquer chamada ao servidor.

Por isso o **caminho B foi implementado** (branch
`feat/migrar-orders-api`): a cobrança migrou para a **Orders API**
(`POST /v1/orders` + tokenização de cartão via `/v1/card_tokens`),
mantendo as credenciais `APP_USR-` de teste do app novo. O **caminho A
foi descartado**: não existe credencial `TEST-` no painel para esses
apps, e a Payments API aparece na documentação como em descontinuação
— a Orders API é a recomendada/default para o Brasil.

O que mudou no código (resumo; detalhes nas seções abaixo):

- `src/lib/mercadopago.ts` — `createCardPaymentCharge` cria a order
  (`type: "online"`, `processing_mode: "automatic"`, `capture_mode:
"automatic"`, valores como string `"500.00"`, `external_reference`
  = id da contratação); `refundApprovedCardPayment` usa `POST
/v1/orders/{id}/refund` (corpo vazio = estorno total); o `mpPaymentId`
  guarda o id da order (`ORD...`); `mapMercadoPagoStatus` mapeia os
  status da order (`processed`/`processing`/`failed`/`canceled`/
  `refunded`); a cobrança automática no aceite usa
  `stored_credential` (`payment_initiator: "merchant"`, `reason:
"unscheduled"`) em vez de `point_of_interaction: CREDENTIAL_ON_FILE`.
- Tela de pagamento (`pay/page.tsx`) — tokenização pelos **Core
  Methods**: número, validade e CVV são digitados em campos seguros do
  Mercado Pago (iframes) e o token vem de
  `mp.fields.createCardToken`; a bandeira vem de
  `mp.getPaymentMethods({ bin })`. O log `"[pay-card] token sem id"` e
  a mensagem com o código da causa foram mantidos.
- Webhook (`src/app/api/webhooks/mercadopago/route.ts`) — recebe o
  evento **Order** (`type=order`, `data.id` = id da order) e busca a
  order (`GET /v1/orders/{id}`); a assinatura é validada com o id em
  minúsculas, como exige a doc de notificações da Orders API.
- **Taxa do gateway**: a resposta da order NÃO traz `fee_details`, então
  a taxa gravada no split é a estimativa de 4,48%
  (`MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT`, `src/lib/card-split.ts`) —
  ex.: R$ 500 → gateway R$ 22,40; plataforma R$ 28,66; músico R$
  448,94. Se o painel do Mercado Pago mostrar outra taxa para o cartão,
  ajustar a constante em `src/lib/card-split.ts`.
- Nada mudou no split 94%/6% (a taxa do gateway continua saindo dos
  6%), no fluxo Pix, nas variáveis de ambiente nem no modelo do banco
  (sem migration nova).

## 2c. Estado atual (22/12/2026) e diagnóstico do cartão

- **Cobrança: Orders API** (`POST /v1/orders`, branch `main` após o
  merge do PR #15). A Payments API não é mais usada.
- **Credenciais de teste: `APP_USR-` para os dois tipos de integração.**
  As credenciais de teste dos apps "supershowcase" (Checkout Pro) e
  "supershowcase-checkout-api" (Checkout Transparente) começam com
  `APP_USR-` — não existe credencial `TEST-` no painel para esses
  apps. O prefixo `APP_USR-` **sozinho não distingue teste de
  produção**: o que distingue é a origem (página de credenciais de
  teste, `env=test`, no painel do Mercado Pago).
- **Falha atual:** o pagamento com cartão de teste falha na validação
  ao confirmar ("Não foi possível validar o cartão. Confira os
  dados."), 4 tentativas em 22/12/2026, sem registro de pagamento e
  sem cobrança. Na última tentativa a validação inicial passou e o
  diálogo de confirmação abriu com os valores corretos — a falha foi
  ao confirmar.
- **Correção aplicada (branch `fix/cartao-orders-diagnostico`):** a
  order passou a enviar `payer.identification { type: "CPF", number }`
  com o CPF coletado na tela de pagamento — a documentação da Orders
  API envia esse campo nas cobranças com cartão no Brasil e o código
  antigo mandava só o e-mail do pagador. Sem CPF, a order pode ser
  recusada na validação. O front envia o CPF (só os dígitos) junto
  com o token; o servidor nunca recebe o número do cartão.
- **Diagnóstico com os Runtime Logs da Vercel** (para a próxima
  tentativa que falhar):
  1. No projeto `showcase`, aba **Logs** (Runtime Logs), filtrar por
     `/api/bookings` no horário da tentativa.
  2. Procurar a linha `[pay-card] erro Mercado Pago` — ela traz só
     campos seguros: `status`, `errorCode`, `causeCodes`, `message`,
     `mpRequestId`, `publicKeyPrefix` (ex.: `APP_USR-`) e
     `environment` (ex.: `preview`). Nunca traz o corpo da
     requisição, o token, o payer completo nem o access token.
  3. O `errorCode` (ou o primeiro `causeCodes`) é o mesmo código que
     a tela mostra: "Não foi possível pagar com cartão (código: X)".
     Com ele, dá para saber se a rejeição é de credencial, de cartão,
     de pagador ou de outro motivo — sem ele, não adianta repetir a
     tentativa com os mesmos dados.
  4. Conferir também se a `publicKeyPrefix` e o `environment` do log
     batem com o esperado (Preview com a chave de teste do app novo);
     se a chave for de produção, a tokenização do cartão de teste
     falha.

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
3. Marcar o evento **Order (Mercado Pago)** — a rota espera
   notificações de order (`type=order`, `data.id` = id da order
   `ORD...`); o evento antigo **Pagamentos** (`payment`) não é mais
   processado, porque a cobrança agora é uma order, não um pagamento da
   Payments API.
4. Salvar: o painel gera a **Secret signature** (chave secreta do webhook).
   Copiar esse valor para a variável `MERCADOPAGO_WEBHOOK_SECRET` na
   Vercel (passo 3) e refazer o redeploy.
5. Testar com o botão de simulação do próprio painel do Mercado Pago.

## 5. Testar com cartão de teste (sem dinheiro de verdade)

Com as credenciais de **teste** na Vercel (ambiente Preview ou
variável de teste local), pagar uma contratação de teste com um cartão de
teste do Mercado Pago. **Nunca copie números de cartão, CVV, validade ou
CPF de teste para este repositório** — use sempre os valores da página
oficial de cartões de teste do Mercado Pago (link no fim desta seção),
que são valores públicos de teste do próprio Mercado Pago:

| Bandeira                   | Número                                   | CVV              | Validade            |
| -------------------------- | ---------------------------------------- | ---------------- | ------------------- |
| Visa (crédito)             | `<número do cartão Visa de teste>`       | `<CVV de teste>` | `<validade futura>` |
| Mastercard (crédito)       | `<número do cartão Mastercard de teste>` | `<CVV de teste>` | `<validade futura>` |
| American Express (crédito) | `<número do cartão Amex de teste>`       | `<CVV de teste>` | `<validade futura>` |
| Elo (débito)               | `<número do cartão Elo de teste>`        | `<CVV de teste>` | `<validade futura>` |

- **O resultado é decidido pelo nome do titular:** `APRO` = aprovado
  (usar o CPF do usuário de teste), `OTHE` = recusado (erro geral), `FUND` =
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
  o webhook, usar a simulação no próprio painel da aplicação (passo 4),
  escolhendo o evento **Order** e informando o id de uma order de teste
  (`ORD...`); o webhook tem 22 segundos para responder 200, senão o
  Mercado Pago retenta a cada 15 minutos.

Lista completa de cartões e usuários de teste:
https://www.mercadopago.com.br/developers/pt/docs/your-integrations/test/cards

## O que já está pronto no código (PR #11 + migração para a Orders API)

- `src/lib/mercadopago.ts` — cliente do SDK (Orders API: `Order.create`,
  `Order.get`, `Order.refund`), split 94%/6% sobre o líquido após a
  taxa do gateway, validação da assinatura do webhook (com o id da order
  em minúsculas) e confirmação do pagamento aprovado (PAID + FeeCharge
  PAID). A taxa do gateway gravada é a estimativa de 4,48% — a resposta
  da order não traz `fee_details` (ver §2b).
- `POST /api/bookings/[id]/pay-card` — cria a order com o token do
  cartão, idempotente (mesma `idempotencyKey` não cobra duas vezes).
  Aceita também `{ savedCardId }`: o token é gerado na hora a partir do
  cartão salvo, sem o número passar pelo servidor.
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
- `POST /api/webhooks/mercadopago` — recebe e valida notificações de
  order (`type=order`, evento **Order (Mercado Pago)** no painel),
  confirma a order aprovada; notificações repetidas não duplicam nada.
- `GET /api/payments/mercadopago/public-key` — chave pública para o front
  gerar o token do cartão (uso no PR #12, formulário de cartão).
- `MercadoPagoPayment` (Prisma + migration) — registro de cada cobrança.
- Testes em `src/lib/__tests__/mercadopago.test.ts`,
  `src/app/api/__tests__/pay-card.test.ts` e
  `src/app/api/__tests__/mercadopago-webhook.test.ts`.

## O que o PR #12 (fluxo) implementou

- **Formulário de cartão** na tela de pagamento do cliente
  (`/dashboard/client/bookings/[id]/pay`): carrega a chave pública, carrega
  o MercadoPago.js (`sdk.mercadopago.com/js/v2`), monta os campos seguros
  (Core Methods: número, validade e CVV em iframes) e gera o token no front
  (`mp.fields.createCardToken`, com CPF do titular) — o número, a validade
  e o CVV nunca passam pelo servidor nem pelo nosso JavaScript. Mostra a
  prévia do split antes de confirmar (mesma conta do servidor, em
  `src/lib/card-split.ts`, sem dependência de servidor).
  **Parcelamento fixo em 1 parcela (à vista)**: o parcelamento via
  `mp.getInstallments` não entrou neste PR; a rota aceita 1–12, mas a tela
  só envia 1.
- **Cartão salvo na tela**: lista os cartões salvos (com "usar outro cartão"),
  cobra com o salvo, salva o cartão novo quando o cliente marca o checkbox
  (salva antes e cobra com o cartão salvo — sem cobrar duas vezes) e remove
  cartão salvo (com confirmação embutida na página, sem `window.confirm`).
- **Cobrança compartilhada** (`createCardPaymentCharge` em
  `src/lib/mercadopago.ts`): a rota manual e a automática usam a mesma
  criação de pagamento e o mesmo registro. A rota bloqueia nova cobrança
  enquanto houver um pagamento com cartão em análise (409), para não criar
  um segundo pagamento no Mercado Pago.
- **Cobrança automática no aceite** (`tryAutoChargeOnAccept`): quando o
  músico aceita e o cliente tem cartão salvo padrão, o servidor tenta a
  cobrança sozinho (credencial guardada na Orders API:
  `stored_credential` com `payment_initiator: "merchant"` e `reason:
"unscheduled"`, `payer.customer_id` do customer). **O aceite nunca
  falha por causa da cobrança**: erro, rejeição ou análise deixam a
  contratação em `PENDING_PAYMENT` para pagamento manual, e o cliente é
  avisado quando a cobrança automática falha.
- **Estorno no cancelamento** (`refundApprovedCardPayment`): `PAID ->
CANCELLED` passou a existir (só cliente e admin, como os outros
  cancelamentos); ao cancelar uma contratação paga com cartão, a order é
  estornada no Mercado Pago (`POST /v1/orders/{id}/refund`, corpo vazio =
  estorno total) e o registro passa a `REFUNDED`; a `FeeCharge` passa a
  `REFUNDED` (migration `20261217230000_fee_charge_refunded`) para não
  contar como taxa paga. O estorno nunca falha o cancelamento — o
  resultado vai na resposta como `cardRefund: "refunded" | "failed" |
"none"`. O webhook também estorna quando uma order aprovada chega para
  uma contratação já cancelada (ex.: cobrança em análise cancelada antes
  da aprovação).
- **Financeiro do músico**: `GET /api/fees` devolve `cardPayments` e
  `cardTotals` (repasse `musicianShare` dos cartões aprovados) e a página
  `/dashboard/musician/financeiro` mostra a seção "Repasse de pagamentos
  com cartão", sem mexer nos valores do Pix.
- **Pix direto continua existindo** na mesma tela, sem mudança.

## O que falta (próximos PRs)

- **Pix via Mercado Pago**: ficou fora do PR #12 para não complicar o fluxo
  do cartão. Segue como segunda opção a desenhar (QR Code dinâmico + webhook).
- **OAuth do músico e split 1:N**: ficam para o próximo PR — dependem
  da autorização do app da plataforma pelo músico. Hoje a cobrança é criada
  com o token da plataforma, sem `splits`; o valor fica na conta
  Mercado Pago da plataforma e o split é só registro contábil (ver
  `MercadoPagoPayment.platformShare` / `musicianShare`).
- **Repasse ao músico**: hoje o valor fica na conta Mercado Pago da
  plataforma; o saque/repasse (94% ao músico após a conclusão) ainda será
  desenhado — depende de conta, KYC e dados bancários dos músicos.
- **Cobrança automática no aceite (validar com cartão de teste):** o código
  envia `stored_credential` (`payment_initiator: "merchant"`, `reason:
"unscheduled"`) e o token é gerado do cartão salvo sem CVV, como o SDK
  permite — mas ainda falta validar, com cartão de teste, se o Mercado
  Pago aprova essa cobrança iniciada pelo comerciante sem CVV, ou se
  exige `previous_transaction_reference` a partir da segunda cobrança da
  série. Para validar: salvar o cartão de teste (titular `APRO`, CPF do
  usuário de teste) na conta do cliente de teste, aceitar a contratação
  como músico e ver se a contratação vira `PAID` sozinha. Se rejeitar, o
  aceite continua valendo e o cliente paga manualmente — nada quebra.
- **Salvar cartão com o token dos Core Methods (validar com cartão de
  teste):** o front gera o token nos campos seguros e o servidor salva o
  cartão no customer (`Customer.createCard`); falta validar que o token
  dos Core Methods é aceito nesse cadastro — se não for, o checkbox
  "Salvar este cartão" precisa ser revisto antes de entrar em produção.
- **Taxa real do gateway (conferir no painel):** a resposta da order não
  traz a taxa, então o split grava a estimativa de 4,48% (R$ 500 →
  gateway R$ 22,40). Depois do primeiro pagamento aprovado, conferir a
  taxa real no painel do Mercado Pago e, se for outra, ajustar
  `MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT` em `src/lib/card-split.ts`.
- Reembolsos e disputas (chargeback) antes de entrar em produção.

## Como testar o fluxo (Orders API, sem dinheiro de verdade)

Com as credenciais de **teste** na Vercel (ou local), e um usuário de teste
como pagador (nunca o dono da aplicação). Antes de testar o webhook,
conferir que o painel está no evento **Order (Mercado Pago)** (§4) — a
notificação traz `type=order` e `data.id` com o id da order (`ORD...`).

1. **Cartão novo**: na tela de pagamento, pagar com o cartão Visa de teste
   (número, CVV, validade, titular `APRO` e CPF do usuário de teste — ver a
   tabela da seção 5). Aprovado → a contratação vira `PAID` e volta ao detalhe.
   Com titular `FUND` → 402 com erro visível na página, sem mudar o status.
   Com titular `CONT` → 202, "pagamento em análise", e a tela não deixa
   pagar de novo enquanto houver pagamento aberto.
2. **Salvar cartão**: marcar "Salvar este cartão" ao pagar. Na próxima
   contratação, o cartão aparece como opção; dá para remover na mesma tela.
3. **Cobrança automática no aceite**: com o cartão salvo, pedir uma nova
   contratação e aceitar como músico — a cobrança é tentada sozinha. Se
   aprovar, a contratação vai direto a `PAID`; se falhar, fica em
   `PENDING_PAYMENT` e o cliente recebe o aviso para pagar manualmente.
4. **Estorno**: cancelar (via API, `PATCH /api/bookings/[id]` com
   `{"status": "CANCELLED"}`) uma contratação `PAID` com cartão — a resposta
   traz `cardRefund: "refunded"`, o `MercadoPagoPayment` fica `REFUNDED` e a
   taxa some de "Taxas pagas" no financeiro do músico. Não há botão de
   cancelamento na UI; o cancelamento é feito pela API (cliente ou admin).
5. **Financeiro**: em `/dashboard/musician/financeiro`, a seção "Repasse de
   pagamentos com cartão" mostra o `musicianShare` de cada contratação paga
   com cartão; pagamentos estornados aparecem como "Estornado".
6. **Pix direto**: continua igual — "Já paguei" na mesma tela, sem mudança.
