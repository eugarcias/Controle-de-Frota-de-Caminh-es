'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Truck as TruckIcon,
  Link2,
  Unlink,
  Plus,
  Trash2,
  AlertTriangle,
  Loader2,
  Camera,
  History,
  Container,
  Pencil,
} from 'lucide-react';
import {
  Badge,
  EmptyState,
  Field,
  Modal,
  cardCls,
  inputCls,
  newId,
  primaryBtn,
  secondaryBtn,
} from '@/components/ui';
import type { Truck, TruckStatus } from '@/types';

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
  tankCapacityLiters: number;
  initialOdometer: number;
  currentOdometer: number;
  renavam?: string | null;
  chassis?: string | null;
  status: 'ATIVO' | 'MANUTENCAO' | 'PARADO';
  createdAt?: string;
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
  drafts: Draft[];
}

interface FleetSetsProps {
  onAddTruck: (t: Truck) => Promise<Truck | null>;
  onUpdateTruck: (id: string, patch: Partial<Truck>) => Promise<Truck | null>;
  onRemoveTruck: (id: string) => Promise<boolean>;
  onReloadStore: () => Promise<void>;
}

const PLATE_RE = /^[A-Z]{3}-?[0-9][A-Z0-9][0-9]{2}$/;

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

type SubTab = 'sets' | 'vehicles' | 'drafts';

