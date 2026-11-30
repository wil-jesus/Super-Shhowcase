"use client";

import Link from "next/link";
import useSWR, { mutate as mutateSWR } from "swr";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useSession } from "@/lib/use-session";

interface AdminMetrics {
  users?: {
    total?: number;
    musicians?: number;
    clients?: number;
    newLast30Days?: number;
  };
  bookings?: {
    total?: number;
    pending?: number;
    completed?: number;
    disputed?: number;
  };
  payments?: {
    totalRevenue?: number;
    releasedCount?: number;
  };
  fees?: {
    paidThisMonth?: number | string;
    pendingAmount?: number | string;
  };
  moderation?: {
    pendingVerifications?: number;
    openReports?: number;
    pendingFees?: number;
  };
}

interface AdminAccountStats {
  clients: number;
  musicians: number;
  admins: number;
  demoMusicians: number;
  realMusicians: number;
}

const fetcher = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? `Não foi possível carregar as métricas (${response.status}).`);
  }
  return response.json();
};

export default function AdminDashboard() {
  const { session, isLoading: sessionLoading, isError: sessionError } = useSession();
  const isAdmin = session?.authenticated && session.user.role === "ADMIN";
  const { data, error, isLoading, mutate } = useSWR<AdminMetrics>(
    isAdmin ? "/api/admin/metrics" : null,
    fetcher,
    { shouldRetryOnError: false },
  );
  const {
    data: accountStats,
    error: accountStatsError,
    isLoading: accountStatsLoading,
    mutate: mutateAccountStats,
  } = useSWR<AdminAccountStats>(isAdmin ? "/api/admin/stats" : null, fetcher, { shouldRetryOnError: false });
  const retryMetrics = () => void mutate();
  const retryAccountStats = () => void mutateAccountStats();

  if (sessionLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
      </div>
    );
  }

  if (sessionError || !isAdmin) {
    return (
      <div role="alert" className="space-y-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3">
        <p className="text-sm text-red-700">
          {sessionError ? "Não foi possível validar sua sessão administrativa." : "Acesso restrito à administração."}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void mutateSWR("/api/auth/me")}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <AccountStatsCard
          stats={accountStats}
          loading={accountStatsLoading}
          error={accountStatsError?.message}
          onRetry={retryAccountStats}
        />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    const message = error?.message ?? "Não foi possível carregar as métricas.";
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Painel administrativo</h1>
          <p className="text-sm text-gray-600">Visão geral da plataforma</p>
        </div>
        <AccountStatsCard
          stats={accountStats}
          loading={accountStatsLoading}
          error={accountStatsError?.message}
          onRetry={retryAccountStats}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <StatCard
            icon="💵"
            label="Receita do mês"
            value="—"
            sub="Taxas recebidas neste mês"
            error={message}
            onRetry={retryMetrics}
          />
          <StatCard
            icon="⏳"
            label="Taxas a receber"
            value="—"
            sub="Cobranças pendentes"
            error={message}
            onRetry={retryMetrics}
          />
        </div>
      </div>
    );
  }

  const metrics = data;
  const paidThisMonth = metrics.fees?.paidThisMonth;
  const pendingAmount = metrics.fees?.pendingAmount;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Painel administrativo</h1>
        <p className="text-sm text-gray-600">Visão geral da plataforma</p>
      </div>

      <AccountStatsCard
        stats={accountStats}
        loading={accountStatsLoading}
        error={accountStatsError?.message}
        onRetry={retryAccountStats}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <StatCard
          icon="💰"
          label="Receita"
          value={formatCurrency(metrics.payments?.totalRevenue ?? 0)}
          sub={`${metrics.payments?.releasedCount ?? 0} pagamentos liberados`}
        />
        <StatCard
          icon="💵"
          label="Receita do mês"
          value={paidThisMonth === undefined ? "—" : formatCurrency(paidThisMonth)}
          sub="Taxas recebidas neste mês"
          error={paidThisMonth === undefined ? "Valor da receita do mês indisponível." : undefined}
          onRetry={retryMetrics}
        />
        <StatCard
          icon="⏳"
          label="Taxas a receber"
          value={pendingAmount === undefined ? "—" : formatCurrency(pendingAmount)}
          sub={`${metrics.moderation?.pendingFees ?? 0} cobranças pendentes`}
          error={pendingAmount === undefined ? "Valor de taxas pendentes indisponível." : undefined}
          onRetry={retryMetrics}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <StatCard
          icon="👥"
          label="Usuários"
          value={metrics.users?.total ?? 0}
          sub={`${metrics.users?.newLast30Days ?? 0} novos (30d)`}
        />
        <StatCard
          icon="🎵"
          label="Músicos"
          value={metrics.users?.musicians ?? 0}
          sub={`${metrics.users?.clients ?? 0} clientes`}
        />
        <StatCard
          icon="📅"
          label="Bookings"
          value={metrics.bookings?.total ?? 0}
          sub={`${metrics.bookings?.pending ?? 0} pendentes`}
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-gray-900">Moderação</h2>
          </CardHeader>
          <CardBody className="space-y-3">
            <ModerationRow
              label="Verificações pendentes"
              count={metrics.moderation?.pendingVerifications ?? 0}
              href="/admin/verifications"
            />
            <ModerationRow
              label="Denúncias em aberto"
              count={metrics.moderation?.openReports ?? 0}
              href="/admin/reports"
            />
            <ModerationRow
              label="Taxas pendentes"
              count={metrics.moderation?.pendingFees ?? 0}
              href="/admin/fees"
            />
            <ModerationRow
              label="Bookings em disputa"
              count={metrics.bookings?.disputed ?? 0}
              href="/admin/bookings"
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-semibold text-gray-900">Resumo de bookings</h2>
          </CardHeader>
          <CardBody className="space-y-2">
            <SummaryRow label="Pendentes" count={metrics.bookings?.pending ?? 0} color="yellow" />
            <SummaryRow label="Concluídos" count={metrics.bookings?.completed ?? 0} color="green" />
            <SummaryRow label="Em disputa" count={metrics.bookings?.disputed ?? 0} color="red" />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function AccountStatsCard({
  stats,
  loading,
  error,
  onRetry,
}: {
  stats?: AdminAccountStats;
  loading: boolean;
  error?: string;
  onRetry: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-semibold text-gray-900">Contas por papel</h2>
      </CardHeader>
      <CardBody>
        {loading ? (
          <div role="status" aria-label="Carregando contagens de contas" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-16" />
            ))}
          </div>
        ) : error || !stats ? (
          <div role="alert" className="space-y-3">
            <p className="text-sm text-red-700">{error ?? "Não foi possível carregar as contagens de contas."}</p>
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
              Tentar novamente
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <AccountCount label="Clientes" value={stats.clients} />
            <AccountCount label="Músicos" value={stats.musicians} />
            <AccountCount label="Admins" value={stats.admins} />
            <AccountCount label="Músicos demo" value={stats.demoMusicians} />
            <AccountCount label="Músicos reais" value={stats.realMusicians} />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function AccountCount({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500">{label}</p>
    </div>
  );
}

function formatCurrency(value: number | string) {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function StatCard({
  icon,
  label,
  value,
  sub,
  error,
  onRetry,
}: {
  icon: string;
  label: string;
  value: string | number;
  sub: string;
  error?: string;
  onRetry?: () => void;
}) {
  return (
    <Card>
      <CardBody>
        <div className="flex items-center gap-3">
          <span className="text-2xl">{icon}</span>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-gray-900">{error ? "—" : value}</p>
            <p className="text-xs text-gray-500">{label}</p>
          </div>
        </div>
        {error ? (
          <div className="mt-2 space-y-2">
            <p role="alert" className="text-xs text-red-700">{error}</p>
            {onRetry && (
              <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
                Tentar novamente
              </Button>
            )}
          </div>
        ) : (
          <p className="mt-2 text-xs text-gray-400">{sub}</p>
        )}
      </CardBody>
    </Card>
  );
}

function ModerationRow({ label, count, href }: { label: string; count: number; href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-lg border border-gray-100 p-3 transition-colors hover:border-brand-200 hover:bg-brand-50/50"
    >
      <span className="text-sm text-gray-700">{label}</span>
      <Badge color={count > 0 ? "red" : "green"}>{count}</Badge>
    </Link>
  );
}

function SummaryRow({
  label,
  count,
  color,
}: {
  label: string;
  count: number;
  color: "yellow" | "green" | "red";
}) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-gray-500">{label}</span>
      <Badge color={color}>{count}</Badge>
    </div>
  );
}
