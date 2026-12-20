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

## 2b. Divergência de API: Payments API x Orders API (sem migrar)

A cobrança do Showcase usa `Payment.create`, da **Payments API**
(`/v1/payments`) — ver `src/lib/mercadopago.ts`, função
`createCardPaymentCharge`. Em teste, a Payments API usa credencial com
prefixo **`TEST-`** (Public Key e Access Token de teste).

A chave com prefixo **`APP_USR-`** pertence à **Orders API**
(`/v1/orders`): é a credencial que o painel do Mercado Pago emite para
apps de Checkout Transparente / Checkout Pro no ambiente de teste
(inclusive o app novo "supershowcase-checkout-api"). Servir uma chave
`APP_USR-` para o código atual faz a tokenização do cartão falhar no
navegador — o `mp.createCardToken` resolve sem `token.id` e a página
mostra "Não foi possível validar o cartão" — antes de qualquer chamada
ao servidor, então não há log no servidor nem pagamento registrado.
**Não adianta repetir a tentativa com os mesmos dados.**

Dois caminhos (decisão do dono do projeto — nenhum dos dois foi feito
nesta branch):

- **Caminho A — sem mudar código:** obter credenciais de teste `TEST-`
  (Public Key + Access Token) de um app configurado para **Checkout API
  via Payments API** e colocá-las só em Preview nas mesmas variáveis da
  Vercel, com redeploy do Preview. Se o painel atual só oferecer
  Checkout Transparente via Orders para app novo, verificar como
  selecionar o tipo de API "Payments API" na criação do app; se não
  houver essa opção, o caminho A pode não existir mais no painel novo.
- **Caminho B — definitivo, com mudança de código:** migrar o pagamento
  para a **Orders API** (`/v1/orders` + tokenização de cartão via
  `/v1/card_tokens`), mantendo as credenciais `APP_USR-` de teste do app
  novo. Exige PR novo (rota `pay-card`, tokenização, webhook e testes).
  A Payments API aparece na documentação como em descontinuação e a
  Orders API é a recomendada/default para o Brasil.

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
teste do Mercado Pago. **Nunca copie números de cartão, CVV, validade ou
CPF de teste para este repositório** — use sempre os valores da página
oficial de cartões de teste do Mercado Pago (link no fim desta seção),
que são valores públicos de teste do próprio Mercado Pago:

| Bandeira                 | Número                | CVV    | Validade                          |
| ------------------------ | --------------------- | ------ | --------------------------------- |
| Visa (crédito)           | `<número do cartão Visa de teste>` | `<CVV de teste>` | `<validade futura>` |
| Mastercard (crédito)     | `<número do cartão Mastercard de teste>` | `<CVV de teste>` | `<validade futura>` |
| American Express (crédito) | `<número do cartão Amex de teste>` | `<CVV de teste>` | `<validade futura>` |
| Elo (débito)             | `<número do cartão Elo de teste>` | `<CVV de teste>` | `<validade futura>` |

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


## O que o PR #12 (fluxo) implementou

- **Formulário de cartão** na tela de pagamento do cliente
  (`/dashboard/client/bookings/[id]/pay`): carrega a chave pública, carrega
  o MercadoPago.js (`sdk.mercadopago.com/js/v2`) e gera o token no front
  (`mp.createCardToken`, com CPF do titular) — o número e o CVV nunca passam
  pelo servidor. Mostra a prévia do split antes de confirmar (mesma conta do
  servidor, em `src/lib/card-split.ts`, sem dependência de servidor).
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
  cobrança sozinho (fluxo de credencial guardada: `payer.id` do customer +
  `point_of_interaction.type: "CREDENTIAL_ON_FILE"`,
  `transaction_initiator: "merchant"`, `storage: "stored"`). **O aceite nunca
  falha por causa da cobrança**: erro, rejeição ou análise deixam a
  contratação em `PENDING_PAYMENT` para pagamento manual, e o cliente é
  avisado quando a cobrança automática falha.
- **Estorno no cancelamento** (`refundApprovedCardPayment`): `PAID ->
  CANCELLED` passou a existir (só cliente e admin, como os outros
  cancelamentos); ao cancelar uma contratação paga com cartão, o pagamento é
  estornado no Mercado Pago (`PaymentRefund.total`) e o registro passa a
  `REFUNDED`; a `FeeCharge` passa a `REFUNDED` (migration
  `20261217230000_fee_charge_refunded`) para não contar como taxa paga. O
  estorno nunca falha o cancelamento — o resultado vai na resposta como
  `cardRefund: "refunded" | "failed" | "none"`. O webhook também estorna
  quando um pagamento aprovado chega para uma contratação já cancelada
  (ex.: cobrança em análise cancelada antes da aprovação).
- **Financeiro do músico**: `GET /api/fees` devolve `cardPayments` e
  `cardTotals` (repasse `musicianShare` dos cartões aprovados) e a página
  `/dashboard/musician/financeiro` mostra a seção "Repasse de pagamentos
  com cartão", sem mexer nos valores do Pix.
- **Pix direto continua existindo** na mesma tela, sem mudança.

## O que falta (próximos PRs)

- **Pix via Mercado Pago**: ficou fora do PR #12 para não complicar o fluxo
  do cartão. Segue como segunda opção a desenhar (QR Code dinâmico + webhook).
- **OAuth do músico e `application_fee`**: ficam para o próximo PR — dependem
  da autorização do app da plataforma pelo músico. Hoje a cobrança é criada
  com o token da plataforma, sem `application_fee`; o valor fica na conta
  Mercado Pago da plataforma e o split é só registro contábil (ver
  `MercadoPagoPayment.platformShare` / `musicianShare`).
- **Repasse ao músico**: hoje o valor fica na conta Mercado Pago da
  plataforma; o saque/repasse (94% ao músico após a conclusão) ainda será
  desenhado — depende de conta, KYC e dados bancários dos músicos.
- **Cobrança automática no aceite (validar com cartão de teste):** o código
  envia `payer.id` + `point_of_interaction.type: "CREDENTIAL_ON_FILE"` e o
  token é gerado do cartão salvo sem CVV, como o SDK permite — mas ainda
  falta validar, com cartão de teste, se o Mercado Pago aprova essa cobrança
  iniciada pelo comerciante sem CVV, ou se exige outro campo. Para validar:
  salvar o cartão de teste (titular `APRO`, CPF do usuário de teste) na conta do
  cliente de teste, aceitar a contratação como músico e ver se a contratação
  vira `PAID` sozinha. Se rejeitar, o aceite continua valendo e o cliente
  paga manualmente — nada quebra.
- Reembolsos e disputas (chargeback) antes de entrar em produção.

## Como testar o fluxo (PR #12, sem dinheiro de verdade)

Com as credenciais de **teste** na Vercel (ou local), e um usuário de teste
como pagador (nunca o dono da aplicação):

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
