import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { Role } from "@/lib/roles";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";

function getClientIp(req?: { headers?: Record<string, string | string[] | undefined> | Headers }): string {
  if (req && typeof Headers !== "undefined" && req.headers instanceof Headers) {
    return (
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      "unknown"
    );
  }

  const forwarded = req?.headers && "x-forwarded-for" in req.headers ? req.headers["x-forwarded-for"] : undefined;
  const realIp = req?.headers && "x-real-ip" in req.headers ? req.headers["x-real-ip"] : undefined;

  const value = Array.isArray(forwarded)
    ? forwarded[0]
    : Array.isArray(realIp)
      ? realIp[0]
      : typeof forwarded === "string"
        ? forwarded
        : typeof realIp === "string"
          ? realIp
          : "";

  return value.split(",")[0]?.trim() || "unknown";
}

// O segredo do NextAuth é obrigatório em produção (next-auth v4 falha com
// NO_SECRET / "Configuration" sem ele). Ele vem SOMENTE da variável
// NEXTAUTH_SECRET na Vercel — nunca há fallback fixo no código. Se a
// variável faltar em produção, falhamos cedo com uma mensagem clara em
// vez de deixar o login quebrar com erro genérico de configuração.
if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  !process.env.NEXTAUTH_SECRET
) {
  throw new Error(
    "NEXTAUTH_SECRET não configurada: crie a variável na Vercel (Production e Preview, mesmo valor) e redeploye.",
  );
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) return null;

        const ip = getClientIp(req as { headers?: Record<string, string | string[] | undefined> | Headers });
        const limitKey = `login:${ip}`;
        const limit = await rateLimit(limitKey, 5, 15 * 60 * 1000);
        if (!limit.allowed) throw new Error("RATE_LIMITED");

        const user = await prisma.user.findUnique({
          where: { email: credentials.email.trim().toLowerCase() },
          select: {
            id: true,
            email: true,
            name: true,
            passwordHash: true,
            role: true,
            status: true,
            musician: { select: { verified: true } },
          },
        });

        if (!user) return null;

        const valid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valid) return null;

        if (user.status === "BLOCKED" || user.status === "SUSPENDED") return null;

        await resetRateLimit(limitKey);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          status: user.status,
          musicianVerified: user.musician?.verified ?? null,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.status = user.status;
        token.musicianVerified = user.musicianVerified;
      } else if (
        token.id &&
        (token.status === undefined || token.musicianVerified === undefined)
      ) {
        const currentUser = await prisma.user.findUnique({
          where: { id: token.id },
          select: {
            id: true,
            role: true,
            status: true,
            musician: { select: { verified: true } },
          },
        });

        if (!currentUser || currentUser.status === "BLOCKED" || currentUser.status === "SUSPENDED") {
          token.id = "";
          token.role = "CLIENT";
          token.status = currentUser?.status ?? "BLOCKED";
          token.musicianVerified = null;
          return token;
        }

        token.id = currentUser.id;
        token.role = currentUser.role;
        token.status = currentUser.status;
        token.musicianVerified = currentUser.musician?.verified ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as Role;
        session.user.status = token.status;
        session.user.musicianVerified = token.musicianVerified ?? null;
      }
      session.authenticated = Boolean(session.user?.id);
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
};