export function FleetSetsView({ onAddTruck, onUpdateTruck, onRemoveTruck, onReloadStore }: FleetSetsProps) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<SubTab>('sets');
  const [busy, setBusy] = useState(false);

  const [tractorModal, setTractorModal] = useState<Tractor | 'new' | null>(null);
  const [trailerModal, setTrailerModal] = useState<Trailer | 'new' | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await call<Payload>('/api/fleet-sets', 'GET'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar a frota.');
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

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Minha Frota & Engates</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Cadastro completo de Cavalos Mecânicos (frente), Carrocerias (traseira) e conjuntos engatados em tempo real.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setTractorModal('new')} className={primaryBtn}>
            <Plus className="w-4 h-4" /> Novo Cavalo Mecânico
          </button>
          <button onClick={() => setTrailerModal('new')} className={secondaryBtn}>
            <Plus className="w-4 h-4" /> Nova Carroceria
          </button>
        </div>
      </header>

      <div className="flex gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 w-fit">
        {(
          [
            ['sets', `Conjuntos & Engates (${data.tractors.length})`],
            ['vehicles', `Cadastro Cavalo & Carroceria (${data.tractors.length + data.trailers.length})`],
            ['drafts', `Rascunhos Diesel${data.drafts.length ? ` (${data.drafts.length})` : ''}`],
          ] as [SubTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
              tab === id
                ? 'bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-4 py-3 text-sm font-semibold text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {tab === 'sets' && (
        <SetsTab
          data={data}
          busy={busy}
          run={run}
          onEditTractor={(t) => setTractorModal(t)}
          onEditTrailer={(tr) => setTrailerModal(tr)}
          onNewTractor={() => setTractorModal('new')}
          onNewTrailer={() => setTrailerModal('new')}
        />
      )}

      {tab === 'vehicles' && (
        <VehiclesRegistryTab
          data={data}
          busy={busy}
          run={run}
          onNewTractor={() => setTractorModal('new')}
          onEditTractor={(t) => setTractorModal(t)}
          onDeleteTractor={async (t) => {
            if (!confirm(`Excluir o cavalo mecânico ${t.plate}?`)) return;
            setBusy(true);
            try {
              const ok = await onRemoveTruck(t.id);
              if (ok) await load();
            } finally {
              setBusy(false);
            }
          }}
          onNewTrailer={() => setTrailerModal('new')}
          onEditTrailer={(tr) => setTrailerModal(tr)}
        />
      )}

      {tab === 'drafts' && (
        <DraftsTab
          data={data}
          busy={busy}
          run={async (fn) => {
            const ok = await run(fn);
            if (ok) await onReloadStore();
            return ok;
          }}
        />
      )}

      {tractorModal && (
        <TractorModal
          tractors={data.tractors}
          initial={tractorModal === 'new' ? null : tractorModal}
          onClose={() => setTractorModal(null)}
          onSave={async (truckPayload) => {
            if (tractorModal === 'new') {
              const created = await onAddTruck(truckPayload);
              if (created) {
                await load();
                setTractorModal(null);
              }
            } else {
              const updated = await onUpdateTruck(tractorModal.id, truckPayload);
              if (updated) {
                await load();
                setTractorModal(null);
              }
            }
          }}
        />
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

type RunFn = (fn: () => Promise<unknown>) => Promise<boolean>;

/* =====================================================================
   ABA 1 — CONJUNTOS / ENGATES EM TEMPO REAL
   ===================================================================== */
function SetsTab({
  data,
  busy,
  run,
  onEditTractor,
  onEditTrailer,
  onNewTractor,
  onNewTrailer,
}: {
  data: Payload;
  busy: boolean;
  run: RunFn;
  onEditTractor: (t: Tractor) => void;
  onEditTrailer: (tr: Trailer) => void;
  onNewTractor: () => void;
  onNewTrailer: () => void;
}) {
  const [couplingFor, setCouplingFor] = useState<Tractor | null>(null);

  const tractorOf = (trailerId: string) => data.tractors.find((t) => t.currentTrailerId === trailerId);
  const free = data.trailers.filter((t) => !tractorOf(t.id));

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Conjuntos Ativos ({data.tractors.length})
          </h2>
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            {free.length} carroceria(s) livre(s) no pátio
          </span>
        </div>

        {data.tractors.length === 0 ? (
          <div className={`${cardCls} p-8 text-center space-y-3`}>
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Nenhum cavalo mecânico cadastrado ainda.
            </p>
            <div className="flex justify-center gap-2">
              <button onClick={onNewTractor} className={primaryBtn}>
                <Plus className="w-4 h-4" /> Cadastrar Cavalo Mecânico
              </button>
              <button onClick={onNewTrailer} className={secondaryBtn}>
                <Plus className="w-4 h-4" /> Cadastrar Carroceria
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {data.tractors.map((t) => (
              <article key={t.id} className={`${cardCls} overflow-hidden`}>
                <div className="grid grid-cols-2">
                  {/* FRENTE */}
                  <div className="p-4 bg-gradient-to-br from-emerald-500/15 to-transparent border-r border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                        Frente • Cavalo
                      </p>
                      <button
                        type="button"
                        onClick={() => onEditTractor(t)}
                        className="text-slate-400 hover:text-emerald-500 p-1"
                        title="Editar cavalo mecânico"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xl font-black tracking-wide text-slate-900 dark:text-white">
                      <TruckIcon className="w-5 h-5 text-emerald-500 shrink-0" /> {t.plate}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      {[t.brand, t.model].filter(Boolean).join(' ')} {t.year ? `• ${t.year}` : ''}
                    </p>
                    <p className="mt-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      {t.currentOdometer.toLocaleString('pt-BR')} km
                    </p>
                  </div>

                  {/* TRASEIRA */}
                  <div className="p-4 bg-gradient-to-bl from-slate-500/10 to-transparent">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500 dark:text-slate-300">
                        Traseira • Carroceria
                      </p>
                      {t.currentTrailer && (
                        <button
                          type="button"
                          onClick={() => onEditTrailer(t.currentTrailer!)}
                          className="text-slate-400 hover:text-emerald-500 p-1"
                          title="Editar carroceria"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {t.currentTrailer ? (
                      <>
                        <p className="mt-1 flex items-center gap-1.5 text-xl font-black tracking-wide text-slate-900 dark:text-white">
                          <Container className="w-5 h-5 text-emerald-400 shrink-0" /> {t.currentTrailer.plate}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {TYPE_LABEL[t.currentTrailer.type]} • {t.currentTrailer.axles} eixos
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 text-sm font-bold text-amber-600 dark:text-amber-400">
                        Sem carroceria engatada
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex gap-2 p-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    disabled={busy}
                    onClick={() => setCouplingFor(t)}
                    className={`${primaryBtn} flex-1 !min-h-10 !text-xs`}
                  >
                    <Link2 className="w-4 h-4" /> {t.currentTrailer ? 'Trocar engate' : 'Engatar'}
                  </button>
                  {t.currentTrailer && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(() => call('/api/fleet-sets/coupling', 'POST', { tractorId: t.id, trailerId: null }))
                      }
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
        <h2 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          <History className="w-4 h-4" /> Histórico de Engates
        </h2>
        {data.history.length === 0 ? (
          <EmptyState text="Nenhum engate registrado ainda." />
        ) : (
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-300">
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
                      {h.uncoupledAt ? (
                        new Date(h.uncoupledAt).toLocaleString('pt-BR')
                      ) : (
                        <Badge tone="green">Atual</Badge>
                      )}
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
            {data.trailers.length === 0 && (
              <div className="text-center py-6 space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">Cadastre uma carroceria primeiro.</p>
                <button
                  type="button"
                  onClick={() => {
                    setCouplingFor(null);
                    onNewTrailer();
                  }}
                  className={primaryBtn}
                >
                  <Plus className="w-4 h-4" /> Nova Carroceria
                </button>
              </div>
            )}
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
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-300">
                    {isCurrent ? 'Já engatada aqui' : on ? `Está no ${on.plate}` : 'Livre'}
                  </span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}

/* =====================================================================
   ABA 2 — CADASTRO COMPLETO DE CAVALOS MECÂNICOS E CARROCERIAS
   ===================================================================== */
function VehiclesRegistryTab({
  data,
  busy,
  run,
  onNewTractor,
  onEditTractor,
  onDeleteTractor,
  onNewTrailer,
  onEditTrailer,
}: {
  data: Payload;
  busy: boolean;
  run: RunFn;
  onNewTractor: () => void;
  onEditTractor: (t: Tractor) => void;
  onDeleteTractor: (t: Tractor) => Promise<void>;
  onNewTrailer: () => void;
  onEditTrailer: (tr: Trailer) => void;
}) {
  const tractorOf = (trailerId: string) => data.tractors.find((t) => t.currentTrailerId === trailerId);

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {/* COLUNA 1: CAVALOS MECÂNICOS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <TruckIcon className="w-4 h-4" /> Cavalos Mecânicos ({data.tractors.length})
          </h2>
          <button onClick={onNewTractor} className={`${primaryBtn} !min-h-9 !text-xs`}>
            <Plus className="w-4 h-4" /> Novo Cavalo
          </button>
        </div>

        {data.tractors.length === 0 ? (
          <EmptyState text="Nenhum cavalo mecânico cadastrado." />
        ) : (
          <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
            {data.tractors.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-black text-base text-slate-900 dark:text-white">{t.plate}</p>
                    <Badge tone={t.status === 'ATIVO' ? 'green' : t.status === 'MANUTENCAO' ? 'amber' : 'slate'}>
                      {t.status === 'ATIVO' ? 'Ativo' : t.status === 'MANUTENCAO' ? 'Manutenção' : 'Parado'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {[t.brand, t.model, t.year || null].filter(Boolean).join(' • ')} • Tanque{' '}
                    {t.tankCapacityLiters || 0}L • {t.currentOdometer.toLocaleString('pt-BR')} km
                  </p>
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                    {t.currentTrailer
                      ? `Engatado na carroceria ${t.currentTrailer.plate}`
                      : 'Sem carroceria engatada'}
                  </p>
                </div>

                <button onClick={() => onEditTractor(t)} className={`${secondaryBtn} !min-h-8 !text-xs`}>
                  <Pencil className="w-3.5 h-3.5" /> Editar
                </button>
                <button
                  disabled={busy}
                  onClick={() => void onDeleteTractor(t)}
                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 disabled:opacity-30"
                  aria-label="Excluir cavalo mecânico"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* COLUNA 2: CARROCERIAS / IMPLEMENTOS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Container className="w-4 h-4 text-emerald-400" /> Carrocerias / Implementos ({data.trailers.length})
          </h2>
          <button onClick={onNewTrailer} className={`${primaryBtn} !min-h-9 !text-xs`}>
            <Plus className="w-4 h-4" /> Nova Carroceria
          </button>
        </div>

        {data.trailers.length === 0 ? (
          <EmptyState text="Nenhuma carroceria cadastrada." />
        ) : (
          <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
            {data.trailers.map((tr) => {
              const on = tractorOf(tr.id);
              return (
                <div key={tr.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-black text-base text-slate-900 dark:text-white">{trailerLabel(tr)}</p>
                      <Badge tone={tr.status === 'ATIVO' ? 'green' : tr.status === 'MANUTENCAO' ? 'amber' : 'slate'}>
                        {tr.status === 'PATIO' ? 'Pátio' : tr.status === 'MANUTENCAO' ? 'Manutenção' : 'Ativo'}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {[tr.brand, tr.year || null].filter(Boolean).join(' • ') || 'Marca/ano não informados'}
                    </p>
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mt-0.5">
                      {on ? `Engatada no cavalo ${on.plate}` : 'Livre no pátio'}
                    </p>
                  </div>

                  <button onClick={() => onEditTrailer(tr)} className={`${secondaryBtn} !min-h-8 !text-xs`}>
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                  <button
                    disabled={busy || !!on}
                    title={on ? 'Desengate antes de excluir' : 'Excluir'}
                    onClick={() => {
                      if (confirm(`Excluir a carroceria ${tr.plate}?`))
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
    </div>
  );
}

/* =====================================================================
   MODAIS DE CADASTRO (CAVALO MECÂNICO & CARROCERIA)
   ===================================================================== */
function TractorModal({
  tractors,
  initial,
  onClose,
  onSave,
}: {
  tractors: Tractor[];
  initial: Tractor | null;
  onClose: () => void;
  onSave: (t: Truck) => Promise<void>;
}) {
  const [plate, setPlate] = useState(initial?.plate ?? '');
  const [brand, setBrand] = useState(initial?.brand ?? 'Volvo');
  const [model, setModel] = useState(initial?.model ?? '');
  const [year, setYear] = useState(String(initial?.year ?? new Date().getFullYear()));
  const [tankCapacityLiters, setTankCapacityLiters] = useState(
    String(initial?.tankCapacityLiters || 600)
  );
  const [currentOdometer, setCurrentOdometer] = useState(String(initial?.currentOdometer ?? 0));
  const [status, setStatus] = useState<TruckStatus>(initial?.status ?? 'ATIVO');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const cleanPlate = plate.trim().toUpperCase();
    if (!PLATE_RE.test(cleanPlate)) {
      return setErr('Placa inválida. Digite no formato ABC-1234 ou ABC-1D23.');
    }
    const norm = (p: string) => p.replace('-', '').toUpperCase();
    if (tractors.some((t) => t.id !== initial?.id && norm(t.plate) === norm(cleanPlate))) {
      return setErr('Já existe um cavalo mecânico cadastrado com esta placa.');
    }
    const odo = Number(currentOdometer) || 0;
    setSaving(true);
    try {
      await onSave({
        id: initial?.id ?? newId(),
        plate: cleanPlate,
        brand: brand.trim() || 'Volvo',
        model: model.trim() || 'Não informado',
        year: Number(year) || new Date().getFullYear(),
        tankCapacityLiters: Number(tankCapacityLiters) || 600,
        initialOdometer: initial ? initial.initialOdometer : odo,
        currentOdometer: odo,
        status,
        createdAt: initial?.createdAt ?? new Date().toISOString(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      size="lg"
      title={initial ? `Editar Cavalo Mecânico ${initial.plate}` : 'Novo Cavalo Mecânico'}
      subtitle="Unidade tratora (frente do conjunto)"
      onClose={onClose}
    >
      <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Field label="Placa do Cavalo *">
          <input
            required
            maxLength={8}
            className={`${inputCls} uppercase font-bold`}
            value={plate}
            onChange={(e) => setPlate(e.target.value)}
            placeholder="ABC-1D23"
          />
        </Field>
        <Field label="Marca *">
          <input
            required
            className={inputCls}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="Volvo, Scania, Mercedes…"
          />
        </Field>
        <Field label="Modelo *">
          <input
            required
            className={inputCls}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="FH 540, R 450, Actros…"
          />
        </Field>
        <Field label="Ano">
          <input
            required
            type="number"
            min={1980}
            max={2035}
            className={inputCls}
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </Field>
        <Field label="Capacidade do Tanque (L)">
          <input
            required
            type="number"
            min={50}
            className={inputCls}
            value={tankCapacityLiters}
            onChange={(e) => setTankCapacityLiters(e.target.value)}
          />
        </Field>
        <Field label="Hodômetro Atual (KM)">
          <input
            required
            type="number"
            min={0}
            className={inputCls}
            value={currentOdometer}
            onChange={(e) => setCurrentOdometer(e.target.value)}
          />
        </Field>
        <Field label="Situação do Cavalo Mecânico" className="sm:col-span-3">
          <select
            className={inputCls}
            value={status}
            onChange={(e) => setStatus(e.target.value as TruckStatus)}
          >
            <option value="ATIVO">Ativo (Rodando normalmente)</option>
            <option value="MANUTENCAO">Em Manutenção (Na oficina)</option>
            <option value="PARADO">Parado / Reserva</option>
          </select>
        </Field>

        {err && (
          <p className="sm:col-span-3 text-xs font-bold text-rose-700 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-200 border border-rose-200 dark:border-rose-800 p-3 rounded-xl">
            {err}
          </p>
        )}

        <div className="sm:col-span-3 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={saving} className={primaryBtn}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {initial ? 'Salvar Alterações' : 'Cadastrar Cavalo'}
          </button>
        </div>
      </form>
    </Modal>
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
    <Modal
      size="md"
      title={initial ? `Editar Carroceria ${initial.plate}` : 'Nova Carroceria / Implemento'}
      subtitle="Unidade traseira (baú, sider, graneleiro, caçamba, etc.)"
      onClose={onClose}
    >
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
          <input
            required
            className={`${inputCls} uppercase font-bold`}
            value={f.plate}
            onChange={set('plate')}
            placeholder="XYZ-9W88"
          />
        </Field>
        <Field label="Tipo de Carroceria">
          <select className={inputCls} value={f.type} onChange={set('type')}>
            {Object.entries(TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Número de Eixos">
          <input type="number" min={1} max={9} className={inputCls} value={f.axles} onChange={set('axles')} />
        </Field>
        <Field label="Situação">
          <select className={inputCls} value={f.status} onChange={set('status')}>
            <option value="ATIVO">Ativo</option>
            <option value="MANUTENCAO">Em Manutenção</option>
            <option value="PATIO">No Pátio</option>
          </select>
        </Field>
        <Field label="Marca / Fabricante">
          <input className={inputCls} value={f.brand} onChange={set('brand')} placeholder="Randon, Guerra, Librelato…" />
        </Field>
        <Field label="Ano">
          <input type="number" className={inputCls} value={f.year} onChange={set('year')} placeholder="2022" />
        </Field>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button disabled={busy} className={primaryBtn}>
            {initial ? 'Salvar Alterações' : 'Cadastrar Carroceria'}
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
    return (
      <EmptyState text="Nenhum rascunho pendente. Quando um motorista enviar só foto + KM, aparece aqui para você validar." />
    );

  return (
    <div className={`${cardCls} divide-y divide-slate-100 dark:divide-slate-800`}>
      {data.drafts.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">
              {d.truck.plate} • {d.driver.name}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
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
              if (confirm('Descartar este rascunho?'))
                void run(() => call(`/api/fuel-drafts/${d.id}`, 'DELETE'));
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
    <Modal
      size="md"
      title={`Completar abastecimento ${draft.truck.plate}`}
      subtitle={`Motorista: ${draft.driver.name}`}
      onClose={onClose}
    >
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
          <input
            required
            type="number"
            className={inputCls}
            value={odometer}
            onChange={(e) => setOdometer(e.target.value)}
          />
        </Field>
        <Field label="Posto">
          <input required className={inputCls} value={station} onChange={(e) => setStation(e.target.value)} />
        </Field>
        <Field label="Litros">
          <input
            required
            type="number"
            step="0.01"
            min="0.01"
            className={inputCls}
            value={liters}
            onChange={(e) => setLiters(e.target.value)}
          />
        </Field>
        <Field label="Valor total (R$)">
          <input
            required
            type="number"
            step="0.01"
            min="0.01"
            className={inputCls}
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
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
