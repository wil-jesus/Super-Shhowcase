"use client";

import type { ChangeEvent, DragEvent, FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { diaryEntries } from "../../../content/diario";

type EventStatus = "PLANNED" | "DONE" | "CANCELED";
type ExpenseCategory = "TRANSPORT" | "FOOD" | "LODGING" | "EQUIPMENT" | "MAINTENANCE" | "OTHER";
type Period = "month" | "quarter" | "year";
type Theme = "light" | "dark";

interface Expense {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: string;
  date: string;
}

interface AgendaEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string | null;
  venueName: string | null;
  city: string;
  state: string;
  status: EventStatus;
  isPublic: boolean;
  fee: string | null;
  feeReceivedAt: string | null;
  notes: string | null;
  expenses: Expense[];
}

interface Balance {
  period: {
    type: Period;
    year: number;
    month?: number;
    quarter?: number;
    from: string;
    to: string;
  };
  revenue: string;
  costsByCategory: { category: ExpenseCategory; amount: string }[];
  expenseEvents: {
    eventId: string;
    title: string;
    date: string;
    city: string;
    state: string;
    status: EventStatus;
    amount: string;
  }[];
  totalCosts: string;
  profit: string;
  showCount: number;
  cityCount: number;
}

interface ShareState {
  enabled: boolean;
  slug: string | null;
}

interface CardState {
  fileUrl: string;
  fileType: "PNG" | "JPG" | "PDF";
  sizeBytes: number;
}

interface FinanceRow {
  id: string;
  title: string;
  date: string;
  city: string;
  state: string;
  status: EventStatus;
  fee: string | null;
  expenseTotal: string;
  inRevenuePeriod: boolean;
}

interface EventDraft {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  venueName: string;
  city: string;
  state: string;
  status: EventStatus;
  isPublic: boolean;
  fee: string;
  feeReceivedAt: string;
  notes: string;
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const eventStatusLabels: Record<EventStatus, string> = {
  PLANNED: "Planejado",
  DONE: "Realizado",
  CANCELED: "Cancelado",
};
const expenseCategoryLabels: Record<ExpenseCategory, string> = {
  TRANSPORT: "Transporte",
  FOOD: "Alimentação",
  LODGING: "Hospedagem",
  EQUIPMENT: "Equipamento",
  MAINTENANCE: "Manutenção",
  OTHER: "Outro",
};
const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const actionClass =
  "cursor-pointer rounded-lg border border-[var(--mp-border)] px-3 py-2 text-sm font-semibold text-[var(--mp-text)] transition hover:bg-[var(--mp-background)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mp-accent)] disabled:cursor-not-allowed disabled:opacity-60";
const primaryActionClass =
  "cursor-pointer rounded-lg bg-[var(--mp-accent)] px-4 py-2 text-sm font-semibold text-[var(--mp-accent-foreground)] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mp-accent)] disabled:cursor-not-allowed disabled:opacity-60";
const fieldClass =
  "mt-1 w-full px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mp-accent)]";
const labelClass = "block text-sm font-medium text-[var(--mp-text)]";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  let payload: {
    error?: string;
    issues?: { path: (string | number)[]; message: string }[];
  } | null = null;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) throw new Error("Não foi possível concluir a solicitação.");
    throw new Error("A resposta do servidor está inválida.");
  }
  if (!response.ok) {
    const issues = payload?.issues
      ?.map((issue) => `${issue.path.join(".") || "Dados"}: ${issue.message}`)
      .join("; ");
    const message = [payload?.error, issues].filter(Boolean).join(" — ");
    throw new Error(message || "Não foi possível concluir a solicitação.");
  }
  return payload as T;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function displayDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");
}

function money(value: string | number | null | undefined) {
  return currency.format(Number(value ?? 0));
}

function getPeriodRange(period: Period, year: number, month: number, quarter: number) {
  const firstMonth = period === "year" ? 0 : period === "quarter" ? (quarter - 1) * 3 : month - 1;
  const monthCount = period === "year" ? 12 : period === "quarter" ? 3 : 1;
  const from = new Date(Date.UTC(year, firstMonth, 1));
  const next = new Date(Date.UTC(year, firstMonth + monthCount, 1));
  const to = new Date(next.getTime() - 24 * 60 * 60 * 1000);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

function newEventDraft(date = dateKey(new Date())): EventDraft {
  return {
    title: "",
    date,
    startTime: "20:00",
    endTime: "",
    venueName: "",
    city: "",
    state: "",
    status: "PLANNED",
    isPublic: false,
    fee: "",
    feeReceivedAt: "",
    notes: "",
  };
}

function eventDraftFrom(event: AgendaEvent): EventDraft {
  return {
    title: event.title,
    date: event.date.slice(0, 10),
    startTime: event.startTime,
    endTime: event.endTime ?? "",
    venueName: event.venueName ?? "",
    city: event.city,
    state: event.state,
    status: event.status,
    isPublic: event.isPublic,
    fee: event.fee ?? "",
    feeReceivedAt: event.feeReceivedAt?.slice(0, 10) ?? "",
    notes: event.notes ?? "",
  };
}

function ErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--mp-danger)] bg-[var(--mp-danger-surface)] p-4 text-sm text-[var(--mp-danger)]"
    >
      <p>{message}</p>
      <button type="button" className={actionClass} onClick={onRetry}>
        Tentar novamente
      </button>
    </div>
  );
}

