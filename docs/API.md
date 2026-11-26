# API — SHOWCASE

**Fase:** 2 | **Agente:** AGENT-ARCHITECT

## Padrão
REST, JSON, autenticação via JWT/sessão (Auth.js).

## Endpoints principais (MVP)
### Auth
- GET /api/auth/me — sessão autenticada, papel, status da conta e verificação do músico
- POST /api/auth/register — cadastro
- POST /api/auth/login — login
- POST /api/auth/logout — logout
- POST /api/auth/forgot-password — recuperação
- GET /api/auth/verify-email — verificação

### Músicos
- GET /api/musicians — listar com `genre`, `skill`/`instrument`, `sort`, `page` e `limit`
- GET /api/musicians/:id — detalhe do perfil com `avgRating` e `totalReviews`
- PUT /api/musicians/:id — atualizar perfil; URLs opcionais de YouTube e Instagram são validadas e normalizadas
- GET/POST/DELETE /api/musicians/:id/media — consultar, enviar em lote e remover mídia
- GET /api/skills — catálogo de habilidades

### Busca/Matching
- GET /api/search?q=&genre=&skill=&instrument=&sort=&limit=&offset= — busca com filtros e paginação
- GET/PATCH /api/client/me — consultar/atualizar o ponto de referência do cliente autenticado

### Eventos
- POST /api/events — criar evento
- GET /api/events/:id — detalhe
- PATCH /api/events/:id — atualizar
- POST /api/events/:id/book — solicitar contratação

### Contratação (Booking)
- POST /api/bookings — enviar solicitação de apresentação pelo fluxo existente
- GET /api/bookings — listar
- PATCH /api/bookings/:id — transições de status (aceitar, pagamento direto, confirmar recebimento, concluir); ver [PAYMENTS.md](PAYMENTS.md)

### Financeiro / Taxas
- GET /api/fees — taxas do músico autenticado
- GET /api/admin/fees — taxas de todos os músicos (admin)
- PATCH /api/admin/fees/:id — marcar taxa como paga (admin)

### Avaliações
- POST /api/reviews — cliente contratante avalia após contratação COMPLETED e evento encerrado
- GET /api/musicians/:id/reviews — listar avaliações com média e total agregados

### Admin
- GET /api/admin/users — listar usuários
- PATCH /api/admin/users/:id — bloquear/suspender
- GET /api/admin/metrics — métricas

## Segurança
- Proteção de rotas por role (CLIENT / MUSICIAN / ADMIN)
- Rate limiting em endpoints públicos
- Validação de entrada em todas as APIs