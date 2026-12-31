"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { Avatar } from "@/components/ui/Avatar";
import { useSession } from "@/lib/use-session";
import { homeForRole } from "@/lib/role-home";

export function Header() {
  const { session, isLoading } = useSession();
  const user = session?.user;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // ID do perfil público do músico logado (de /api/musicians/me): sem ele,
  // nenhum link para /musicians/<id> é renderizado — nunca adivinhar o ID.
  const [musicianProfileId, setMusicianProfileId] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role !== "MUSICIAN") return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/musicians/me");
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (
          !cancelled &&
          data &&
          typeof data === "object" &&
          "id" in data &&
          typeof data.id === "string"
        ) {
          setMusicianProfileId(data.id);
        }
      } catch {
        // Sem perfil carregado, o link do perfil público não aparece.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.role]);

  useEffect(() => {
    function closeOnOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <header className="border-b border-subtle bg-surface">
      <div className="mx-auto flex min-h-12 max-w-7xl items-center justify-between px-4 py-1 sm:px-6 lg:px-8">
        <Link href="/" className="font-display text-xl font-bold text-primary">
          Showcase
        </Link>
        <nav aria-label="Navegação da conta" className="flex items-center gap-3 text-sm">
          {!isLoading && !user && (
            <>
              <Link href="/login" className="text-muted transition hover:text-primary">
                Entrar
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-accent-gradient px-4 py-2 font-semibold text-accent-foreground shadow-lg shadow-purple-950/30 transition hover:brightness-110"
              >
                Criar conta
              </Link>
            </>
          )}
          {!isLoading && user && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-label="Menu da conta"
                aria-expanded={menuOpen}
                aria-haspopup="true"
                onClick={() => setMenuOpen((open) => !open)}
                className="flex cursor-pointer items-center gap-2 rounded-full p-1 text-primary transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-start"
              >
                <Avatar name={user.name ?? user.email ?? "Conta"} size="sm" />
                <span aria-hidden="true" className="pr-1 text-xs">
                  ▼
                </span>
              </button>
              {menuOpen && (
                <div
                  className="absolute right-0 z-50 mt-2 flex w-56 flex-col gap-1 rounded-xl border border-subtle bg-surface p-2 shadow-xl"
                  role="group"
                  aria-label="Menu da conta"
                >
                  {user.role === "ADMIN" ? (
                    <Link
                      href={homeForRole(user.role)}
                      onClick={() => setMenuOpen(false)}
                      className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                    >
                      Administração
                    </Link>
                  ) : (
                    <Link
                      href={homeForRole(user.role)}
                      onClick={() => setMenuOpen(false)}
                      className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                    >
                      Meu painel
                    </Link>
                  )}
                  {user.role === "CLIENT" && (
                    <Link
                      href="/search"
                      onClick={() => setMenuOpen(false)}
                      className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                    >
                      Buscar músicos
                    </Link>
                  )}
                  {user.role === "MUSICIAN" && (
                    <>
                      <Link
                        href="/dashboard/musician/meu-palco"
                        onClick={() => setMenuOpen(false)}
                        className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                      >
                        Meu Palco
                      </Link>
                      <Link
                        href="/dashboard/musician/meu-repertorio"
                        onClick={() => setMenuOpen(false)}
                        className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                      >
                        <span aria-hidden="true" className="mr-2">
                          🎵
                        </span>
                        Meu Repertório
                      </Link>
                      <Link
                        href="/dashboard/musician/profile"
                        onClick={() => setMenuOpen(false)}
                        className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                      >
                        Editar perfil
                      </Link>
                      {musicianProfileId && (
                        <Link
                          href={`/musicians/${musicianProfileId}`}
                          onClick={() => setMenuOpen(false)}
                          className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                        >
                          Ver meu perfil público
                        </Link>
                      )}
                    </>
                  )}
                  <Link
                    href="/dashboard/settings"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg px-3 py-2 text-sm text-primary hover:bg-white/10"
                  >
                    Configurações
                  </Link>
                  <div className="flex items-center gap-2 border-t border-subtle pt-2">
                    <NotificationBell />
                    <span className="text-sm text-muted">Notificações</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOut({ callbackUrl: "/" })}
                    className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm text-primary hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-start"
                  >
                    Sair
                  </button>
                </div>
              )}
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
