'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  BellRing,
  Loader2,
  ArrowDownCircle,
  Clock,
  Pencil,
  Navigation,
  Building2,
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

interface CustomerOption {
  id: string;
  name: string;
  paymentTermsDays: number;
}

interface UnbilledTrip {
  id: string;
  customerId: string | null;
  customerName: string;
  origin: string;
  destination: string;
  startDate: string;
  cargoDescription: string | null;
  grossFreightValue: number;
  paymentTerms: string | null;
  truck: { plate: string } | null;
}

interface ReceivableItem {
  id: string;
  description: string;
  customerId: string | null;
  customerName: string | null;
  tripId: string | null;
  amount: number;
  receivedAmount: number;
  dueDate: string;
  receivedDate: string | null;
  status: 'ABERTO' | 'PARCIAL' | 'PAGO' | 'VENCIDO' | 'CANCELADO';
  documentNumber: string | null;
  installment: number;
  totalInstallments: number;
  notes: string | null;
  customer: CustomerOption | null;
  trip: {
    id: string;
    origin: string;
    destination: string;
    startDate: string;
    cargoDescription: string | null;
    truck: { plate: string } | null;
  } | null;
}

interface Payload {
  items: ReceivableItem[];
  customers: CustomerOption[];
  unbilledTrips: UnbilledTrip[];
}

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

function estimateDueFromTrip(trip: UnbilledTrip, customers: CustomerOption[]): string {
  const cust = customers.find((c) => c.id === trip.customerId);
  const parsedTerms = parseInt((trip.paymentTerms ?? '').replace(/\D/g, ''), 10);
  const days = !isNaN(parsedTerms) && parsedTerms > 0 ? parsedTerms : cust?.paymentTermsDays ?? 15;
  const base = trip.startDate ? new Date(trip.startDate) : new Date();
  return new Date(base.getTime() + days * 86400000).toISOString().slice(0, 10);
}