function StatusBadge({ status }: { status: EventStatus }) {
  const className =
    status === "DONE"
      ? "mp-status--done"
      : status === "CANCELED"
        ? "mp-status--canceled"
        : "mp-status--planned";
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${className}`}
    >
      {eventStatusLabels[status]}
    </span>
  );
}

export function MeuPalco() {
  const [theme, setTheme] = useState<Theme>("dark");
  const [themeReady, setThemeReady] = useState(false);
  const [themeError, setThemeError] = useState("");
  const [activeTab, setActiveTab] = useState<"agenda" | "caixa" | "divulgacao">("agenda");
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  const [agendaLoading, setAgendaLoading] = useState(false);
  const [agendaError, setAgendaError] = useState("");
  const [agendaMode, setAgendaMode] = useState<"month" | "list">("month");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventDraft, setEventDraft] = useState<EventDraft>(() => newEventDraft());
  const [expenseDescription, setExpenseDescription] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>("TRANSPORT");
  const [expenseDate, setExpenseDate] = useState(() => dateKey(new Date()));
  const [eventError, setEventError] = useState("");
  const [eventBusy, setEventBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [financePeriod, setFinancePeriod] = useState<Period>("month");
  const [financeYear, setFinanceYear] = useState(new Date().getFullYear());
  const [financeMonth, setFinanceMonth] = useState(new Date().getMonth() + 1);
  const [financeQuarter, setFinanceQuarter] = useState(Math.floor(new Date().getMonth() / 3) + 1);
  const [financeCity, setFinanceCity] = useState("");
  const [balance, setBalance] = useState<Balance | null>(null);
  const [financeEvents, setFinanceEvents] = useState<AgendaEvent[]>([]);
  const [financeLoading, setFinanceLoading] = useState(false);
  const [financeError, setFinanceError] = useState("");
  const [share, setShare] = useState<ShareState>({ enabled: false, slug: null });
  const [card, setCard] = useState<CardState | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareError, setShareError] = useState("");
  const [shareFeedback, setShareFeedback] = useState("");
  const [cardBusy, setCardBusy] = useState(false);
  const [draggingCard, setDraggingCard] = useState(false);
  const [origin, setOrigin] = useState("");

  const monthFrom = dateKey(new Date(month.getFullYear(), month.getMonth(), 1));
  const monthTo = dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  const financeRange = useMemo(
    () => getPeriodRange(financePeriod, financeYear, financeMonth, financeQuarter),
    [financePeriod, financeYear, financeMonth, financeQuarter]
  );
  const publicUrl = share.slug && origin ? `${origin}/agenda/${share.slug}` : "";

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem("meu-palco-theme");
    } catch {
      setThemeError("Não foi possível ler a preferência de tema deste navegador.");
    }
    const preferred = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    setTheme(stored === "light" || stored === "dark" ? stored : preferred);
    setOrigin(window.location.origin);
    setThemeReady(true);
  }, []);

  const loadEvents = useCallback(async () => {
    setAgendaLoading(true);
    setAgendaError("");
    try {
      const query = new URLSearchParams({ from: monthFrom, to: monthTo, pageSize: "100" });
      const result = await requestJson<{ data: AgendaEvent[] }>(`/api/agenda/events?${query}`);
      setEvents(result.data);
    } catch (error) {
      setAgendaError(
        error instanceof Error ? error.message : "Não foi possível carregar a agenda."
      );
    } finally {
      setAgendaLoading(false);
    }
  }, [monthFrom, monthTo]);

  const loadFinance = useCallback(async () => {
    setFinanceLoading(true);
    setFinanceError("");
    try {
      const balanceQuery = new URLSearchParams({
        period: financePeriod,
        year: String(financeYear),
        ...(financePeriod === "month" ? { month: String(financeMonth) } : {}),
        ...(financePeriod === "quarter" ? { quarter: String(financeQuarter) } : {}),
        ...(financeCity.trim() ? { city: financeCity.trim() } : {}),
      });
      const eventQuery = new URLSearchParams({
        from: financeRange.from,
        to: financeRange.to,
        pageSize: "100",
        ...(financeCity.trim() ? { city: financeCity.trim() } : {}),
      });
      const [nextBalance, eventResult] = await Promise.all([
        requestJson<Balance>(`/api/agenda/balance?${balanceQuery}`),
        requestJson<{ data: AgendaEvent[] }>(`/api/agenda/events?${eventQuery}`),
      ]);
      setBalance(nextBalance);
      setFinanceEvents(eventResult.data);
    } catch (error) {
      setFinanceError(
        error instanceof Error ? error.message : "Não foi possível carregar o caixa."
      );
    } finally {
      setFinanceLoading(false);
    }
  }, [financePeriod, financeYear, financeMonth, financeQuarter, financeCity, financeRange]);

  const loadShare = useCallback(async () => {
    setShareLoading(true);
    setShareError("");
    try {
      const [shareResult, cardResult] = await Promise.all([
        requestJson<ShareState>("/api/agenda/share"),
        requestJson<{ card: CardState | null }>("/api/agenda/card"),
      ]);
      setShare(shareResult);
      setCard(cardResult.card);
    } catch (error) {
      setShareError(
        error instanceof Error ? error.message : "Não foi possível carregar a divulgação."
      );
    } finally {
      setShareLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    if (activeTab === "caixa") void loadFinance();
  }, [activeTab, loadFinance]);

  useEffect(() => {
    if (activeTab === "divulgacao") void loadShare();
  }, [activeTab, loadShare]);

  const calendarDays = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const numberOfDays = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const total = Math.ceil((offset + numberOfDays) / 7) * 7;
    return Array.from({ length: total }, (_, index) => {
      const dayNumber = index - offset + 1;
      return dayNumber < 1 || dayNumber > numberOfDays
        ? null
        : new Date(month.getFullYear(), month.getMonth(), dayNumber);
    });
  }, [month]);
  const eventDays = useMemo(
    () =>
      new Set(
        events
          .filter((event) => event.status !== "CANCELED")
          .map((event) => event.date.slice(0, 10))
      ),
    [events]
  );
  const todayKey = dateKey(new Date());

  function openNewEvent(date: string) {
    setEditingEventId(null);
    setEventDraft(newEventDraft(date));
    setEventError("");
    setDialogOpen(true);
  }

  function openExistingEvent(event: AgendaEvent) {
    setEditingEventId(event.id);
    setEventDraft(eventDraftFrom(event));
    setEventError("");
    setDialogOpen(true);
  }

  async function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEventBusy(true);
    setEventError("");
    const payload = {
      ...eventDraft,
      state: eventDraft.state.toUpperCase(),
      endTime: eventDraft.endTime || null,
      venueName: eventDraft.venueName || null,
      fee: eventDraft.fee || null,
      feeReceivedAt: eventDraft.feeReceivedAt || null,
      notes: eventDraft.notes || null,
    };
    try {
      await requestJson(
        editingEventId ? `/api/agenda/events/${editingEventId}` : "/api/agenda/events",
        {
          method: editingEventId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      setDialogOpen(false);
      setFeedback(editingEventId ? "Evento atualizado." : "Evento adicionado à agenda.");
      await loadEvents();
    } catch (error) {
      setEventError(error instanceof Error ? error.message : "Não foi possível salvar o evento.");
    } finally {
      setEventBusy(false);
    }
  }

  async function deleteEvent() {
    if (!editingEventId || !window.confirm("Excluir este evento e seus custos?")) return;
    setEventBusy(true);
    setEventError("");
    try {
      await requestJson(`/api/agenda/events/${editingEventId}`, { method: "DELETE" });
      setDialogOpen(false);
      setFeedback("Evento excluído.");
      await loadEvents();
    } catch (error) {
      setEventError(error instanceof Error ? error.message : "Não foi possível excluir o evento.");
    } finally {
      setEventBusy(false);
    }
  }

  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingEventId) return;
    setEventBusy(true);
    setEventError("");
    try {
      await requestJson(`/api/agenda/events/${editingEventId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: expenseCategory,
          description: expenseDescription,
          amount: expenseAmount,
          date: expenseDate,
        }),
      });
      setExpenseDescription("");
      setExpenseAmount("");
      await Promise.all([loadEvents(), loadFinance()]);
      const updated = await requestJson<{ event: AgendaEvent }>(
        `/api/agenda/events/${editingEventId}`
      );
      setEventDraft(eventDraftFrom(updated.event));
    } catch (error) {
      setEventError(
        error instanceof Error ? error.message : "Não foi possível registrar a despesa."
      );
    } finally {
      setEventBusy(false);
    }
  }

  async function deleteExpense(expenseId: string) {
    if (!editingEventId) return;
    setEventBusy(true);
    setEventError("");
    try {
      await requestJson(`/api/agenda/events/${editingEventId}/expenses`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expenseId }),
      });
      const updated = await requestJson<{ event: AgendaEvent }>(
        `/api/agenda/events/${editingEventId}`
      );
      setEventDraft(eventDraftFrom(updated.event));
      await Promise.all([loadEvents(), loadFinance()]);
    } catch (error) {
      setEventError(error instanceof Error ? error.message : "Não foi possível remover a despesa.");
    } finally {
      setEventBusy(false);
    }
  }

  function changeTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setThemeError("");
    try {
      window.localStorage.setItem("meu-palco-theme", next);
    } catch {
      setThemeError("Não foi possível salvar a preferência de tema neste navegador.");
    }
  }

  async function updateShare(enabled: boolean) {
    setShareLoading(true);
    setShareError("");
    setShareFeedback("");
    try {
      const result = await requestJson<{ share: ShareState }>("/api/agenda/share", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      setShare(result.share);
      setShareFeedback(enabled ? "Link público ativado." : "Link público desativado.");
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "Não foi possível atualizar o link.");
    } finally {
      setShareLoading(false);
    }
  }

  async function copyPublicLink() {
    if (!publicUrl) return;
    setShareError("");
    try {
      await navigator.clipboard.writeText(publicUrl);
      setShareFeedback("Link copiado.");
    } catch {
      setShareError("Não foi possível copiar o link. Selecione e copie o endereço manualmente.");
    }
  }

  async function shareToInstagram() {
    if (!publicUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Minha agenda de shows",
          text: "Confira minha agenda de apresentações.",
          url: publicUrl,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyPublicLink();
  }

  async function uploadCard(file: File | undefined) {
    if (!file) return;
    setCardBusy(true);
    setShareError("");
    setShareFeedback("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const result = await requestJson<{ card: CardState }>("/api/agenda/card", {
        method: "POST",
        body: formData,
      });
      setCard(result.card);
      setShareFeedback("Cartão digital atualizado.");
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "Não foi possível enviar o cartão.");
    } finally {
      setCardBusy(false);
    }
  }

  async function removeCard() {
    setCardBusy(true);
    setShareError("");
    try {
      await requestJson("/api/agenda/card", { method: "DELETE" });
      setCard(null);
      setShareFeedback("Cartão digital removido.");
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "Não foi possível remover o cartão.");
    } finally {
      setCardBusy(false);
    }
  }

  function onCardDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDraggingCard(false);
    void uploadCard(event.dataTransfer.files[0]);
  }

  function onCardInput(event: ChangeEvent<HTMLInputElement>) {
    void uploadCard(event.target.files?.[0]);
    event.target.value = "";
  }

  const sortedEvents = useMemo(
    () =>
      [...events].sort(
        (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
      ),
    [events]
  );
  const financeRows = useMemo(() => {
    const rows = new Map<string, FinanceRow>();
    for (const event of financeEvents) {
      rows.set(event.id, {
        id: event.id,
        title: event.title,
        date: event.date,
        city: event.city,
        state: event.state,
        status: event.status,
        fee: event.fee,
        expenseTotal: "0.00",
        inRevenuePeriod: true,
      });
    }
    for (const expenseEvent of balance?.expenseEvents ?? []) {
      const row = rows.get(expenseEvent.eventId);
      if (row) {
        row.expenseTotal = expenseEvent.amount;
      } else {
        rows.set(expenseEvent.eventId, {
          id: expenseEvent.eventId,
          title: expenseEvent.title,
          date: expenseEvent.date,
          city: expenseEvent.city,
          state: expenseEvent.state,
          status: expenseEvent.status,
          fee: null,
          expenseTotal: expenseEvent.amount,
          inRevenuePeriod: false,
        });
      }
    }
    return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [balance, financeEvents]);

  return (
    <main
      className="meu-palco-theme -mx-4 -my-8 min-h-[calc(100vh-3rem)] px-4 py-6 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
      data-theme={theme}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--mp-muted)]">
              Showcase · carreira independente
            </p>
            <h1 className="mt-1 text-3xl font-bold text-[var(--mp-text)]">Meu Palco</h1>
            <p className="mt-1 max-w-2xl text-sm text-[var(--mp-muted)]">
              Organize seus shows, acompanhe seu caixa e compartilhe sua agenda.
            </p>
          </div>
          <button
            type="button"
            className={actionClass}
            onClick={changeTheme}
            aria-label={`Ativar tema ${theme === "dark" ? "claro" : "escuro"}`}
            aria-pressed={theme === "light"}
            disabled={!themeReady}
          >
            {theme === "dark" ? "Tema claro" : "Tema escuro"}
          </button>
        </header>

        {themeError && (
          <p role="alert" className="text-sm text-[var(--mp-danger)]">
            {themeError}
          </p>
        )}

        <section
          aria-label="Diário da Showcase"
          className="rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-[var(--mp-text)]">Diário da Showcase</h2>
            <a
              href="/meu-palco"
              className="text-sm font-semibold text-[var(--mp-accent)] underline"
            >
              Ver novidades
            </a>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {diaryEntries.map((entry) => (
              <article key={entry.id} className="rounded-xl border border-[var(--mp-border)] p-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-[var(--mp-text)]">{entry.title}</h3>
                  <span className="shrink-0 rounded-full border border-[var(--mp-border)] px-2 py-1 text-xs text-[var(--mp-muted)]">
                    {entry.status}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-[var(--mp-muted)]">{entry.text}</p>
              </article>
            ))}
          </div>
        </section>

        <div
          role="tablist"
          aria-label="Meu Palco"
          className="flex flex-wrap gap-2 border-b border-[var(--mp-border)] pb-3"
        >
          {(
            [
              ["agenda", "Agenda"],
              ["caixa", "Caixa"],
              ["divulgacao", "Divulgação"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mp-accent)] ${
                activeTab === id
                  ? "bg-[var(--mp-accent)] text-[var(--mp-accent-foreground)]"
                  : "text-[var(--mp-muted)] hover:bg-[var(--mp-surface)]"
              }`}
              onClick={() => {
                setActiveTab(id);
                setFeedback("");
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {feedback && (
          <p
            role="status"
            className="rounded-lg border border-[var(--mp-success)] bg-[var(--mp-success-surface)] p-3 text-sm text-[var(--mp-success)]"
          >
            {feedback}
          </p>
        )}

        {activeTab === "agenda" && (
          <section role="tabpanel" aria-label="Agenda" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={actionClass}
                  aria-label="Mês anterior"
                  onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                >
                  ←
                </button>
                <h2 className="min-w-40 text-center text-lg font-bold capitalize text-[var(--mp-text)]">
                  {month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
                </h2>
                <button
                  type="button"
                  className={actionClass}
                  aria-label="Próximo mês"
                  onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                >
                  →
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-pressed={agendaMode === "month"}
                  className={actionClass}
                  onClick={() => setAgendaMode("month")}
                >
                  Mês
                </button>
                <button
                  type="button"
                  aria-pressed={agendaMode === "list"}
                  className={actionClass}
                  onClick={() => setAgendaMode("list")}
                >
                  Lista
                </button>
                <button
                  type="button"
                  className={primaryActionClass}
                  onClick={() => openNewEvent(dateKey(new Date()))}
                >
                  + Novo show
                </button>
              </div>
            </div>

            {agendaError ? (
              <ErrorNotice message={agendaError} onRetry={() => void loadEvents()} />
            ) : agendaLoading ? (
              <p
                role="status"
                className="rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-6 text-center text-[var(--mp-muted)]"
              >
                Carregando agenda...
              </p>
            ) : agendaMode === "month" ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)]">
                {events.length === 0 && (
                  <p className="border-b border-[var(--mp-border)] p-3 text-sm text-[var(--mp-muted)]">
                    Sua agenda está vazia neste mês. Clique em um dia para adicionar um show.
                  </p>
                )}
                <div className="grid grid-cols-7 border-b border-[var(--mp-border)]">
                  {weekdays.map((weekday) => (
                    <p
                      key={weekday}
                      className="p-2 text-center text-xs font-semibold text-[var(--mp-muted)] sm:p-3"
                    >
                      {weekday}
                    </p>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {calendarDays.map((day, index) => {
                    if (!day) {
                      return (
                        <div
                          key={`empty-${index}`}
                          className="min-h-24 border-b border-r border-[var(--mp-border)] bg-[var(--mp-background)]/50 sm:min-h-32"
                        />
                      );
                    }
                    const key = dateKey(day);
                    const hasShow = eventDays.has(key);
                    const isPast = key < todayKey;
                    const dayEvents = sortedEvents.filter(
                      (event) => event.date.slice(0, 10) === key
                    );
                    return (
                      <div
                        key={key}
                        className="min-h-24 border-b border-r border-[var(--mp-border)] p-1.5 sm:min-h-32 sm:p-2"
                      >
                        <button
                          type="button"
                          className={`relative mb-1 flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold text-[var(--mp-text)] transition duration-100 active:scale-95 active:translate-y-px hover:bg-[var(--mp-background)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mp-accent)] ${
                            hasShow
                              ? `bg-[var(--mp-accent-soft)] ring-2 ring-[var(--mp-accent)] ${
                                  isPast ? "opacity-70" : ""
                                }`
                              : ""
                          }`}
                          aria-label={`Criar evento em ${displayDate(key)}${
                            hasShow ? ", Dia com show" : ""
                          }`}
                          onClick={() => openNewEvent(key)}
                        >
                          {day.getDate()}
                          {hasShow && (
                            <>
                              <span
                                aria-hidden="true"
                                className="absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[var(--mp-accent)]"
                              />
                              <span className="sr-only">Dia com show</span>
                            </>
                          )}
                        </button>
                        <div className="space-y-1">
                          {dayEvents.slice(0, 2).map((event) => (
                            <button
                              key={event.id}
                              type="button"
                              className={`block w-full truncate rounded-md border px-1.5 py-1 text-left text-[11px] font-medium ${event.status === "DONE" ? "mp-status--done" : event.status === "CANCELED" ? "mp-status--canceled" : "mp-status--planned"}`}
                              onClick={() => openExistingEvent(event)}
                              aria-label={`${event.title}, ${eventStatusLabels[event.status]}`}
                            >
                              {event.startTime} · {event.title}
                              <span className="block text-[9px] font-semibold">
                                {eventStatusLabels[event.status]}
                              </span>
                            </button>
                          ))}
                          {dayEvents.length > 2 && (
                            <p className="text-[11px] text-[var(--mp-muted)]">
                              +{dayEvents.length - 2} shows
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : sortedEvents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--mp-border)] bg-[var(--mp-surface)] p-8 text-center">
                <h3 className="font-semibold text-[var(--mp-text)]">
                  Sua agenda está vazia neste mês
                </h3>
                <p className="mt-1 text-sm text-[var(--mp-muted)]">
                  Clique em um dia ou adicione um show para começar a organizar sua rotina.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {sortedEvents.map((event) => (
                  <li key={event.id}>
                    <button
                      type="button"
                      onClick={() => openExistingEvent(event)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-4 text-left hover:bg-[var(--mp-background)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mp-accent)]"
                    >
                      <span>
                        <span className="block font-semibold text-[var(--mp-text)]">
                          {event.title}
                        </span>
                        <span className="mt-1 block text-sm text-[var(--mp-muted)]">
                          {displayDate(event.date)} · {event.startTime} · {event.city}/{event.state}
                        </span>
                      </span>
                      <StatusBadge status={event.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeTab === "caixa" && (
          <section role="tabpanel" aria-label="Caixa" className="space-y-5">
            <div className="grid gap-3 rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className={labelClass}>
                Período
                <select
                  className={fieldClass}
                  value={financePeriod}
                  onChange={(event) => setFinancePeriod(event.target.value as Period)}
                >
                  <option value="month">Mensal</option>
                  <option value="quarter">Trimestral</option>
                  <option value="year">Anual</option>
                </select>
              </label>
              <label className={labelClass}>
                Ano
                <input
                  className={fieldClass}
                  type="number"
                  min="2000"
                  max="9999"
                  value={financeYear}
                  onChange={(event) => setFinanceYear(Number(event.target.value))}
                />
              </label>
              {financePeriod === "month" ? (
                <label className={labelClass}>
                  Mês
                  <select
                    className={fieldClass}
                    value={financeMonth}
                    onChange={(event) => setFinanceMonth(Number(event.target.value))}
                  >
                    {Array.from({ length: 12 }, (_, index) => (
                      <option key={index + 1} value={index + 1}>
                        {new Date(2026, index, 1).toLocaleDateString("pt-BR", { month: "long" })}
                      </option>
                    ))}
                  </select>
                </label>
              ) : financePeriod === "quarter" ? (
                <label className={labelClass}>
                  Trimestre
                  <select
                    className={fieldClass}
                    value={financeQuarter}
                    onChange={(event) => setFinanceQuarter(Number(event.target.value))}
                  >
                    {[1, 2, 3, 4].map((quarter) => (
                      <option key={quarter} value={quarter}>
                        T{quarter}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="self-end pb-2 text-sm text-[var(--mp-muted)]">Ano completo</div>
              )}
              <label className={labelClass}>
                Cidade
                <input
                  className={fieldClass}
                  value={financeCity}
                  maxLength={100}
                  onChange={(event) => setFinanceCity(event.target.value)}
                  placeholder="Todas as cidades"
                />
              </label>
            </div>

            {financeError ? (
              <ErrorNotice message={financeError} onRetry={() => void loadFinance()} />
            ) : financeLoading || !balance ? (
              <p
                role="status"
                className="rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-6 text-center text-[var(--mp-muted)]"
              >
                Carregando caixa...
              </p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Receita", balance.revenue],
                    ["Custos", balance.totalCosts],
                    ["Lucro", balance.profit],
                    ["Shows realizados", String(balance.showCount)],
                  ].map(([label, value]) => (
                    <article
                      key={label}
                      className="rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-4"
                    >
                      <p className="text-sm text-[var(--mp-muted)]">{label}</p>
                      <p className="mt-1 text-2xl font-bold text-[var(--mp-text)]">
                        {label === "Shows realizados" ? value : money(value)}
                      </p>
                    </article>
                  ))}
                </div>
                <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
                  <article className="rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-4">
                    <h2 className="font-semibold text-[var(--mp-text)]">Custos por categoria</h2>
                    <ul className="mt-4 space-y-3">
                      {balance.costsByCategory.map((row) => {
                        const max = Math.max(
                          0,
                          ...balance.costsByCategory.map((item) => Number(item.amount))
                        );
                        const width = max > 0 ? (Number(row.amount) / max) * 100 : 0;
                        return (
                          <li key={row.category}>
                            <div className="flex justify-between gap-2 text-sm">
                              <span className="text-[var(--mp-text)]">
                                {expenseCategoryLabels[row.category]}
                              </span>
                              <span className="text-[var(--mp-muted)]">{money(row.amount)}</span>
                            </div>
                            <div className="mt-1 h-2 rounded-full bg-[var(--mp-background)]">
                              <div
                                className="h-full rounded-full bg-[var(--mp-accent)]"
                                style={{ width: `${width}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-4 text-sm text-[var(--mp-muted)]">
                      {balance.showCount} shows realizados em {balance.cityCount}{" "}
                      {balance.cityCount === 1 ? "cidade" : "cidades"}.
                    </p>
                  </article>
                  <article className="overflow-hidden rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)]">
                    <div className="border-b border-[var(--mp-border)] p-4">
                      <h2 className="font-semibold text-[var(--mp-text)]">
                        Shows e custos lançados no período
                      </h2>
                      <p className="mt-1 text-xs text-[var(--mp-muted)]">
                        {displayDate(financeRange.from)} a {displayDate(financeRange.to)}
                      </p>
                    </div>
                    {financeRows.length === 0 ? (
                      <p className="p-5 text-sm text-[var(--mp-muted)]">
                        Nenhum evento encontrado para estes filtros.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-left text-sm">
                          <thead>
                            <tr className="text-[var(--mp-muted)]">
                              <th className="p-3 font-medium">Show</th>
                              <th className="p-3 font-medium">Status</th>
                              <th className="p-3 text-right font-medium">Cachê</th>
                              <th className="p-3 text-right font-medium">Custos</th>
                            </tr>
                          </thead>
                          <tbody>
                            {financeRows.map((row) => (
                              <tr key={row.id} className="border-t border-[var(--mp-border)]">
                                <td className="p-3">
                                  <span className="block font-medium text-[var(--mp-text)]">
                                    {row.title}
                                  </span>
                                  <span className="text-xs text-[var(--mp-muted)]">
                                    {displayDate(row.date)} · {row.city}/{row.state}
                                    {!row.inRevenuePeriod ? " · custo no período" : ""}
                                  </span>
                                </td>
                                <td className="p-3">
                                  <StatusBadge status={row.status} />
                                </td>
                                <td className="p-3 text-right text-[var(--mp-text)]">
                                  {row.inRevenuePeriod && row.status === "DONE"
                                    ? money(row.fee)
                                    : "—"}
                                </td>
                                <td className="p-3 text-right text-[var(--mp-text)]">
                                  {money(row.expenseTotal)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t border-[var(--mp-border)] font-semibold text-[var(--mp-text)]">
                              <td className="p-3" colSpan={2}>
                                Totais
                              </td>
                              <td className="p-3 text-right">{money(balance.revenue)}</td>
                              <td className="p-3 text-right">{money(balance.totalCosts)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}
                  </article>
                </div>
              </>
            )}
          </section>
        )}

        {activeTab === "divulgacao" && (
          <section role="tabpanel" aria-label="Divulgação" className="grid gap-5 lg:grid-cols-2">
            {shareError && (
              <div className="lg:col-span-2">
                <ErrorNotice message={shareError} onRetry={() => void loadShare()} />
              </div>
            )}
            {shareFeedback && (
              <p
                role="status"
                className="lg:col-span-2 rounded-lg border border-[var(--mp-success)] bg-[var(--mp-success-surface)] p-3 text-sm text-[var(--mp-success)]"
              >
                {shareFeedback}
              </p>
            )}
            <article className="space-y-4 rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-5">
              <div>
                <h2 className="text-xl font-bold text-[var(--mp-text)]">Agenda pública</h2>
                <p className="mt-1 text-sm text-[var(--mp-muted)]">
                  Compartilhe suas apresentações públicas. Cachês, custos e informações de
                  contratação não aparecem no link.
                </p>
              </div>
              {shareLoading ? (
                <p role="status" className="text-sm text-[var(--mp-muted)]">
                  Carregando divulgação...
                </p>
              ) : (
                <>
                  <label className={labelClass}>
                    Link público
                    <input
                      className={fieldClass}
                      readOnly
                      value={publicUrl}
                      placeholder="Ative o link para gerar um endereço"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={actionClass}
                      onClick={() => void copyPublicLink()}
                      disabled={!publicUrl}
                    >
                      Copiar link
                    </button>
                    <button
                      type="button"
                      className={primaryActionClass}
                      onClick={() => void updateShare(!share.enabled)}
                    >
                      {share.enabled ? "Desativar link" : "Ativar link"}
                    </button>
                  </div>
                  {share.enabled && publicUrl && (
                    <div className="flex flex-wrap gap-2 border-t border-[var(--mp-border)] pt-4">
                      <a
                        className={actionClass}
                        href={`mailto:?subject=${encodeURIComponent("Minha agenda de shows")}&body=${encodeURIComponent(`Confira minha agenda: ${publicUrl}`)}`}
                      >
                        E-mail
                      </a>
                      <a
                        className={actionClass}
                        href={`https://wa.me/?text=${encodeURIComponent(`Confira minha agenda de shows: ${publicUrl}`)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        WhatsApp
                      </a>
                      <button
                        type="button"
                        className={actionClass}
                        onClick={() => void shareToInstagram()}
                      >
                        Instagram
                      </button>
                    </div>
                  )}
                  {share.enabled && !events.some((event) => event.isPublic) && (
                    <p className="rounded-lg border border-[var(--mp-border)] p-3 text-sm text-[var(--mp-muted)]">
                      O link está ativo, mas ainda não há eventos marcados para aparecer nele.
                    </p>
                  )}
                </>
              )}
            </article>

            <article className="space-y-4 rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-5">
              <div>
                <h2 className="text-xl font-bold text-[var(--mp-text)]">Cartão digital</h2>
                <p className="mt-1 text-sm text-[var(--mp-muted)]">
                  Envie um PNG, JPG ou PDF de até 10 MiB. O arquivo também fica disponível no link
                  público ativo.
                </p>
              </div>
              {card && (
                <div className="rounded-xl border border-[var(--mp-border)] p-3">
                  {card.fileType === "PDF" ? (
                    <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                      <object
                        data={card.fileUrl}
                        type="application/pdf"
                        aria-label="Prévia do cartão digital em PDF"
                        className="h-64 w-full rounded-lg"
                      >
                        <p className="text-sm text-[var(--mp-muted)]">
                          A prévia não está disponível neste navegador.
                        </p>
                      </object>
                      <span aria-hidden="true" className="text-4xl">
                        PDF
                      </span>
                      <a
                        className="font-semibold text-[var(--mp-accent)] underline"
                        href={card.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Abrir cartão digital
                      </a>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={card.fileUrl}
                      alt="Prévia do cartão digital"
                      className="mx-auto max-h-64 max-w-full rounded-lg object-contain"
                    />
                  )}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[var(--mp-muted)]">
                      {card.fileType} · {(card.sizeBytes / (1024 * 1024)).toFixed(2)} MiB
                    </span>
                    <div className="flex gap-2">
                      <a className={actionClass} href={card.fileUrl} download>
                        Baixar
                      </a>
                      <button
                        type="button"
                        className={actionClass}
                        onClick={() => void removeCard()}
                        disabled={cardBusy}
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {!card && !shareLoading && (
                <p className="rounded-lg border border-dashed border-[var(--mp-border)] p-3 text-sm text-[var(--mp-muted)]">
                  Nenhum cartão enviado ainda. Você poderá substituí-lo quando quiser.
                </p>
              )}
              <label
                htmlFor="meu-palco-card-file"
                data-dragging={draggingCard}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDraggingCard(true);
                }}
                onDragLeave={() => setDraggingCard(false)}
                onDrop={onCardDrop}
                className="block cursor-pointer rounded-xl border-2 border-dashed border-[var(--mp-border)] bg-[var(--mp-background)] p-6 text-center transition hover:border-[var(--mp-accent)] focus-within:outline focus-within:outline-2 focus-within:outline-[var(--mp-accent)]"
              >
                <input
                  id="meu-palco-card-file"
                  className="sr-only"
                  type="file"
                  accept="image/png,image/jpeg,application/pdf"
                  onChange={onCardInput}
                  disabled={cardBusy}
                />
                <span className="block font-semibold text-[var(--mp-text)]">
                  {cardBusy ? "Enviando..." : "Arraste seu cartão ou clique para escolher"}
                </span>
                <span className="mt-1 block text-xs text-[var(--mp-muted)]">
                  O formato é conferido no servidor.
                </span>
              </label>
            </article>
          </section>
        )}
      </div>

      {dialogOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-6">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-dialog-title"
            className="my-auto max-h-[95vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="event-dialog-title" className="text-xl font-bold text-[var(--mp-text)]">
                  {editingEventId ? "Detalhes do show" : "Adicionar show"}
                </h2>
                {editingEventId && (
                  <div className="mt-2">
                    <StatusBadge status={eventDraft.status} />
                  </div>
                )}
              </div>
              <button
                type="button"
                className={actionClass}
                onClick={() => setDialogOpen(false)}
                aria-label="Fechar"
              >
                Fechar
              </button>
            </div>
            {eventError && (
              <p
                role="alert"
                className="mb-3 rounded-lg bg-[var(--mp-danger-surface)] p-3 text-sm text-[var(--mp-danger)]"
              >
                {eventError}
              </p>
            )}
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={saveEvent}>
              <label className={`${labelClass} sm:col-span-2`}>
                Nome do show
                <input
                  className={fieldClass}
                  value={eventDraft.title}
                  onChange={(event) => setEventDraft({ ...eventDraft, title: event.target.value })}
                  required
                  maxLength={120}
                />
              </label>
              <label className={labelClass}>
                Data
                <input
                  className={fieldClass}
                  type="date"
                  value={eventDraft.date}
                  onChange={(event) => setEventDraft({ ...eventDraft, date: event.target.value })}
                  required
                />
              </label>
              <label className={labelClass}>
                Início
                <input
                  className={fieldClass}
                  type="time"
                  value={eventDraft.startTime}
                  onChange={(event) =>
                    setEventDraft({ ...eventDraft, startTime: event.target.value })
                  }
                  required
                />
              </label>
              <label className={labelClass}>
                Término (opcional)
                <input
                  className={fieldClass}
                  type="time"
                  value={eventDraft.endTime}
                  onChange={(event) =>
                    setEventDraft({ ...eventDraft, endTime: event.target.value })
                  }
                />
              </label>
              <label className={labelClass}>
                Espaço (opcional)
                <input
                  className={fieldClass}
                  value={eventDraft.venueName}
                  onChange={(event) =>
                    setEventDraft({ ...eventDraft, venueName: event.target.value })
                  }
                  maxLength={160}
                />
              </label>
              <label className={labelClass}>
                Cidade
                <input
                  className={fieldClass}
                  value={eventDraft.city}
                  onChange={(event) => setEventDraft({ ...eventDraft, city: event.target.value })}
                  required
                  maxLength={100}
                />
              </label>
              <label className={labelClass}>
                Estado (UF)
                <input
                  className={fieldClass}
                  value={eventDraft.state}
                  onChange={(event) =>
                    setEventDraft({
                      ...eventDraft,
                      state: event.target.value.toUpperCase().slice(0, 2),
                    })
                  }
                  required
                  minLength={2}
                  maxLength={2}
                  pattern="[A-Za-z]{2}"
                />
              </label>
              <label className={labelClass}>
                Status
                <select
                  className={fieldClass}
                  value={eventDraft.status}
                  onChange={(event) =>
                    setEventDraft({ ...eventDraft, status: event.target.value as EventStatus })
                  }
                >
                  <option value="PLANNED">Planejado</option>
                  <option value="DONE">Realizado</option>
                  <option value="CANCELED">Cancelado</option>
                </select>
              </label>
              <label className={labelClass}>
                Cachê (R$)
                <input
                  className={fieldClass}
                  type="number"
                  min="0"
                  max="9999999999.99"
                  step="0.01"
                  value={eventDraft.fee}
                  onChange={(event) => setEventDraft({ ...eventDraft, fee: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                Recebido em
                <input
                  className={fieldClass}
                  type="date"
                  value={eventDraft.feeReceivedAt}
                  onChange={(event) =>
                    setEventDraft({ ...eventDraft, feeReceivedAt: event.target.value })
                  }
                />
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-[var(--mp-text)] sm:col-span-2">
                <input
                  type="checkbox"
                  checked={eventDraft.isPublic}
                  onChange={(event) =>
                    setEventDraft({ ...eventDraft, isPublic: event.target.checked })
                  }
                />
                Mostrar no meu link público
              </label>
              <label className={`${labelClass} sm:col-span-2`}>
                Anotações privadas
                <textarea
                  className={fieldClass}
                  rows={3}
                  value={eventDraft.notes}
                  onChange={(event) => setEventDraft({ ...eventDraft, notes: event.target.value })}
                  maxLength={2000}
                />
              </label>
              <div className="flex flex-wrap justify-between gap-2 sm:col-span-2">
                <div>
                  {editingEventId && (
                    <button
                      type="button"
                      className={actionClass}
                      onClick={() => void deleteEvent()}
                      disabled={eventBusy}
                    >
                      Excluir show
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={actionClass}
                    onClick={() => setDialogOpen(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className={primaryActionClass} disabled={eventBusy}>
                    {eventBusy ? "Salvando..." : "Salvar show"}
                  </button>
                </div>
              </div>
            </form>

            {editingEventId && (
              <section className="mt-6 border-t border-[var(--mp-border)] pt-5">
                <h3 className="font-semibold text-[var(--mp-text)]">Custos do show</h3>
                {events.find((event) => event.id === editingEventId)?.expenses.length ? (
                  <ul className="mt-3 space-y-2">
                    {events
                      .find((event) => event.id === editingEventId)
                      ?.expenses.map((expense) => (
                        <li
                          key={expense.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--mp-border)] p-3 text-sm"
                        >
                          <span className="text-[var(--mp-text)]">
                            {expense.description} · {expenseCategoryLabels[expense.category]} ·{" "}
                            {displayDate(expense.date)}
                          </span>
                          <span className="flex items-center gap-3 text-[var(--mp-text)]">
                            {money(expense.amount)}
                            <button
                              type="button"
                              className="font-semibold text-[var(--mp-danger)] underline"
                              onClick={() => void deleteExpense(expense.id)}
                              disabled={eventBusy}
                            >
                              Remover
                            </button>
                          </span>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-[var(--mp-muted)]">
                    Nenhum custo lançado para este show.
                  </p>
                )}
                <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={addExpense}>
                  <label className={labelClass}>
                    Categoria
                    <select
                      className={fieldClass}
                      value={expenseCategory}
                      onChange={(event) =>
                        setExpenseCategory(event.target.value as ExpenseCategory)
                      }
                    >
                      {Object.entries(expenseCategoryLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={labelClass}>
                    Valor (R$)
                    <input
                      className={fieldClass}
                      type="number"
                      min="0.01"
                      max="9999999999.99"
                      step="0.01"
                      value={expenseAmount}
                      onChange={(event) => setExpenseAmount(event.target.value)}
                      required
                    />
                  </label>
                  <label className={labelClass}>
                    Descrição
                    <input
                      className={fieldClass}
                      value={expenseDescription}
                      onChange={(event) => setExpenseDescription(event.target.value)}
                      required
                      maxLength={250}
                    />
                  </label>
                  <label className={labelClass}>
                    Data
                    <input
                      className={fieldClass}
                      type="date"
                      value={expenseDate}
                      onChange={(event) => setExpenseDate(event.target.value)}
                      required
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <button type="submit" className={primaryActionClass} disabled={eventBusy}>
                      {eventBusy ? "Salvando..." : "Lançar custo"}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
