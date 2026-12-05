'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Truck as TruckIcon,
  Link2,
  Unlink,
  Plus,
  Trash2,
  CheckCircle2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  Landmark,
  Camera,
  History,
  Container,
} from 'lucide-react';
import { Badge, EmptyState, Field, Modal, cardCls, formatBRL, formatDate, inputCls, primaryBtn, secondaryBtn } from '@/components/ui';

/* ---------- tipos ---------- */
interface Trailer {
  id: string;
  plate: string;
  type: string;
  axles: number;
  brand: string;
  year: number;
  status: 'ATIVO' | 'MANUTENCAO' | 'PATIO';
}
interface Tractor {
  id: string;
  plate: string;
  brand: string;
  model: string;
  year: number;
  status: 'ATIVO' | 'MANUTENCAO' | 'PARADO';
  currentOdometer: number;
  currentTrailerId: string | null;
  currentTrailer: Trailer | null;
}
interface HistoryRow {
  id: string;
  coupledAt: string;
  uncoupledAt: string | null;
  odometerAtCoupling: number;
  tractor: { plate: string };
  trailer: { plate: string };
}
interface Installment {
  id: string;
  assetType: 'TRACTOR' | 'TRAILER';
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
  tractor: { plate: string } | null;
  trailer: { plate: string } | null;
}
interface Draft {
  id: string;
  date: string;
  odometer: number;
  receiptPhotoUrl: string | null;
  truck: { plate: string; currentOdometer: number };
  driver: { name: string };
}
interface Payload {
  tractors: Tractor[];
  trailers: Trailer[];
  history: HistoryRow[];
  installments: Installment[];
  drafts: Draft[];
}

const TYPE_LABEL: Record<string, string> = {
  BAU: 'Baú',
  SIDER: 'Sider',
  GRANELEIRO: 'Graneleiro',
  CACAMBA: 'Caçamba',
  PRANCHA: 'Prancha',
  PORTA_CONTAINER: 'Porta-contêiner',
  OUTRO: 'Outro',
};
const trailerLabel = (t: Trailer) => `${t.plate} • ${TYPE_LABEL[t.type] ?? t.type} ${t.axles} eixos`;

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
const todayKey = () => new Date().toISOString().slice(0, 7);
const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

type SubTab = 'sets' | 'finance' | 'drafts';

