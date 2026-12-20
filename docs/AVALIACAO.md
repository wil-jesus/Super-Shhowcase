# Avaliação do músico — como o fluxo já existe

> Documento de referência (não implementa nada novo). O fluxo de avaliação
> já existe completo no código; este arquivo só descreve onde ele vive e
> qual é a regra de liberação. Não foi criado model, migration, rota nem
> componente novo para avaliação.

## Arquivos envolvidos

| Camada | Arquivo | Papel |
| ------ | ------- | ----- |
| Modelo | `prisma/schema.prisma` — `model Review` | Uma avaliação: `id`, `bookingId`, `reviewerId`, `revieweeId`, `type` (`ReviewType`), `rating` (Int, 1–5), `comment` (opcional), `createdAt`. Unicidade: `@@unique([bookingId, reviewerId, type])` |
| API | `src/app/api/reviews/route.ts` — `POST /api/reviews` | Cria a avaliação, com todas as validações abaixo |
| API | `src/app/api/musicians/[id]/reviews/route.ts` — `GET` | Lista as avaliações do músico + `avgRating` e `totalReviews` |
| API | `src/app/api/musicians/[id]/route.ts` — `GET` | Devolve o perfil do músico com `avgRating` e `totalReviews` |
| Regra de término | `src/lib/booking-flow.ts` — `getEventEndAt`, `hasEventEnded` | `fim = data do evento + durationHours`; `hasEventEnded` = `fim <= agora` |
| Conclusão do serviço | `src/app/api/bookings/[id]/route.ts` — `PATCH` | Transição para `COMPLETED` (ver abaixo) |
| Tela do cliente | `src/app/(dashboard)/dashboard/client/bookings/[id]/page.tsx` | Formulário de avaliação embutido + mensagem de aguardo |
| Tela do cliente (órfã) | `src/app/(dashboard)/dashboard/client/bookings/[id]/review/page.tsx` | Página dedicada de avaliação — sem link para ela; o formulário usado é o embutido na página da contratação |
| Perfil público | `src/app/musicians/[id]/page.tsx` | Exibe a média e a contagem |
| Componente | `src/components/ui/RatingStars.tsx` — `RatingInput`, `RatingStars` | Entrada de 1–5 estrelas e exibição |
| Testes | `src/app/api/__tests__/reviews-post.test.ts`, `reviews.test.ts`, `musician-ratings.test.ts` | Cobertura da criação, da regra de liberação e da média |

## Regra de liberação (quando a avaliação aparece)

A avaliação só existe quando **as duas condições** são verdadeiras:

1. **A contratação está `COMPLETED`.** A transição para `COMPLETED`
   (`PATCH /api/bookings/[id]`) é bloqueada com **409** enquanto o evento
   não terminou (`"A confirmação do serviço fica disponível após o
   término do evento"`), e só vira `COMPLETED` quando **cliente e músico
   confirmam o serviço** (`clientConfirmedAt` e `musicianConfirmedAt`
   preenchidos; se só um confirmar, o status fica aguardando a outra
   parte). Ou seja: não basta o evento ter terminado — é preciso a
   confirmação das duas partes.
2. **O evento já terminou.** Fim do evento = `event.date +
   event.durationHours` (`getEventEndAt`, em `src/lib/booking-flow.ts`).
   O `POST /api/reviews` devolve **400** (`"Avaliação só é permitida
   após o encerramento do evento"`) se `fim > agora`, e a tela do
   cliente só mostra o formulário quando
   `reviewEligible = booking.status === "COMPLETED" && eventEnded`.

Antes do término, a tela do cliente mostra exatamente:

> "A confirmação do serviço ficará disponível após o término do evento, em {data/hora em pt-BR}."

## Regra de avaliação única

- Uma avaliação por contratação, por avaliador, por tipo:
  `@@unique([bookingId, reviewerId, type])` no modelo `Review`.
- Segunda tentativa do mesmo cliente na mesma contratação: o
  `POST /api/reviews` devolve **409** (`"Você já avaliou esta
  contratação"`, erro `P2002` do Prisma).
- Só o **cliente dono da contratação** avalia (`role === "CLIENT"` e
  `booking.client.userId === session.user.id`); o músico não pode se
  avaliar (403). Sem sessão: 401.
- Validação dos dados: `rating` inteiro de 1 a 5 (fora disso: 400);
  `comment` opcional, até 1000 caracteres (acima disso: 400).

## Onde a média aparece no perfil do músico

- `GET /api/musicians/[id]/reviews`: agrega as avaliações do tipo
  `CLIENT_TO_MUSICIAN` do músico (`_avg.rating` e `_count`) e devolve
  `avgRating`, `totalReviews` e a lista (nota, comentário, data e nome
  do avaliador), mais a reputação de `src/lib/reputation.ts`.
- `GET /api/musicians/[id]`: inclui os mesmos `avgRating` e
  `totalReviews` no perfil.
- Perfil público (`src/app/musicians/[id]/page.tsx`): mostra as estrelas
  com a média em 1 casa decimal e `({totalReviews} avaliações)` no topo,
  e a seção "Avaliações" com a lista completa mais abaixo. Sem
  avaliações, a seção não aparece (só exibe quando `totalReviews > 0`).

## Divergências pequenas em relação a um desenho genérico (não são bugs)

- A API exige status `COMPLETED` (não `PAID`): avaliar antes da
  confirmação das duas partes não é permitido.
- O comentário aceita até 1000 caracteres (não 500).
- A unicidade é por `(bookingId, reviewerId, type)` — não por
  `bookingId` sozinho — porque o mesmo modelo serve a outros tipos de
  avaliação no futuro (`ReviewType`).
