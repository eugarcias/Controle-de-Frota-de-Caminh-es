'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  Landmark,
  BellRing,
  Copy,
  Check,
  Pencil,
  Clock,
  Wrench,
  CircleDot,
  Truck as TruckIcon,
  Container,
  Receipt,
  Handshake,
  CalendarClock,
} from 'lucide-react';
import {
  Badge,
  EmptyState,
  Field,
  Modal,
  cardCls,
  formatBRL,
  formatDate,
  inputCls,
  primaryBtn,
  secondaryBtn,
} from '@/components/ui';
import { Combobox } from '@/components/ui/combobox';
import { DEFAULT_PAYABLE_CATEGORIES } from '@/lib/fleetSets';

interface VehicleRef {
  id: string;
  plate: string;
  model?: string;
  type?: string;
}

interface PayableItem {
  id: string;
  category: string;
  supplierName: string | null;
  assetType: 'TRACTOR' | 'TRAILER' | 'GERAL';
  tractorId: string | null;
  trailerId: string | null;
  description: string;
  installmentNumber: number;
  totalInstallments: number;
  amount: number;
  dueDate: string;
  paidAt: string | null;
  status: 'PENDENTE' | 'PAGO' | 'ATRASADO';
  barcodeOrNotes: string | null;
  tractor: { id: string; plate: string; model?: string } | null;
  trailer: { id: string; plate: string; type?: string } | null;
}

interface Payload {
  items: PayableItem[];
  tractors: VehicleRef[];
  trailers: VehicleRef[];
}

const CUSTOM_CATS_KEY = 'vsm.payable.categories.v1';

async function call<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Falha na operação.');
  return data as T;
}

const monthKey = (iso: string) => iso.slice(0, 7);
const todayIso = () => new Date().toISOString().slice(0, 10);
const todayMonth = () => new Date().toISOString().slice(0, 7);
const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

function daysUntil(dueIso: string): number {
  const due = new Date(`${dueIso.slice(0, 10)}T00:00:00Z`).getTime();
  const now = new Date(`${todayIso()}T00:00:00Z`).getTime();
  return Math.round((due - now) / 86400000);
}

function categoryIcon(cat: string) {
  const c = cat.toLowerCase();
  if (c.includes('pneu') || c.includes('recap')) return CircleDot;
  if (c.includes('manuten') || c.includes('oficina') || c.includes('peça')) return Wrench;
  if (c.includes('financia') || c.includes('consórc') || c.includes('consorc')) return Landmark;
  return Receipt;
}

