# Contas de demonstração

O seed cria até nove perfis fictícios para avaliação local, com gêneros MPB,
Rock, Sertanejo e Jazz, além de uma conta de cliente. Os músicos recebem
coordenadas aproximadas das cidades descritas abaixo e raio de atendimento de
1.200 km; o cliente demo usa São Paulo como ponto de referência. Os dados de cidade/UF aparecem na descrição do perfil
porque o schema atual não tem campos próprios para cidade e estado. Avatares são
SVGs estáveis em gradiente, com iniciais.

## Executar

Com `.env` apontando para o banco de desenvolvimento, defina a senha forte comum
das contas, aplique as migrations pendentes e rode:

```powershell
npx prisma migrate dev
$env:DEMO_SEED_PASSWORD = "<SUA_SENHA_FORTE>"
npx ts-node prisma/seed-demo.ts
Remove-Item Env:DEMO_SEED_PASSWORD
```

Se quiser executar o seed mesmo quando houver músicos fora da lista demo:

```powershell
npx ts-node --transpile-only prisma/seed-demo.ts --force
```

`--force` ignora somente a guarda que interrompe o seed ao encontrar músicos
reais. Ele não apaga registros; cria contas/perfis demo ausentes e atualiza
somente as coordenadas e o raio dos músicos demo, além do ponto de referência
do cliente demo. Senhas e demais dados de contas/perfis existentes não são
sobrescritos.

O seed exige pelo menos 20 caracteres, com maiúsculas, minúsculas, número e
símbolo. Credenciais:

| E-mail |
|---|
| demo-cliente@showcase.demo |
| demo-nina-azevedo@showcase.demo |
| demo-caio-nascimento@showcase.demo |
| demo-luiza-mendonca@showcase.demo |
| demo-lara-monteiro@showcase.demo |
| demo-horizonte-eletrico@showcase.demo |
| demo-davi-campos@showcase.demo |
| demo-rafael-duarte@showcase.demo |
| demo-joana-ribeiro@showcase.demo |
| demo-theo-vasconcelos@showcase.demo |

Use a senha configurada em `DEMO_SEED_PASSWORD` para essas contas. O seed é
idempotente; contas demo existentes não têm senha nem dados de perfil além das
coordenadas/raio sobrescritos. Se
encontrar músico fora da lista de e-mails demo sem `--force`, ele não cria
nenhum registro e informa a quantidade encontrada.

Coordenadas de demonstração: Nina e o cliente em São Paulo; Caio em Campinas;
Luiza em Salvador; Lara em Curitiba; Horizonte Elétrico em Porto Alegre; Davi em
Goiânia; Rafael em Belo Horizonte; Joana no Rio de Janeiro; e Theo em Brasília.
O perfil de cliente é atualizado de forma idempotente para manter seu ponto
regional de referência.

## Remover apenas as contas demo

No Prisma Studio, filtre `User.email` pelos endereços `demo-*@showcase.demo` e
apague apenas as nove contas listadas acima. Como as relações não usam exclusão
em cascata, primeiro remova os vínculos de gênero e habilidade, depois os
perfis e por último as contas. Alternativamente, execute no banco de
desenvolvimento a transação abaixo, que limita a remoção a essa lista fixa.
Ela pressupõe que as contas ainda não tenham reservas nem atividade associada;
se já foram usadas, não force a exclusão de registros ligados a outros usuários.

```sql
BEGIN;
DELETE FROM "Client" WHERE "userId" IN (
  SELECT "id" FROM "User" WHERE "email" = 'demo-cliente@showcase.demo'
);
DELETE FROM "MusicianGenre" WHERE "musicianId" IN (
  SELECT "id" FROM "Musician" WHERE "userId" IN (
    SELECT "id" FROM "User" WHERE "email" IN (
      'demo-nina-azevedo@showcase.demo',
      'demo-caio-nascimento@showcase.demo',
      'demo-luiza-mendonca@showcase.demo',
      'demo-lara-monteiro@showcase.demo',
      'demo-horizonte-eletrico@showcase.demo',
      'demo-davi-campos@showcase.demo',
      'demo-rafael-duarte@showcase.demo',
      'demo-joana-ribeiro@showcase.demo',
      'demo-theo-vasconcelos@showcase.demo'
    )
  )
);
DELETE FROM "MusicianSkill" WHERE "musicianId" IN (
  SELECT "id" FROM "Musician" WHERE "userId" IN (
    SELECT "id" FROM "User" WHERE "email" IN (
      'demo-nina-azevedo@showcase.demo',
      'demo-caio-nascimento@showcase.demo',
      'demo-luiza-mendonca@showcase.demo',
      'demo-lara-monteiro@showcase.demo',
      'demo-horizonte-eletrico@showcase.demo',
      'demo-davi-campos@showcase.demo',
      'demo-rafael-duarte@showcase.demo',
      'demo-joana-ribeiro@showcase.demo',
      'demo-theo-vasconcelos@showcase.demo'
    )
  )
);
DELETE FROM "Musician" WHERE "userId" IN (
  SELECT "id" FROM "User" WHERE "email" IN (
    'demo-nina-azevedo@showcase.demo',
    'demo-caio-nascimento@showcase.demo',
    'demo-luiza-mendonca@showcase.demo',
    'demo-lara-monteiro@showcase.demo',
    'demo-horizonte-eletrico@showcase.demo',
    'demo-davi-campos@showcase.demo',
    'demo-rafael-duarte@showcase.demo',
    'demo-joana-ribeiro@showcase.demo',
    'demo-theo-vasconcelos@showcase.demo'
  )
);
DELETE FROM "User" WHERE "email" IN (
  'demo-cliente@showcase.demo',
  'demo-nina-azevedo@showcase.demo',
  'demo-caio-nascimento@showcase.demo',
  'demo-luiza-mendonca@showcase.demo',
  'demo-lara-monteiro@showcase.demo',
  'demo-horizonte-eletrico@showcase.demo',
  'demo-davi-campos@showcase.demo',
  'demo-rafael-duarte@showcase.demo',
  'demo-joana-ribeiro@showcase.demo',
  'demo-theo-vasconcelos@showcase.demo'
);
COMMIT;
```