export function FleetSetsView() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<SubTab>('sets');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await call<Payload>('/api/fleet-sets', 'GET'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar.');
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
      setError(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro inesperado.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="py-20 flex justify-center text-emerald-500">
        {error ? <p className="text-sm font-bold text-rose-500">{error}</p> : <Loader2 className="w-6 h-6 animate-spin" />}
      </div>
    );
  }

  const overdue = data.installments.filter((i) => i.status === 'ATRASADO').length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Frota, Engates & Financiamentos</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Cavalo mecânico (frente) + carroceria (traseira) em tempo real e contas a pagar dos veículos.
          </p>
        </div>
        <div className="flex gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70">
          {(
            [
              ['sets', 'Engates'],
              ['finance', `Financiamentos${overdue ? ` (${overdue} atrasada${overdue > 1 ? 's' : ''})` : ''}`],
              ['drafts', `Rascunhos${data.drafts.length ? ` (${data.drafts.length})` : ''}`],
            ] as [SubTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
                tab === id
                  ? 'bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {tab === 'sets' && <SetsTab data={data} busy={busy} run={run} />}
      {tab === 'finance' && <FinanceTab data={data} busy={busy} run={run} />}
      {tab === 'drafts' && <DraftsTab data={data} busy={busy} run={run} />}
    </div>
  );
}

type RunFn = (fn: () => Promise<unknown>) => Promise<boolean>;

/* =====================================================================
   ABA 1 — CONJUNTOS / ENGATES
   ===================================================================== */
function SetsTab({ data, busy, run }: { data: Payload; busy: boolean; run: RunFn }) {
  const [couplingFor, setCouplingFor] = useState<Tractor | null>(null);
  const [trailerModal, setTrailerModal] = useState<Trailer | 'new' | null>(null);

  const tractorOf = (trailerId: string) => data.tractors.find((t) => t.currentTrailerId === trailerId);
  const free = data.trailers.filter((t) => !tractorOf(t.id));

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Conjuntos ({data.tractors.length})
          </h2>
          <span className="text-xs font-semibold text-slate-500">{free.length} carroceria(s) livre(s)</span>
        </div>
        {data.tractors.length === 0 ? (
          <EmptyState text="Cadastre os cavalos mecânicos em Cadastros e as carrocerias abaixo." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {data.tractors.map((t) => (
              <article key={t.id} className={`${cardCls} overflow-hidden`}>
                <div className="grid grid-cols-2">
                  {/* FRENTE */}
                  <div className="p-4 bg-gradient-to-br from-emerald-500/15 to-transparent border-r border-slate-200 dark:border-slate-800">
                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                      Frente • Cavalo
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xl font-black tracking-wide">
                      <TruckIcon className="w-5 h-5 text-emerald-500" /> {t.plate}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {[t.brand, t.model].filter(Boolean).join(' ')} {t.year ? `• ${t.year}` : ''}
                    </p>
                    <p className="mt-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {t.currentOdometer.toLocaleString('pt-BR')} km
                    </p>
                  </div>
                  {/* TRASEIRA */}
                  <div className="p-4 bg-gradient-to-bl from-slate-500/10 to-transparent">
                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                      Traseira • Carroceria
                    </p>
                    {t.currentTrailer ? (
                      <>
                        <p className="mt-1 flex items-center gap-1.5 text-xl font-black tracking-wide">
                          <Container className="w-5 h-5 text-slate-400" /> {t.currentTrailer.plate}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {TYPE_LABEL[t.currentTrailer.type]} • {t.currentTrailer.axles} eixos
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 text-sm font-bold text-amber-600 dark:text-amber-400">Sem carroceria engatada</p>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 p-3 border-t border-slate-200 dark:border-slate-800">
                  <button disabled={busy} onClick={() => setCouplingFor(t)} className={`${primaryBtn} flex-1 !min-h-10 !text-xs`}>
                    <Link2 className="w-4 h-4" /> {t.currentTrailer ? 'Trocar engate' : 'Engatar'}
                  </button>
                  {t.currentTrailer && (
                    <button
                      disabled={busy}
                      onClick={() => run(() => call('/api/fleet-sets/coupling', 'POST', { tractorId: t.id, trailerId: null }))}
                      className={`${secondaryBtn} !min-h-10 !text-xs`}
                    >
                      <Unlink className="w-4 h-4" /> Desengatar
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Carrocerias / Implementos ({data.trailers.length})
          </h2>
          <button onClick={() => setTrailerModal('new')} className={`${primaryBtn} !min-h-9 !text-xs`}>
            <Plus className="w-4 h-4" /> Nova carroceria
          </button>
        </div>
        {data.trailers.length === 0 ? (
          <EmptyState text="Nenhuma carroceria cadastrada ainda." />
        ) : (
          <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
            {data.trailers.map((tr) => {
              const on = tractorOf(tr.id);
              return (
                <div key={tr.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold">{trailerLabel(tr)}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {[tr.brand, tr.year || null].filter(Boolean).join(' • ') || 'Sem marca/ano'}
                    </p>
                  </div>
                  <Badge tone={tr.status === 'ATIVO' ? 'green' : tr.status === 'MANUTENCAO' ? 'amber' : 'slate'}>
                    {tr.status === 'PATIO' ? 'Pátio' : tr.status === 'MANUTENCAO' ? 'Manutenção' : 'Ativo'}
                  </Badge>
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300 w-40">
                    {on ? `Engatada no ${on.plate}` : 'Livre'}
                  </span>
                  <button onClick={() => setTrailerModal(tr)} className={`${secondaryBtn} !min-h-8 !text-xs`}>
                    Editar
                  </button>
                  <button
                    disabled={busy || !!on}
                    title={on ? 'Desengate antes de excluir' : 'Excluir'}
                    onClick={() => {
                      if (confirm(`Excluir a carroceria ${tr.plate}? As parcelas ligadas a ela também serão removidas.`))
                        void run(() => call(`/api/trailers/${tr.id}`, 'DELETE'));
                    }}
                    className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 disabled:opacity-30"
                    aria-label="Excluir carroceria"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <History className="w-4 h-4" /> Histórico de engates
        </h2>
        {data.history.length === 0 ? (
          <EmptyState text="Nenhum engate registrado ainda." />
        ) : (
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Cavalo</th>
                  <th className="px-4 py-2.5">Carroceria</th>
                  <th className="px-4 py-2.5">Engate</th>
                  <th className="px-4 py-2.5">Desengate</th>
                  <th className="px-4 py-2.5 text-right">KM no engate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2 font-bold">{h.tractor.plate}</td>
                    <td className="px-4 py-2 font-bold">{h.trailer.plate}</td>
                    <td className="px-4 py-2">{new Date(h.coupledAt).toLocaleString('pt-BR')}</td>
                    <td className="px-4 py-2">
                      {h.uncoupledAt ? new Date(h.uncoupledAt).toLocaleString('pt-BR') : <Badge tone="green">Atual</Badge>}
                    </td>
                    <td className="px-4 py-2 text-right">{h.odometerAtCoupling.toLocaleString('pt-BR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {couplingFor && (
        <Modal
          size="md"
          title={`Engate do cavalo ${couplingFor.plate}`}
          subtitle="Escolha a carroceria. Se ela estiver em outro cavalo, será desengatada de lá automaticamente."
          onClose={() => setCouplingFor(null)}
        >
          <div className="space-y-2">
            {data.trailers.length === 0 && <EmptyState text="Cadastre uma carroceria primeiro." />}
            {data.trailers.map((tr) => {
              const on = tractorOf(tr.id);
              const isCurrent = couplingFor.currentTrailerId === tr.id;
              return (
                <button
                  key={tr.id}
                  disabled={busy || isCurrent}
                  onClick={async () => {
                    const ok = await run(() =>
                      call('/api/fleet-sets/coupling', 'POST', { tractorId: couplingFor.id, trailerId: tr.id })
                    );
                    if (ok) setCouplingFor(null);
                  }}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-left hover:border-emerald-500 disabled:opacity-60 transition"
                >
                  <span className="font-extrabold">{trailerLabel(tr)}</span>
                  <span className="text-xs font-bold text-slate-500">
                    {isCurrent ? 'Já engatada aqui' : on ? `Está no ${on.plate}` : 'Livre'}
                  </span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}

      {trailerModal && (
        <TrailerModal
          initial={trailerModal === 'new' ? null : trailerModal}
          busy={busy}
          onClose={() => setTrailerModal(null)}
          onSave={async (body) => {
            const ok = await run(() =>
              trailerModal === 'new'
                ? call('/api/trailers', 'POST', body)
                : call(`/api/trailers/${trailerModal.id}`, 'PATCH', body)
            );
            if (ok) setTrailerModal(null);
          }}
        />
      )}
    </div>
  );
}

function TrailerModal({
  initial,
  busy,
  onClose,
  onSave,
}: {
  initial: Trailer | null;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const [f, setF] = useState({
    plate: initial?.plate ?? '',
    type: initial?.type ?? 'BAU',
    axles: String(initial?.axles ?? 3),
    brand: initial?.brand ?? '',
    year: initial?.year ? String(initial.year) : '',
    status: initial?.status ?? 'ATIVO',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((o) => ({ ...o, [k]: e.target.value }));

  return (
    <Modal size="md" title={initial ? 'Editar carroceria' : 'Nova carroceria'} onClose={onClose}>
      <form
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            plate: f.plate,
            type: f.type,
            axles: Number(f.axles) || 3,
            brand: f.brand,
            year: Number(f.year) || 0,
            status: f.status,
          });
        }}
      >
        <Field label="Placa *">
          <input required className={inputCls} value={f.plate} onChange={set('plate')} placeholder="XYZ9W88" />
        </Field>
        <Field label="Tipo">
          <select className={inputCls} value={f.type} onChange={set('type')}>
            {Object.entries(TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Eixos">
          <input type="number" min={1} max={9} className={inputCls} value={f.axles} onChange={set('axles')} />
        </Field>
        <Field label="Status">
          <select className={inputCls} value={f.status} onChange={set('status')}>
            <option value="ATIVO">Ativo</option>
            <option value="MANUTENCAO">Manutenção</option>
            <option value="PATIO">Pátio</option>
          </select>
        </Field>
        <Field label="Marca">
          <input className={inputCls} value={f.brand} onChange={set('brand')} placeholder="Randon, Librelato…" />
        </Field>
        <Field label="Ano">
          <input type="number" className={inputCls} value={f.year} onChange={set('year')} />
        </Field>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy} className={primaryBtn}>
            Salvar
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* =====================================================================
   ABA 2 — FINANCIAMENTOS / CONTAS A PAGAR
   ===================================================================== */
function FinanceTab({ data, busy, run }: { data: Payload; busy: boolean; run: RunFn }) {
  const [month, setMonth] = useState(todayKey());
  const [open, setOpen] = useState(false);

  const monthRows = useMemo(
    () => data.installments.filter((i) => monthKey(i.dueDate) === month),
    [data.installments, month]
  );
  const total = monthRows.reduce((a, i) => a + Number(i.amount), 0);
  const paid = monthRows.filter((i) => i.status === 'PAGO').reduce((a, i) => a + Number(i.amount), 0);
  const overdueAll = data.installments.filter((i) => i.status === 'ATRASADO');
  const overdueTotal = overdueAll.reduce((a, i) => a + Number(i.amount), 0);

  const byAsset = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of monthRows) {
      const key = i.tractor?.plate ?? i.trailer?.plate ?? '—';
      m.set(key, (m.get(key) ?? 0) + Number(i.amount));
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [monthRows]);

  const kpi = (label: string, value: string, tone = '') => (
    <div className={`${cardCls} p-4`}>
      <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-black ${tone}`}>{value}</p>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button onClick={() => setMonth((m) => shiftMonth(m, -1))} className={`${secondaryBtn} !min-h-9 !px-2`} aria-label="Mês anterior">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="min-w-44 text-center text-sm font-extrabold capitalize">{monthLabel(month)}</span>
          <button onClick={() => setMonth((m) => shiftMonth(m, 1))} className={`${secondaryBtn} !min-h-9 !px-2`} aria-label="Próximo mês">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <button onClick={() => setOpen(true)} className={primaryBtn}>
          <Plus className="w-4 h-4" /> Novo financiamento / consórcio
        </button>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {kpi('Custo fixo do mês (parcelas)', formatBRL(total), 'text-emerald-600 dark:text-emerald-400')}
        {kpi('Já pago', formatBRL(paid))}
        {kpi('A pagar no mês', formatBRL(total - paid), 'text-amber-600 dark:text-amber-400')}
        {kpi(`Em atraso (${overdueAll.length})`, formatBRL(overdueTotal), overdueAll.length ? 'text-rose-600 dark:text-rose-400' : '')}
      </div>

      {byAsset.length > 0 && (
        <div className={`${cardCls} p-4`}>
          <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Impacto por veículo no mês</p>
          <div className="flex flex-wrap gap-2">
            {byAsset.map(([plate, v]) => (
              <span key={plate} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold">
                {plate}: {formatBRL(v)}
              </span>
            ))}
          </div>
        </div>
      )}

      {monthRows.length === 0 ? (
        <EmptyState text="Nenhuma parcela com vencimento neste mês." />
      ) : (
        <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
          {monthRows.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Landmark className="w-5 h-5 text-slate-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-extrabold truncate">{i.description}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {i.tractor?.plate ?? i.trailer?.plate} • Parcela {i.installmentNumber}/{i.totalInstallments} • Vence{' '}
                  {formatDate(i.dueDate)}
                  {i.barcodeOrNotes ? ` • ${i.barcodeOrNotes}` : ''}
                </p>
              </div>
              <strong className="text-base">{formatBRL(Number(i.amount))}</strong>
              <Badge tone={i.status === 'PAGO' ? 'green' : i.status === 'ATRASADO' ? 'red' : 'amber'}>
                {i.status === 'PAGO' ? 'Pago' : i.status === 'ATRASADO' ? 'Atrasado' : 'Pendente'}
              </Badge>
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
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm('Excluir esta parcela?')) void run(() => call(`/api/installments/${i.id}`, 'DELETE'));
                }}
                className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                aria-label="Excluir parcela"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {open && (
        <InstallmentModal
          data={data}
          busy={busy}
          onClose={() => setOpen(false)}
          onSave={async (body) => {
            const ok = await run(() => call('/api/installments', 'POST', body));
            if (ok) setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function InstallmentModal({
  data,
  busy,
  onClose,
  onSave,
}: {
  data: Payload;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const [assetType, setAssetType] = useState<'TRACTOR' | 'TRAILER'>('TRACTOR');
  const [assetId, setAssetId] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [firstDueDate, setFirstDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [startNumber, setStartNumber] = useState('1');
  const [total, setTotal] = useState('48');
  const [count, setCount] = useState('12');
  const [notes, setNotes] = useState('');

  const assets = assetType === 'TRACTOR' ? data.tractors.map((t) => ({ id: t.id, label: t.plate })) : data.trailers.map((t) => ({ id: t.id, label: t.plate }));
  const remaining = Math.max(0, (Number(total) || 0) - (Number(startNumber) || 1) + 1);

  return (
    <Modal
      size="md"
      title="Novo financiamento / consórcio"
      subtitle="Gera as parcelas mensais a partir da parcela e do vencimento informados."
      onClose={onClose}
    >
      <form
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            assetType,
            assetId,
            description,
            amount: Number(amount),
            firstDueDate,
            startNumber: Number(startNumber) || 1,
            totalInstallments: Number(total) || 1,
            count: Math.min(Number(count) || 1, remaining || 1),
            barcodeOrNotes: notes || null,
          });
        }}
      >
        <Field label="Veículo">
          <select
            className={inputCls}
            value={assetType}
            onChange={(e) => {
              setAssetType(e.target.value as 'TRACTOR' | 'TRAILER');
              setAssetId('');
            }}
          >
            <option value="TRACTOR">Cavalo mecânico</option>
            <option value="TRAILER">Carroceria / implemento</option>
          </select>
        </Field>
        <Field label="Placa *">
          <select required className={inputCls} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
            <option value="">Selecione…</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Descrição *" className="col-span-2">
          <input
            required
            className={inputCls}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Financiamento Banco Mercedes / Consórcio Randon"
          />
        </Field>
        <Field label="Valor da parcela (R$) *">
          <input required type="number" step="0.01" min="0.01" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="1º vencimento *">
          <input required type="date" className={inputCls} value={firstDueDate} onChange={(e) => setFirstDueDate(e.target.value)} />
        </Field>
        <Field label="Começa na parcela nº">
          <input type="number" min={1} className={inputCls} value={startNumber} onChange={(e) => setStartNumber(e.target.value)} />
        </Field>
        <Field label="Total de parcelas">
          <input type="number" min={1} className={inputCls} value={total} onChange={(e) => setTotal(e.target.value)} />
        </Field>
        <Field label="Quantas gerar agora" hint={`Restam ${remaining} até o fim do contrato`}>
          <input type="number" min={1} max={120} className={inputCls} value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label="Código de barras / obs.">
          <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy || !assetId} className={primaryBtn}>
            Gerar parcelas
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* =====================================================================
   ABA 3 — RASCUNHOS DE ABASTECIMENTO (foto + KM enviados pelo motorista)
   ===================================================================== */
function DraftsTab({ data, busy, run }: { data: Payload; busy: boolean; run: RunFn }) {
  const [editing, setEditing] = useState<Draft | null>(null);

  const openPhoto = async (id: string) => {
    try {
      const { url } = await call<{ url: string | null }>(`/api/fuel-drafts/${id}`, 'GET');
      if (url) window.open(url, '_blank', 'noopener');
      else alert('Sem foto neste rascunho.');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Erro ao abrir a foto.');
    }
  };

  if (data.drafts.length === 0)
    return <EmptyState text="Nenhum rascunho pendente. Quando um motorista enviar só foto + KM, aparece aqui para você completar." />;

  return (
    <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
      {data.drafts.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">
              {d.truck.plate} • {d.driver.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {new Date(d.date).toLocaleString('pt-BR')} • KM informado {d.odometer.toLocaleString('pt-BR')}
            </p>
          </div>
          {d.receiptPhotoUrl && (
            <button onClick={() => openPhoto(d.id)} className={`${secondaryBtn} !min-h-8 !text-xs`}>
              <Camera className="w-3.5 h-3.5" /> Ver cupom
            </button>
          )}
          <button onClick={() => setEditing(d)} className={`${primaryBtn} !min-h-8 !text-xs`}>
            Completar
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (confirm('Descartar este rascunho?')) void run(() => call(`/api/fuel-drafts/${d.id}`, 'DELETE'));
            }}
            className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
            aria-label="Descartar rascunho"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}

      {editing && (
        <DraftModal
          draft={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={async (b) => {
            const ok = await run(() => call(`/api/fuel-drafts/${editing.id}`, 'PATCH', b));
            if (ok) setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function DraftModal({
  draft,
  busy,
  onClose,
  onSave,
}: {
  draft: Draft;
  busy: boolean;
  onClose: () => void;
  onSave: (b: Record<string, unknown>) => void;
}) {
  const [odometer, setOdometer] = useState(String(draft.odometer));
  const [liters, setLiters] = useState('');
  const [total, setTotal] = useState('');
  const [station, setStation] = useState('Posto Rodovia');
  return (
    <Modal size="md" title={`Completar abastecimento ${draft.truck.plate}`} subtitle={`Motorista: ${draft.driver.name}`} onClose={onClose}>
      <form
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            odometer: Number(odometer),
            liters: Number(liters),
            totalAmount: Number(total),
            gasStationName: station,
          });
        }}
      >
        <Field label="Hodômetro (km)">
          <input required type="number" className={inputCls} value={odometer} onChange={(e) => setOdometer(e.target.value)} />
        </Field>
        <Field label="Posto">
          <input required className={inputCls} value={station} onChange={(e) => setStation(e.target.value)} />
        </Field>
        <Field label="Litros">
          <input required type="number" step="0.01" min="0.01" className={inputCls} value={liters} onChange={(e) => setLiters(e.target.value)} />
        </Field>
        <Field label="Valor total (R$)">
          <input required type="number" step="0.01" min="0.01" className={inputCls} value={total} onChange={(e) => setTotal(e.target.value)} />
        </Field>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy} className={primaryBtn}>
            Validar e lançar
          </button>
        </div>
      </form>
    </Modal>
  );
}
