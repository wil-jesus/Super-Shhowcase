"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export function SettingsContent({
  name,
  email,
  roleLabel,
  isMusician,
}: {
  name: string;
  email: string;
  roleLabel: string;
  isMusician: boolean;
}) {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Configurações</h1>

      <section className="rounded-xl border border-gray-100 bg-white p-4">
        <h2 className="font-semibold text-gray-900">Conta</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-gray-500">Nome</dt>
            <dd className="font-medium text-gray-900">{name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-gray-500">E-mail</dt>
            <dd className="font-medium text-gray-900">{email}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-gray-500">Tipo de conta</dt>
            <dd className="font-medium text-gray-900">{roleLabel}</dd>
          </div>
        </dl>
        {isMusician && (
          <p className="mt-4 text-sm">
            <Link
              href="/dashboard/musician/profile"
              className="font-medium text-blue-600 hover:text-blue-700"
            >
              Editar perfil de músico
            </Link>
          </p>
        )}
      </section>

      <section className="flex items-center justify-between gap-4 rounded-xl border border-gray-100 bg-white p-4">
        <div>
          <h2 className="font-semibold text-gray-900">Aparência</h2>
          <p className="mt-1 text-sm text-gray-600">Alterne entre o modo claro e o escuro.</p>
        </div>
        <ThemeToggle />
      </section>

      <section className="rounded-xl border border-gray-100 bg-white p-4">
        <h2 className="font-semibold text-gray-900">Senha</h2>
        <p className="mt-1 text-sm text-gray-600">
          Para trocar a senha, peça a redefinição por e-mail.
        </p>
        <p className="mt-3 text-sm">
          <Link href="/forgot-password" className="font-medium text-blue-600 hover:text-blue-700">
            Redefinir senha por e-mail
          </Link>
        </p>
      </section>

      <section className="rounded-xl border border-gray-100 bg-white p-4">
        <h2 className="font-semibold text-gray-900">Sessão</h2>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/" })}
          className="mt-3 cursor-pointer rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Sair
        </button>
      </section>
    </div>
  );
}
