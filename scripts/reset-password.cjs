const { loadEnvConfig } = require("@next/env");
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

class ResetPasswordInputError extends Error {}

let prisma;

function getPrisma() {
  if (!prisma) prisma = new PrismaClient();
  return prisma;
}

async function resetPassword(targetEmail, newPassword) {
  const email = typeof targetEmail === "string" ? targetEmail.trim().toLowerCase() : "";
  if (!email) throw new ResetPasswordInputError("TARGET_EMAIL é obrigatório.");
  if (typeof newPassword !== "string" || newPassword.length < 12) {
    throw new ResetPasswordInputError("NEW_PASSWORD deve ter no mínimo 12 caracteres.");
  }

  const client = getPrisma();
  const user = await client.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });
  if (!user) throw new ResetPasswordInputError("Conta não encontrada.");

  const accountType =
    user.role === "ADMIN" ? "ADMIN" : email.endsWith("@showcase.demo") ? "DEMO" : null;
  if (!accountType) throw new ResetPasswordInputError("A conta não é ADMIN nem DEMO.");

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await client.user.update({
    where: { id: user.id },
    data: { passwordHash },
  });

  return accountType;
}

async function main() {
  const targetEmail = process.env.TARGET_EMAIL;
  const newPassword = process.env.NEW_PASSWORD;
  loadEnvConfig(process.cwd(), true);
  return resetPassword(targetEmail, newPassword);
}

async function run() {
  let accountType;
  let operationError;
  try {
    accountType = await main();
  } catch (error) {
    operationError = error;
  }

  let disconnectError = false;
  if (prisma) {
    try {
      await prisma.$disconnect();
    } catch {
      disconnectError = true;
    }
  }

  if (operationError) {
    console.error(
      operationError instanceof ResetPasswordInputError
        ? operationError.message
        : "Falha ao atualizar a senha.",
    );
    process.exitCode = 1;
    return;
  }

  if (disconnectError) {
    console.error("Falha ao encerrar a conexão com o banco.");
    process.exitCode = 1;
    return;
  }

  console.log(
    `Senha atualizada para a conta de tipo ${accountType} — ${new Date().toISOString()}`,
  );
}

if (require.main === module) {
  void run();
}

module.exports = { resetPassword, ResetPasswordInputError };