export function PayablesView({ onDataChanged }: { onDataChanged?: () => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [viewMode, setViewMode] = useState<'month' | 'open'>('month');
  const [month, setMonth] = useState(todayMonth());
  const [catFilter, setCatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'OVERDUE' | 'PAID'>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<PayableItem | null>(null);
  const [negotiating, setNegotiating] = useState<PayableItem | null>(null);
  const [customCats, setCustomCats] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOM_CATS_KEY) ?? '[]');
      if (Array.isArray(saved)) setCustomCats(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const addCustomCategory = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setCustomCats((prev) => {
      if (prev.some((x) => x.toLowerCase() === clean.toLowerCase())) return prev;
      const next = [...prev, clean];
      try {
        localStorage.setItem(CUSTOM_CATS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const load = useCallback(async () => {
    try {
      const res = await call<Payload>('/api/installments', 'GET');
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar contas a pagar.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await load();
      onDataChanged?.();
      setError(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro inesperado.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const allCategories = useMemo(() => {
    const set = new Set<string>(DEFAULT_PAYABLE_CATEGORIES);
    for (const c of customCats) set.add(c);
    for (const it of data?.items ?? []) {
      if (it.category) set.add(it.category);
    }
    return Array.from(set);
  }, [data?.items, customCats]);

  // Alertas de vencimento globais (atrasados + vence hoje + vence em até 7 dias)
  const alerts = useMemo(() => {
    const unpaid = (data?.items ?? []).filter((i) => i.status !== 'PAGO');
    const overdue = unpaid.filter((i) => daysUntil(i.dueDate) < 0);
    const dueToday = unpaid.filter((i) => daysUntil(i.dueDate) === 0);
    const dueSoon = unpaid.filter((i) => {
      const d = daysUntil(i.dueDate);
      return d > 0 && d <= 7;
    });
    return { overdue, dueToday, dueSoon, urgent: [...overdue, ...dueToday, ...dueSoon] };
  }, [data?.items]);

  const visibleRows = useMemo(() => {
    const base =
      viewMode === 'open'
        ? (data?.items ?? []).filter((i) => i.status !== 'PAGO')
        : (data?.items ?? []).filter((i) => monthKey(i.dueDate) === month);

    return base.filter((i) => {
      if (catFilter && i.category !== catFilter) return false;
      if (statusFilter === 'OPEN' && i.status === 'PAGO') return false;
      if (statusFilter === 'OVERDUE' && i.status !== 'ATRASADO') return false;
      if (statusFilter === 'PAID' && i.status !== 'PAGO') return false;
      return true;
    });
  }, [data?.items, viewMode, month, catFilter, statusFilter]);

  const totals = useMemo(() => {
    const scope =
      viewMode === 'open'
        ? (data?.items ?? []).filter((i) => i.status !== 'PAGO')
        : (data?.items ?? []).filter((i) => monthKey(i.dueDate) === month);
    const all = scope.reduce((a, i) => a + Number(i.amount), 0);
    const paid = scope.filter((i) => i.status === 'PAGO').reduce((a, i) => a + Number(i.amount), 0);
    const open = all - paid;
    const overdueSum = alerts.overdue.reduce((a, i) => a + Number(i.amount), 0);
    return { all, paid, open, overdueSum };
  }, [data?.items, viewMode, month, alerts.overdue]);

  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of visibleRows) {
      const k = i.category || 'Outros Boletos';
      m.set(k, (m.get(k) ?? 0) + Number(i.amount));
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [visibleRows]);

  const copyCode = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      /* ignore */
    }
  };

  if (!data) {
    return (
      <div className="py-20 flex justify-center text-emerald-500">
        {error ? <p className="text-sm font-bold text-rose-500">{error}</p> : <Loader2 className="w-6 h-6 animate-spin" />}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Contas a Pagar</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Boletos de pneus, manutenções, financiamentos, seguros e outros gastos — com alertas automáticos de vencimento.
          </p>
        </div>
        <button onClick={() => setCreateOpen(true)} className={primaryBtn}>
          <Plus className="w-4 h-4" /> Novo Boleto / Conta a Pagar
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* PAINEL DE ALERTAS DE VENCIMENTO */}
      {alerts.urgent.length > 0 && (
        <section className="rounded-2xl border-2 border-amber-400/70 dark:border-amber-500/40 bg-gradient-to-r from-amber-50 via-white to-rose-50 dark:from-amber-950/30 dark:via-[#111926] dark:to-rose-950/25 p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-300">
                <BellRing className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Alertas de Vencimento ({alerts.urgent.length})
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {alerts.overdue.length > 0 && (
                    <strong className="text-rose-600 dark:text-rose-400 mr-2">
                      {alerts.overdue.length} atrasado(s)
                    </strong>
                  )}
                  {alerts.dueToday.length > 0 && (
                    <strong className="text-amber-700 dark:text-amber-300 mr-2">
                      {alerts.dueToday.length} vence(m) hoje
                    </strong>
                  )}
                  {alerts.dueSoon.length > 0 && (
                    <span>{alerts.dueSoon.length} nos próximos 7 dias</span>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {alerts.urgent.slice(0, 6).map((item) => {
              const d = daysUntil(item.dueDate);
              const isLate = d < 0;
              const isToday = d === 0;
              const plate = item.tractor?.plate ?? item.trailer?.plate;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                    isLate
                      ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800'
                      : isToday
                        ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                        : 'bg-white/90 dark:bg-[#0b111a]/80 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                          isLate
                            ? 'bg-rose-600 text-white'
                            : isToday
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {isLate
                          ? `Atrasado há ${Math.abs(d)}d`
                          : isToday
                            ? 'Vence HOJE'
                            : d === 1
                              ? 'Vence amanhã'
                              : `Vence em ${d} dias`}
                      </span>
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                        {item.category}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate mt-1">
                      {item.description}
                      {plate ? ` • ${plate}` : ''}
                    </p>
                    <p className="text-xs font-black text-slate-900 dark:text-emerald-300">
                      {formatBRL(Number(item.amount))} • {formatDate(item.dueDate)}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 shrink-0">
                    {isLate && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setNegotiating(item)}
                        className="inline-flex items-center justify-center gap-1 min-h-8 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition"
                        title="Alterar data de vencimento ou negociar este boleto atrasado"
                      >
                        <Handshake className="w-3.5 h-3.5" /> Negociar
                      </button>
                    )}
                    <button
                      disabled={busy}
                      onClick={() => run(() => call(`/api/installments/${item.id}`, 'PATCH', { paid: true }))}
                      className={`${primaryBtn} !min-h-8 !px-3 !text-xs shrink-0`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Pagar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* BARRA DE PERÍODO E FILTROS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                viewMode === 'month'
                  ? 'bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Por Mês
            </button>
            <button
              type="button"
              onClick={() => setViewMode('open')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                viewMode === 'open'
                  ? 'bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Todas em Aberto
            </button>
          </div>

          {viewMode === 'month' && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
                className={`${secondaryBtn} !min-h-9 !px-2`}
                aria-label="Mês anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="min-w-44 text-center text-sm font-extrabold capitalize">
                {monthLabel(month)}
              </span>
              <button
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
                className={`${secondaryBtn} !min-h-9 !px-2`}
                aria-label="Próximo mês"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            className={`${inputCls} !w-auto !min-h-9 !py-1.5 !text-xs`}
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
          >
            <option value="">Todas as categorias</option>
            {allCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            className={`${inputCls} !w-auto !min-h-9 !py-1.5 !text-xs`}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          >
            <option value="ALL">Todos os status</option>
            <option value="OPEN">A pagar</option>
            <option value="OVERDUE">Em atraso</option>
            <option value="PAID">Pagos</option>
          </select>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Total no período
          </p>
          <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">{formatBRL(totals.all)}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Já pago
          </p>
          <p className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">{formatBRL(totals.paid)}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Em aberto
          </p>
          <p className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">{formatBRL(totals.open)}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Vencidos ({alerts.overdue.length})
          </p>
          <p
            className={`mt-1 text-2xl font-black ${
              alerts.overdue.length ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatBRL(totals.overdueSum)}
          </p>
        </div>
      </div>

      {/* RESUMO POR CATEGORIA */}
      {byCategory.length > 0 && (
        <div className={`${cardCls} p-4`}>
          <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Total por Categoria
          </p>
          <div className="flex flex-wrap gap-2">
            {byCategory.map(([cat, v]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter((cur) => (cur === cat ? '' : cat))}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                  catFilter === cat
                    ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                }`}
              >
                {cat}: {formatBRL(v)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* LISTA DE BOLETOS / PARCELAS */}
      {visibleRows.length === 0 ? (
        <EmptyState text="Nenhum boleto ou conta a pagar para este filtro." />
      ) : (
        <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
          {visibleRows.map((i) => {
            const Icon = categoryIcon(i.category || '');
            const d = daysUntil(i.dueDate);
            const plate = i.tractor?.plate ?? i.trailer?.plate;
            return (
              <div key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {i.category || 'Outros Boletos'}
                    </span>
                    {plate && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        {i.assetType === 'TRAILER' ? (
                          <Container className="w-3 h-3" />
                        ) : (
                          <TruckIcon className="w-3 h-3" />
                        )}
                        {plate}
                      </span>
                    )}
                    {i.totalInstallments > 1 && (
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300">
                        Parcela {i.installmentNumber}/{i.totalInstallments}
                      </span>
                    )}
                  </div>

                  <p className="font-extrabold text-slate-900 dark:text-white truncate mt-0.5">
                    {i.description}
                    {i.supplierName ? ` — ${i.supplierName}` : ''}
                  </p>

                  <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Vencimento: <strong>{formatDate(i.dueDate)}</strong>
                    </span>
                    {i.status !== 'PAGO' && d >= 0 && d <= 7 && (
                      <span className="text-amber-600 dark:text-amber-300 font-bold">
                        ({d === 0 ? 'Vence hoje!' : `Faltam ${d}d`})
                      </span>
                    )}
                    {i.paidAt && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        • Pago em {formatDate(i.paidAt)}
                      </span>
                    )}
                  </p>
                </div>

                {i.barcodeOrNotes && (
                  <button
                    type="button"
                    onClick={() => copyCode(i.id, i.barcodeOrNotes!)}
                    title={i.barcodeOrNotes}
                    className={`${secondaryBtn} !min-h-8 !px-2.5 !text-xs`}
                  >
                    {copiedId === i.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === i.id ? 'Copiado' : 'Código / Obs'}
                  </button>
                )}

                <strong className="text-base font-black text-slate-900 dark:text-white">
                  {formatBRL(Number(i.amount))}
                </strong>

                <Badge tone={i.status === 'PAGO' ? 'green' : i.status === 'ATRASADO' ? 'red' : 'amber'}>
                  {i.status === 'PAGO' ? 'Pago' : i.status === 'ATRASADO' ? 'Atrasado' : 'Pendente'}
                </Badge>

                {i.status !== 'PAGO' && (i.status === 'ATRASADO' || d < 0) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setNegotiating(i)}
                    className="inline-flex items-center gap-1.5 min-h-8 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-extrabold text-xs transition"
                    title="Alterar data de vencimento ou negociar acordo para este boleto atrasado"
                  >
                    <Handshake className="w-3.5 h-3.5" />
                    Negociar / Vencimento
                  </button>
                )}

                {i.status === 'PAGO' ? (
                  <button
                    disabled={busy}
                    onClick={() => run(() => call(`/api/installments/${i.id}`, 'PATCH', { paid: false }))}
                    className={`${secondaryBtn} !min-h-8 !text-xs`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reabrir
                  </button>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => run(() => call(`/api/installments/${i.id}`, 'PATCH', { paid: true }))}
                    className={`${primaryBtn} !min-h-8 !text-xs`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Pagar
                  </button>
                )}

                {i.status !== 'PAGO' && !(i.status === 'ATRASADO' || d < 0) && (
                  <button
                    type="button"
                    onClick={() => setNegotiating(i)}
                    className="p-2 rounded-lg text-amber-600 hover:text-amber-800 dark:text-amber-400 hover:bg-amber-500/10"
                    title="Alterar vencimento / Negociar"
                    aria-label="Alterar vencimento ou negociar"
                  >
                    <CalendarClock className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setEditing(i)}
                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Editar conta"
                >
                  <Pencil className="w-4 h-4" />
                </button>

                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Excluir este boleto / parcela?'))
                      void run(() => call(`/api/installments/${i.id}`, 'DELETE'));
                  }}
                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                  aria-label="Excluir parcela"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {createOpen && (
        <CreatePayableModal
          data={data}
          categories={allCategories}
          onAddCategory={addCustomCategory}
          busy={busy}
          onClose={() => setCreateOpen(false)}
          onSave={async (body) => {
            const ok = await run(() => call('/api/installments', 'POST', body));
            if (ok) setCreateOpen(false);
          }}
        />
      )}

      {editing && (
        <EditPayableModal
          item={editing}
          categories={allCategories}
          onAddCategory={addCustomCategory}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            const ok = await run(() => call(`/api/installments/${editing.id}`, 'PATCH', body));
            if (ok) setEditing(null);
          }}
        />
      )}

      {negotiating && (
        <NegotiatePayableModal
          item={negotiating}
          busy={busy}
          onClose={() => setNegotiating(null)}
          onSave={async (body) => {
            const ok = await run(() => call(`/api/installments/${negotiating.id}`, 'PATCH', body));
            if (ok) setNegotiating(null);
          }}
        />
      )}
    </div>
  );
}

function CreatePayableModal({
  data,
  categories,
  onAddCategory,
  busy,
  onClose,
  onSave,
}: {
  data: Payload;
  categories: string[];
  onAddCategory: (name: string) => void;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const [category, setCategory] = useState('Pneus / Recapagem');
  const [addingCat, setAddingCat] = useState(false);
  const [newCatText, setNewCatText] = useState('');

  const [supplierName, setSupplierName] = useState('');
  const [assetType, setAssetType] = useState<'GERAL' | 'TRACTOR' | 'TRAILER'>('TRACTOR');
  const [assetId, setAssetId] = useState(data.tractors[0]?.id ?? '');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [firstDueDate, setFirstDueDate] = useState(todayIso());
  const [isInstallment, setIsInstallment] = useState(false);
  const [startNumber, setStartNumber] = useState('1');
  const [total, setTotal] = useState('6');
  const [count, setCount] = useState('6');
  const [notes, setNotes] = useState('');

  const assets =
    assetType === 'TRACTOR'
      ? data.tractors.map((t) => ({ id: t.id, label: `${t.plate}${t.model ? ` — ${t.model}` : ''}` }))
      : assetType === 'TRAILER'
        ? data.trailers.map((t) => ({ id: t.id, label: t.plate }))
        : [];

  const remaining = Math.max(1, (Number(total) || 1) - (Number(startNumber) || 1) + 1);

  const catOptions = useMemo(
    () => categories.map((c) => ({ value: c, label: c })),
    [categories]
  );

  return (
    <Modal
      size="lg"
      title="Novo Boleto / Conta a Pagar"
      subtitle="Cadastre boletos de pneus, manutenções, financiamentos ou inclua novas categorias na hora."
      onClose={onClose}
    >
      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            category: category.trim() || 'Outros Boletos',
            supplierName: supplierName.trim() || null,
            assetType,
            assetId: assetType === 'GERAL' ? null : assetId || null,
            description,
            amount: Number(amount),
            firstDueDate,
            startNumber: isInstallment ? Number(startNumber) || 1 : 1,
            totalInstallments: isInstallment ? Number(total) || 1 : 1,
            count: isInstallment ? Math.min(Number(count) || 1, remaining) : 1,
            barcodeOrNotes: notes || null,
          });
        }}
      >
        <Field label="Categoria do Gasto *">
          <Combobox
            options={catOptions}
            value={category}
            onChange={(v) => setCategory(v)}
            placeholder="Escolha ou crie uma categoria…"
            searchPlaceholder="Buscar ou digitar nova categoria…"
            emptyText="Nenhuma categoria encontrada."
            createLabel="+ Incluir nova categoria na hora"
            onCreate={(typed) => {
              if (typed.trim()) {
                onAddCategory(typed.trim());
                setCategory(typed.trim());
              } else {
                setAddingCat(true);
              }
            }}
          />
          {addingCat && (
            <div className="mt-2 flex gap-2">
              <input
                className={inputCls}
                value={newCatText}
                onChange={(e) => setNewCatText(e.target.value)}
                placeholder="Nome da nova categoria (ex.: Borracharia, Lavagem)"
              />
              <button
                type="button"
                onClick={() => {
                  if (newCatText.trim()) {
                    onAddCategory(newCatText.trim());
                    setCategory(newCatText.trim());
                    setNewCatText('');
                  }
                  setAddingCat(false);
                }}
                className={primaryBtn}
              >
                Incluir
              </button>
            </div>
          )}
        </Field>

        <Field label="Fornecedor / Favorecido (Opcional)">
          <input
            className={inputCls}
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            placeholder="Ex.: Pneus Sul, Oficina Diesel, Banco…"
          />
        </Field>

        <Field label="Vincular a">
          <select
            className={inputCls}
            value={assetType}
            onChange={(e) => {
              const v = e.target.value as 'GERAL' | 'TRACTOR' | 'TRAILER';
              setAssetType(v);
              if (v === 'TRACTOR') setAssetId(data.tractors[0]?.id ?? '');
              else if (v === 'TRAILER') setAssetId(data.trailers[0]?.id ?? '');
              else setAssetId('');
            }}
          >
            <option value="TRACTOR">Cavalo Mecânico</option>
            <option value="TRAILER">Carroceria / Implemento</option>
            <option value="GERAL">Geral da Frota / Empresa</option>
          </select>
        </Field>

        {assetType !== 'GERAL' ? (
          <Field label="Placa *">
            <select
              required
              className={inputCls}
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
            >
              <option value="">Selecione a placa…</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}

        <Field label="Descrição do Boleto / Serviço *" className="sm:col-span-2">
          <input
            required
            className={inputCls}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: 2 Pneus Michelin 295/80, Troca de embreagem, Parcela Consórcio"
          />
        </Field>

        <Field label="Valor do Boleto / Parcela (R$) *">
          <input
            required
            type="number"
            step="0.01"
            min="0.01"
            className={inputCls}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
          />
        </Field>

        <Field label={isInstallment ? '1º Vencimento *' : 'Data de Vencimento *'}>
          <input
            required
            type="date"
            className={inputCls}
            value={firstDueDate}
            onChange={(e) => setFirstDueDate(e.target.value)}
          />
        </Field>

        <div className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/70 dark:bg-[#0b111a]/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase text-slate-700 dark:text-slate-200">
              Forma de Lançamento
            </span>
            <div className="flex gap-1.5 p-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setIsInstallment(false)}
                className={`px-3 py-1 rounded-md text-xs font-extrabold transition ${
                  !isInstallment ? 'bg-emerald-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Boleto Único (1x)
              </button>
              <button
                type="button"
                onClick={() => setIsInstallment(true)}
                className={`px-3 py-1 rounded-md text-xs font-extrabold transition ${
                  isInstallment ? 'bg-emerald-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Parcelado / Mensal
              </button>
            </div>
          </div>

          {isInstallment && (
            <div className="grid grid-cols-3 gap-3 pt-1">
              <Field label="Começa na nº">
                <input
                  type="number"
                  min={1}
                  className={inputCls}
                  value={startNumber}
                  onChange={(e) => setStartNumber(e.target.value)}
                />
              </Field>
              <Field label="Total parcelas">
                <input
                  type="number"
                  min={1}
                  className={inputCls}
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                />
              </Field>
              <Field label="Gerar agora" hint={`Máx. ${remaining}`}>
                <input
                  type="number"
                  min={1}
                  max={120}
                  className={inputCls}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                />
              </Field>
            </div>
          )}
        </div>

        <Field label="Código de Barras / Chave Pix / Observação" className="sm:col-span-2">
          <input
            className={inputCls}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Cole a linha digitável do boleto, chave Pix ou nº da nota fiscal"
          />
        </Field>

        <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy || (assetType !== 'GERAL' && !assetId)} className={primaryBtn}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Salvar Conta a Pagar
          </button>
        </div>
      </form>
    </Modal>
  );
}

function EditPayableModal({
  item,
  categories,
  onAddCategory,
  busy,
  onClose,
  onSave,
}: {
  item: PayableItem;
  categories: string[];
  onAddCategory: (name: string) => void;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const [category, setCategory] = useState(item.category || 'Outros Boletos');
  const [supplierName, setSupplierName] = useState(item.supplierName ?? '');
  const [description, setDescription] = useState(item.description);
  const [amount, setAmount] = useState(String(item.amount));
  const [dueDate, setDueDate] = useState(item.dueDate.slice(0, 10));
  const [notes, setNotes] = useState(item.barcodeOrNotes ?? '');

  const catOptions = useMemo(() => categories.map((c) => ({ value: c, label: c })), [categories]);

  return (
    <Modal size="md" title="Editar Conta a Pagar" onClose={onClose}>
      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            category,
            supplierName: supplierName.trim() || null,
            description,
            amount: Number(amount),
            dueDate,
            barcodeOrNotes: notes.trim() || null,
          });
        }}
      >
        <Field label="Categoria">
          <Combobox
            options={catOptions}
            value={category}
            onChange={setCategory}
            placeholder="Categoria"
            createLabel="+ Incluir categoria"
            onCreate={(t) => {
              if (t.trim()) {
                onAddCategory(t.trim());
                setCategory(t.trim());
              }
            }}
          />
        </Field>
        <Field label="Fornecedor">
          <input className={inputCls} value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
        </Field>
        <Field label="Descrição *" className="sm:col-span-2">
          <input required className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Valor (R$) *">
          <input
            required
            type="number"
            step="0.01"
            min="0.01"
            className={inputCls}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Vencimento *">
          <input required type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field label="Código de Barras / Obs." className="sm:col-span-2">
          <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy} className={primaryBtn}>
            Salvar Alterações
          </button>
        </div>
      </form>
    </Modal>
  );
}

function plusDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function NegotiatePayableModal({
  item,
  busy,
  onClose,
  onSave,
}: {
  item: PayableItem;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const overdueDays = Math.max(0, -daysUntil(item.dueDate));
  const [mode, setMode] = useState<'EXTEND' | 'SPLIT'>('EXTEND');
  const [firstDueDate, setFirstDueDate] = useState(() => plusDaysIso(todayIso(), 7));
  const [totalAmount, setTotalAmount] = useState(String(Number(item.amount)));
  const [installmentsCount, setInstallmentsCount] = useState('2');
  const [notes, setNotes] = useState('');
  const [markFirstAsPaid, setMarkFirstAsPaid] = useState(false);

  const origAmt = Number(item.amount) || 0;
  const newAmt = Number(totalAmount) || 0;
  const diff = Number((newAmt - origAmt).toFixed(2));
  const countNum = mode === 'SPLIT' ? Math.max(2, Math.min(60, Number(installmentsCount) || 2)) : 1;
  const perInst = countNum > 0 ? newAmt / countNum : newAmt;

  return (
    <Modal
      size="lg"
      title="Alterar Vencimento / Negociar Boleto"
      subtitle={
        overdueDays > 0
          ? `Boleto atrasado há ${overdueDays} dia(s) • Valor original: ${formatBRL(origAmt)} (venc. ${formatDate(item.dueDate)})`
          : `Valor atual: ${formatBRL(origAmt)} • Vencimento atual: ${formatDate(item.dueDate)}`
      }
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            negotiate: {
              mode,
              firstDueDate,
              totalAmount: Number(totalAmount),
              installmentsCount: mode === 'SPLIT' ? countNum : 1,
              barcodeOrNotes: notes.trim() || null,
              markFirstAsPaid,
            },
          });
        }}
      >
        <div className="rounded-xl bg-slate-50 dark:bg-[#0b111a] border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-extrabold text-slate-900 dark:text-white">
              {item.description}
              {item.supplierName ? ` — ${item.supplierName}` : ''}
            </span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {item.category}
            </span>
          </div>
          {overdueDays > 0 && (
            <p className="text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              Em atraso desde {formatDate(item.dueDate)} ({overdueDays} dia{overdueDays === 1 ? '' : 's'})
            </p>
          )}
        </div>

        {/* Modo de Negociação */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setMode('EXTEND')}
            className={`p-3.5 rounded-xl border text-left transition ${
              mode === 'EXTEND'
                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-white dark:bg-[#111926] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold text-xs">
              <CalendarClock className="w-4 h-4 text-emerald-500" />
              <span>1. Alterar / Prorrogar Vencimento</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Muda para uma nova data (2ª via do boleto, com ou sem juros/desconto).
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('SPLIT')}
            className={`p-3.5 rounded-xl border text-left transition ${
              mode === 'SPLIT'
                ? 'bg-amber-500/15 border-amber-500 text-amber-900 dark:text-amber-300 ring-1 ring-amber-500/40'
                : 'bg-white dark:bg-[#111926] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold text-xs">
              <Handshake className="w-4 h-4 text-amber-500" />
              <span>2. Negociar / Reparcelar Acordo</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Divide o valor negociado em novas parcelas mensais no Contas a Pagar.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field
            label={mode === 'SPLIT' ? 'Vencimento da 1ª Parcela do Acordo *' : 'Nova Data de Vencimento *'}
          >
            <input
              required
              type="date"
              className={inputCls}
              value={firstDueDate}
              onChange={(e) => setFirstDueDate(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {[
                { label: 'Hoje', days: 0 },
                { label: '+7 dias', days: 7 },
                { label: '+15 dias', days: 15 },
                { label: '+30 dias', days: 30 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setFirstDueDate(plusDaysIso(todayIso(), preset.days))}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </Field>

          <Field
            label="Valor Total Negociado (R$) *"
            hint={
              diff > 0
                ? `Acréscimo / juros de ${formatBRL(diff)}`
                : diff < 0
                  ? `Desconto de ${formatBRL(Math.abs(diff))}`
                  : 'Mesmo valor original (sem juros)'
            }
          >
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              className={inputCls}
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
            />
          </Field>

          {mode === 'SPLIT' && (
            <Field
              label="Dividir em quantas parcelas? *"
              hint={newAmt > 0 ? `${countNum}x de ${formatBRL(perInst)}` : undefined}
            >
              <input
                required
                type="number"
                min="2"
                max="60"
                className={inputCls}
                value={installmentsCount}
                onChange={(e) => setInstallmentsCount(e.target.value)}
              />
            </Field>
          )}

          <Field
            label="Novo Código de Barras / Chave Pix / Acordo"
            className={mode === 'SPLIT' ? 'sm:col-span-1' : 'sm:col-span-2'}
          >
            <input
              className={inputCls}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Cole a nova linha digitável, chave Pix ou condições do acordo"
            />
          </Field>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={markFirstAsPaid}
            onChange={(e) => setMarkFirstAsPaid(e.target.checked)}
            className="w-4 h-4 rounded accent-emerald-500"
          />
          <span>
            {mode === 'SPLIT'
              ? 'Entrada / 1ª parcela do acordo já foi paga agora'
              : 'Já foi pago agora na negociação (marcar como Pago)'}
          </span>
        </label>

        <div className="rounded-xl bg-slate-900 text-white p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-300">Resumo da negociação:</span>
          <strong className="text-sm font-extrabold text-emerald-400">
            {mode === 'SPLIT'
              ? `${countNum}x de ${formatBRL(perInst)} (1ª em ${formatDate(`${firstDueDate}T12:00:00Z`)})`
              : `${formatBRL(newAmt)} para ${formatDate(`${firstDueDate}T12:00:00Z`)}`}
          </strong>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy} className={primaryBtn}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'SPLIT' ? 'Confirmar Acordo Parcelado' : 'Salvar Novo Vencimento'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