export function ReceivablesView({ onDataChanged }: { onDataChanged?: () => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [viewMode, setViewMode] = useState<'month' | 'open'>('month');
  const [month, setMonth] = useState(todayMonth());
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'OVERDUE' | 'RECEIVED'>('ALL');
  const [showUnbilled, setShowUnbilled] = useState(false);

  const [createPreset, setCreatePreset] = useState<Partial<UnbilledTrip> | 'blank' | null>(null);
  const [editing, setEditing] = useState<ReceivableItem | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await call<Payload>('/api/receivables', 'GET');
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar contas a receber.');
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

  const alerts = useMemo(() => {
    const open = (data?.items ?? []).filter((i) => i.status !== 'PAGO' && i.status !== 'CANCELADO');
    const overdue = open.filter((i) => daysUntil(i.dueDate) < 0);
    const dueToday = open.filter((i) => daysUntil(i.dueDate) === 0);
    const dueSoon = open.filter((i) => {
      const d = daysUntil(i.dueDate);
      return d > 0 && d <= 7;
    });
    return { overdue, dueToday, dueSoon, urgent: [...overdue, ...dueToday, ...dueSoon] };
  }, [data?.items]);

  const visibleRows = useMemo(() => {
    const base =
      viewMode === 'open'
        ? (data?.items ?? []).filter((i) => i.status !== 'PAGO' && i.status !== 'CANCELADO')
        : (data?.items ?? []).filter((i) => monthKey(i.dueDate) === month);

    return base.filter((i) => {
      if (statusFilter === 'OPEN' && i.status === 'PAGO') return false;
      if (statusFilter === 'OVERDUE' && i.status !== 'VENCIDO') return false;
      if (statusFilter === 'RECEIVED' && i.status !== 'PAGO') return false;
      return true;
    });
  }, [data?.items, viewMode, month, statusFilter]);

  const totals = useMemo(() => {
    const scope =
      viewMode === 'open'
        ? (data?.items ?? []).filter((i) => i.status !== 'PAGO' && i.status !== 'CANCELADO')
        : (data?.items ?? []).filter((i) => monthKey(i.dueDate) === month);
    const all = scope.reduce((a, i) => a + Number(i.amount), 0);
    const received = scope.filter((i) => i.status === 'PAGO').reduce((a, i) => a + Number(i.amount), 0);
    const pending = all - received;
    const overdueSum = alerts.overdue.reduce((a, i) => a + Number(i.amount), 0);
    return { all, received, pending, overdueSum };
  }, [data?.items, viewMode, month, alerts.overdue]);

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
          <h1 className="text-2xl font-extrabold tracking-tight">Contas a Receber</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Controle de fretes faturados, boletos emitidos aos clientes e alertas de recebimento.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.unbilledTrips.length > 0 && (
            <button
              type="button"
              onClick={() => setShowUnbilled((v) => !v)}
              className={secondaryBtn}
            >
              <Navigation className="w-4 h-4 text-emerald-500" />
              Puxar de Fretes ({data.unbilledTrips.length})
            </button>
          )}
          <button onClick={() => setCreatePreset('blank')} className={primaryBtn}>
            <Plus className="w-4 h-4" /> Nova Conta a Receber
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* PAINEL RÁPIDO PARA GERAR COBRANÇA A PARTIR DE FRETES JÁ LANÇADOS */}
      {showUnbilled && data.unbilledTrips.length > 0 && (
        <section className={`${cardCls} p-4 space-y-3 border-emerald-500/40`}>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Fretes sem Conta a Receber gerada ({data.unbilledTrips.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Clique em Gerar Cobrança para lançar automaticamente com o valor e prazo do cliente.
              </p>
            </div>
            <button onClick={() => setShowUnbilled(false)} className={`${secondaryBtn} !min-h-8 !text-xs`}>
              Fechar
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {data.unbilledTrips.slice(0, 20).map((t) => (
              <div key={t.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-extrabold text-slate-900 dark:text-white truncate">
                    {t.customerName} • {t.origin} → {t.destination}
                  </p>
                  <p className="text-slate-500 dark:text-slate-300">
                    {formatDate(t.startDate)}
                    {t.truck?.plate ? ` • Placa ${t.truck.plate}` : ''}
                    {t.cargoDescription ? ` • ${t.cargoDescription}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <strong className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                    {formatBRL(Number(t.grossFreightValue))}
                  </strong>
                  <button
                    type="button"
                    onClick={() => setCreatePreset(t)}
                    className={`${primaryBtn} !min-h-8 !px-3 !text-xs`}
                  >
                    Gerar Cobrança
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ALERTAS DE VENCIMENTO / COBRANÇA */}
      {alerts.urgent.length > 0 && (
        <section className="rounded-2xl border-2 border-emerald-500/40 bg-gradient-to-r from-emerald-50 via-white to-amber-50 dark:from-emerald-950/30 dark:via-[#111926] dark:to-amber-950/20 p-4 space-y-3 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-300">
              <BellRing className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Alertas de Recebimento ({alerts.urgent.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {alerts.overdue.length > 0 && (
                  <strong className="text-rose-600 dark:text-rose-400 mr-2">
                    {alerts.overdue.length} vencida(s) sem baixa
                  </strong>
                )}
                {alerts.dueToday.length > 0 && (
                  <strong className="text-amber-700 dark:text-amber-300 mr-2">
                    {alerts.dueToday.length} para receber hoje
                  </strong>
                )}
                {alerts.dueSoon.length > 0 && <span>{alerts.dueSoon.length} nos próximos 7 dias</span>}
              </p>
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {alerts.urgent.slice(0, 6).map((item) => {
              const d = daysUntil(item.dueDate);
              const isLate = d < 0;
              const custLabel = item.customerName || item.customer?.name || 'Cliente';
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                    isLate
                      ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800'
                      : 'bg-white/90 dark:bg-[#0b111a]/80 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <span
                      className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                        isLate
                          ? 'bg-rose-600 text-white'
                          : d === 0
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {isLate ? `Vencido há ${Math.abs(d)}d` : d === 0 ? 'Receber HOJE' : `Em ${d}d`}
                    </span>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate mt-1">
                      {custLabel} • {item.description}
                    </p>
                    <p className="text-xs font-black text-emerald-600 dark:text-emerald-300">
                      {formatBRL(Number(item.amount))} • {formatDate(item.dueDate)}
                    </p>
                  </div>
                  <button
                    disabled={busy}
                    onClick={() => run(() => call(`/api/receivables/${item.id}`, 'PATCH', { received: true }))}
                    className={`${primaryBtn} !min-h-8 !px-3 !text-xs shrink-0`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Receber
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* BARRA DE PERÍODO E FILTRO */}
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
              Todas Pendentes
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

        <select
          className={`${inputCls} !w-auto !min-h-9 !py-1.5 !text-xs`}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
        >
          <option value="ALL">Todos os status</option>
          <option value="OPEN">A receber</option>
          <option value="OVERDUE">Vencidos</option>
          <option value="RECEIVED">Recebidos</option>
        </select>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Previsto no período
          </p>
          <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">{formatBRL(totals.all)}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Já recebido
          </p>
          <p className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {formatBRL(totals.received)}
          </p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Falta receber
          </p>
          <p className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">
            {formatBRL(totals.pending)}
          </p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Em atraso ({alerts.overdue.length})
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

      {/* LISTA */}
      {visibleRows.length === 0 ? (
        <EmptyState text="Nenhuma conta a receber para este filtro." />
      ) : (
        <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
          {visibleRows.map((i) => {
            const custLabel = i.customerName || i.customer?.name || 'Cliente não informado';
            const isPaid = i.status === 'PAGO';
            const isOverdue = i.status === 'VENCIDO';
            return (
              <div key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <ArrowDownCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                      <Building2 className="w-3.5 h-3.5" /> {custLabel}
                    </span>
                    {i.documentNumber && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        Doc: {i.documentNumber}
                      </span>
                    )}
                    {i.totalInstallments > 1 && (
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300">
                        Parcela {i.installment}/{i.totalInstallments}
                      </span>
                    )}
                  </div>
                  <p className="font-extrabold text-slate-900 dark:text-white truncate mt-0.5">
                    {i.description}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Vencimento: <strong>{formatDate(i.dueDate)}</strong>
                    </span>
                    {i.receivedDate && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        • Recebido em {formatDate(i.receivedDate)}
                      </span>
                    )}
                    {i.notes && <span>• {i.notes}</span>}
                  </p>
                </div>

                <strong className="text-base font-black text-slate-900 dark:text-white">
                  {formatBRL(Number(i.amount))}
                </strong>

                <Badge tone={isPaid ? 'green' : isOverdue ? 'red' : 'amber'}>
                  {isPaid ? 'Recebido' : isOverdue ? 'Vencido' : 'A Receber'}
                </Badge>

                {isPaid ? (
                  <button
                    disabled={busy}
                    onClick={() => run(() => call(`/api/receivables/${i.id}`, 'PATCH', { received: false }))}
                    className={`${secondaryBtn} !min-h-8 !text-xs`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reabrir
                  </button>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => run(() => call(`/api/receivables/${i.id}`, 'PATCH', { received: true }))}
                    className={`${primaryBtn} !min-h-8 !text-xs`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Receber
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setEditing(i)}
                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Editar conta a receber"
                >
                  <Pencil className="w-4 h-4" />
                </button>

                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Excluir esta conta a receber?'))
                      void run(() => call(`/api/receivables/${i.id}`, 'DELETE'));
                  }}
                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                  aria-label="Excluir conta a receber"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {createPreset && (
        <CreateReceivableModal
          customers={data.customers}
          preset={createPreset === 'blank' ? null : createPreset}
          busy={busy}
          onClose={() => setCreatePreset(null)}
          onSave={async (body) => {
            const ok = await run(() => call('/api/receivables', 'POST', body));
            if (ok) setCreatePreset(null);
          }}
        />
      )}

      {editing && (
        <EditReceivableModal
          item={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            const ok = await run(() => call(`/api/receivables/${editing.id}`, 'PATCH', body));
            if (ok) setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function CreateReceivableModal({
  customers,
  preset,
  busy,
  onClose,
  onSave,
}: {
  customers: CustomerOption[];
  preset: Partial<UnbilledTrip> | null;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const [customerId, setCustomerId] = useState(preset?.customerId ?? '');
  const [customerName, setCustomerName] = useState(preset?.customerName ?? '');
  const [description, setDescription] = useState(
    preset ? `Frete ${preset.origin ?? ''} → ${preset.destination ?? ''}` : ''
  );
  const [amount, setAmount] = useState(preset?.grossFreightValue ? String(preset.grossFreightValue) : '');
  const [firstDueDate, setFirstDueDate] = useState(
    preset && preset.id ? estimateDueFromTrip(preset as UnbilledTrip, customers) : todayIso()
  );
  const [documentNumber, setDocumentNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [count, setCount] = useState('1');

  return (
    <Modal
      size="md"
      title="Nova Conta a Receber"
      subtitle="Cadastre faturas de frete, CT-e ou boletos emitidos para clientes."
      onClose={onClose}
    >
      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const cNum = Math.max(1, Number(count) || 1);
          onSave({
            customerId: customerId || null,
            customerName: customerName.trim() || null,
            tripId: preset?.id ?? null,
            description,
            amount: Number(amount),
            firstDueDate,
            startNumber: 1,
            totalInstallments: cNum,
            count: cNum,
            documentNumber: documentNumber.trim() || null,
            notes: notes.trim() || null,
          });
        }}
      >
        <Field label="Cliente Cadastrado">
          <select
            className={inputCls}
            value={customerId}
            onChange={(e) => {
              const id = e.target.value;
              setCustomerId(id);
              const found = customers.find((c) => c.id === id);
              if (found) setCustomerName(found.name);
            }}
          >
            <option value="">Selecionar ou digitar ao lado…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Nome do Cliente / Pagador *">
          <input
            required
            className={inputCls}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Empresa ou cliente"
          />
        </Field>

        <Field label="Descrição *" className="sm:col-span-2">
          <input
            required
            className={inputCls}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Frete Cachoeirinha > POA, Fatura Quinzenal…"
          />
        </Field>

        <Field label="Valor da Parcela / Fatura (R$) *">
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

        <Field label="Data de Vencimento *">
          <input
            required
            type="date"
            className={inputCls}
            value={firstDueDate}
            onChange={(e) => setFirstDueDate(e.target.value)}
          />
        </Field>

        <Field label="Nº CT-e / NF / Boleto">
          <input
            className={inputCls}
            value={documentNumber}
            onChange={(e) => setDocumentNumber(e.target.value)}
            placeholder="Opcional"
          />
        </Field>

        <Field label="Quantidade de Parcelas">
          <input
            type="number"
            min={1}
            max={36}
            className={inputCls}
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </Field>

        <Field label="Observações" className="sm:col-span-2">
          <input
            className={inputCls}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Dados bancários, contato financeiro, etc."
          />
        </Field>

        <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy} className={primaryBtn}>
            Salvar Conta a Receber
          </button>
        </div>
      </form>
    </Modal>
  );
}

function EditReceivableModal({
  item,
  busy,
  onClose,
  onSave,
}: {
  item: ReceivableItem;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const [customerName, setCustomerName] = useState(item.customerName || item.customer?.name || '');
  const [description, setDescription] = useState(item.description);
  const [amount, setAmount] = useState(String(item.amount));
  const [dueDate, setDueDate] = useState(item.dueDate.slice(0, 10));
  const [documentNumber, setDocumentNumber] = useState(item.documentNumber ?? '');
  const [notes, setNotes] = useState(item.notes ?? '');

  return (
    <Modal size="md" title="Editar Conta a Receber" onClose={onClose}>
      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            customerName: customerName.trim() || null,
            description,
            amount: Number(amount),
            dueDate,
            documentNumber: documentNumber.trim() || null,
            notes: notes.trim() || null,
          });
        }}
      >
        <Field label="Cliente / Pagador" className="sm:col-span-2">
          <input className={inputCls} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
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
        <Field label="Nº Documento">
          <input className={inputCls} value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} />
        </Field>
        <Field label="Observações">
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
