'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Fuel,
  Receipt,
  Gauge,
  LogOut,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Camera,
  X,
  WifiOff,
  LayoutDashboard,
  Truck as TruckIcon,
  RefreshCw,
  Package,
  MapPin,
  Play,
  Flag,
  Plus,
  Utensils,
  Milestone,
  Users,
  Wrench,
  ParkingSquare,
  BedDouble,
  MoreHorizontal,
  ArrowRight,
  Calendar,
  CalendarClock,
  BellRing,
  Pencil,
  MessageSquare,
  Clock,
  Sun,
  Moon,
  Award,
  FileText,
  Printer,
  ChevronRight,
  TrendingUp,
} from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { ProfileModal } from '@/components/ProfileModal';
import { getDriverRank, DRIVER_RANKS } from '@/lib/gamification';
import { createSupabaseBrowser } from '@/lib/supabase/browser';
import { formatBRL, formatDate } from '@/components/ui';
import {
  compressImageToDataUrl,
  enqueue,
  flushQueue,
  isNetworkError,
  queueSize,
} from '@/lib/offlineQueue';

interface DriverTruck {
  id: string;
  plate: string;
  model: string;
  brand?: string;
  currentOdometer: number;
  currentTrailer?: { id: string; plate: string; type: string; axles: number } | null;
}

interface DriverTrip {
  id: string;
  truckId: string;
  driverId?: string;
  origin: string;
  destination: string;
  customerName: string;
  cargoDescription?: string | null;
  cargoWeightKg?: number | null;
  initialKm?: number;
  finalKm?: number | null;
  distanceKm?: number | null;
  status: string;
  startDate?: string;
  tollCosts?: number;
  loadingUnloadingCosts?: number;
  otherExpenses?: number;
  notes?: string | null;
  endDate?: string | null;
  /** Comissão do motorista na viagem (R$) */
  commission?: number;
  /** true = calculada pelo % padrão; false = definida pelo admin */
  commissionIsEstimate?: boolean;
}

interface ScheduledLoadItem {
  id: string;
  truckId?: string | null;
  driverId?: string | null;
  customerName: string;
  origin: string;
  destination: string;
  cargoDescription: string;
  cargoWeightKg: number;
  pickupDate: string;
  deliveryDate?: string | null;
  distanceKm: number;
  status?: string;
  notes?: string | null;
  commission?: number;
  commissionIsEstimate?: boolean;
}

interface DriverExpenseItem {
  id: string;
  tripId?: string | null;
  truckId?: string | null;
  date: string;
  category: string;
  amount: number;
  description: string;
  receiptPhotoUrl: string | null;
}

interface DriverFuelItem {
  id: string;
  truckId: string;
  date: string;
  odometer: number;
  liters: number;
  totalAmount: number;
  pricePerLiter?: number;
}

interface Ctx {
  userName: string;
  avatarUrl?: string | null;
  canChangeTruck?: boolean;
  role?: 'ADMIN' | 'DRIVER';
  driver: {
    id: string;
    name: string;
    cnhExpiry: string | null;
    commissionPercent?: number;
    avatarUrl?: string | null;
  } | null;
  preferredTruckId?: string | null;
  trucks: DriverTruck[];
  trips: DriverTrip[];
  recentTrips?: DriverTrip[];
  tripHistory?: DriverTrip[];
  scheduledLoads?: ScheduledLoadItem[];
  expenses: DriverExpenseItem[];
  recentFuelLogs?: DriverFuelItem[];
}

const CTX_CACHE_KEY = 'vsm.driver.ctx.v6';
const PREF_TRUCK_KEY = 'vsm.driver.preferredTruckId.v2';
const SEEN_SCHEDULES_KEY = 'vsm.driver.seenSchedules.v1';

const CATEGORIES = [
  { value: 'ALIMENTACAO', label: 'Alimentação', short: 'Refeição', icon: Utensils },
  { value: 'PEDAGIO', label: 'Pedágio', short: 'Pedágio', icon: Milestone },
  { value: 'CHAPA', label: 'Chapa / Ajudante', short: 'Chapa', icon: Users },
  { value: 'BORRACHARIA', label: 'Borracharia / Pneu', short: 'Borracharia', icon: Wrench },
  { value: 'ESTACIONAMENTO', label: 'Estacionamento / Pátio', short: 'Pátio', icon: ParkingSquare },
  { value: 'HOSPEDAGEM', label: 'Pernoite / Hotel', short: 'Pernoite', icon: BedDouble },
  { value: 'OUTROS', label: 'Outros Gastos', short: 'Outros', icon: MoreHorizontal },
];

const QUICK_CARGO_SUGGESTIONS = [
  'Soja em Grãos',
  'Arroz',
  'Milho',
  'Fertilizante / Adubo',
  'Trigo',
  'Calcário',
  'Carga Geral',
];

const catLabel = (v: string) => CATEGORIES.find((c) => c.value === v)?.label ?? v;

const today = () => new Date().toISOString().slice(0, 10);
const fieldCls =
  'w-full h-12 sm:h-14 text-base font-extrabold px-4 rounded-xl bg-white dark:bg-[#0b111a] text-slate-950 dark:text-white border-2 border-slate-300 dark:border-emerald-500/40 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 dark:focus:border-emerald-400 focus:outline-none transition-colors';
const labelCls =
  'block text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider mb-1.5';
const submitBtnCls =
  'w-full h-14 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 text-sm sm:text-base font-black shadow-lg shadow-emerald-500/25 active:scale-[0.99] transition disabled:opacity-40';

async function postDriverAction(
  url: string,
  body: Record<string, unknown>,
  method: 'POST' | 'PATCH' = 'POST'
): Promise<{ queued?: boolean; deduplicated?: boolean }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine && method === 'POST') {
    const { deduplicated } = enqueue(url, body);
    return { queued: true, deduplicated };
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (isNetworkError(e) && method === 'POST') {
      const { deduplicated } = enqueue(url, body);
      return { queued: true, deduplicated };
    }
    throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Não foi possível concluir. Tente novamente.');
  return data;
}

type Tab = 'home' | 'cargo' | 'agenda' | 'expense' | 'fuel' | 'odometer';

export default function DriverPage() {
  const { theme, toggleTheme } = useTheme();
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [selectedTruckId, setSelectedTruckId] = useState<string>('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [seenScheduleIds, setSeenScheduleIds] = useState<string[]>([]);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SEEN_SCHEDULES_KEY);
      if (raw) setSeenScheduleIds(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  const markScheduleSeen = (ids: string[]) => {
    setSeenScheduleIds((prev) => {
      const next = Array.from(new Set([...prev, ...ids]));
      try {
        localStorage.setItem(SEEN_SCHEDULES_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const applySmartTruckSelection = useCallback((data: Ctx) => {
    if (!data.trucks || data.trucks.length === 0) return;
    try {
      const fixedId =
        data.preferredTruckId && data.trucks.some((t) => t.id === data.preferredTruckId)
          ? data.preferredTruckId
          : null;

      // Se o motorista não pode trocar de caminhão (caminhão fixo definido pelo Admin), força sempre o caminhão fixo
      if (!data.canChangeTruck && fixedId) {
        localStorage.setItem(PREF_TRUCK_KEY, fixedId);
        setSelectedTruckId(fixedId);
        return;
      }

      const savedLocal = localStorage.getItem(PREF_TRUCK_KEY);
      const validSaved =
        savedLocal && data.trucks.some((t) => t.id === savedLocal) ? savedLocal : null;
      const bestId = validSaved || fixedId || data.trucks[0].id;
      setSelectedTruckId((curr) =>
        curr && data.trucks.some((t) => t.id === curr) ? curr : bestId
      );
    } catch {
      setSelectedTruckId(data.trucks[0].id);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const cachedRaw = localStorage.getItem(CTX_CACHE_KEY);
      if (cachedRaw) {
        const cachedData = JSON.parse(cachedRaw) as Ctx;
        setCtx((prev) => prev ?? cachedData);
        applySmartTruckSelection(cachedData);
      }
    } catch {
      /* ignore */
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    try {
      const res = await fetch('/api/driver/context', { cache: 'no-store' });
      const data = (await res.json()) as Ctx & { error?: string };
      if (!res.ok) throw new Error(data?.error || 'Falha ao carregar dados.');
      setCtx(data);
      setLoadError(null);
      try {
        localStorage.setItem(CTX_CACHE_KEY, JSON.stringify(data));
      } catch {
        /* ignore */
      }
      applySmartTruckSelection(data);
    } catch (e) {
      setCtx((current) => {
        if (!current) {
          setLoadError(e instanceof Error ? e.message : 'Sem conexão no momento.');
        }
        return current;
      });
    }
  }, [applySmartTruckSelection]);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        load();
      }
    }, 25000);
    return () => clearInterval(timer);
  }, [load]);

  const notify = (ok: boolean, text: string) => {
    setToast({ ok, text });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => setToast(null), 4500);
  };

  const updateLocalOdometer = (truckId: string, newOdometer: number) => {
    setCtx((prev) => {
      if (!prev) return prev;
      const updated: Ctx = {
        ...prev,
        trucks: prev.trucks.map((t) =>
          t.id === truckId && newOdometer > t.currentOdometer
            ? { ...t, currentOdometer: newOdometer }
            : t
        ),
      };
      try {
        localStorage.setItem(CTX_CACHE_KEY, JSON.stringify(updated));
      } catch {
        /* ignore */
      }
      return updated;
    });
  };

  const handleSelectTruck = (truckId: string) => {
    setSelectedTruckId(truckId);
    try {
      localStorage.setItem(PREF_TRUCK_KEY, truckId);
    } catch {
      /* ignore */
    }
    if (navigator.onLine) {
      fetch('/api/driver/context', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ truckId }),
      }).catch(() => {});
    }
  };

  useEffect(() => {
    setOnline(navigator.onLine);
    setPending(queueSize());

    const sync = async () => {
      const { synced } = await flushQueue();
      setPending(queueSize());
      if (synced > 0) {
        notify(true, `${synced} lançamento(s) sincronizado(s) com sucesso.`);
        load();
      }
    };
    const goOnline = () => {
      setOnline(true);
      sync();
      load();
    };
    const goOffline = () => setOnline(false);
    const onQueue = () => setPending(queueSize());

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener('vsm-queue-change', onQueue);
    sync();
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('vsm-queue-change', onQueue);
    };
  }, [load]);

  const logout = async () => {
    if (!confirm('Deseja sair da sua conta?')) return;
    await createSupabaseBrowser().auth.signOut();
    window.location.assign('/login');
  };

  const activeSchedules = useMemo(() => {
    const myDriverId = ctx?.driver?.id;
    return (ctx?.scheduledLoads ?? []).filter(
      (s) =>
        (s.status ?? 'AGENDADA') === 'AGENDADA' &&
        Boolean(myDriverId) &&
        s.driverId === myDriverId
    );
  }, [ctx?.scheduledLoads, ctx?.driver?.id]);

  const unseenSchedules = useMemo(
    () => activeSchedules.filter((s) => !seenScheduleIds.includes(s.id)),
    [activeSchedules, seenScheduleIds]
  );

  const tabs: { id: Tab; label: string; icon: React.ElementType; badge?: number }[] = [
    { id: 'home', label: 'Início', icon: LayoutDashboard },
    { id: 'cargo', label: 'Carga', icon: Package },
    {
      id: 'agenda',
      label: 'Agenda',
      icon: CalendarClock,
      badge: activeSchedules.length > 0 ? activeSchedules.length : undefined,
    },
    { id: 'expense', label: 'Despesa', icon: Receipt },
    { id: 'fuel', label: 'Abastecer', icon: Fuel },
    { id: 'odometer', label: 'KM', icon: Gauge },
  ];

  const currentTruck =
    ctx?.trucks.find((t) => t.id === selectedTruckId) ?? ctx?.trucks[0] ?? null;

  // Carga em andamento exclusiva deste motorista
  const activeTrip = useMemo(() => {
    if (!ctx?.trips || !ctx?.driver?.id) return null;
    const myTrips = ctx.trips.filter((t) => !t.driverId || t.driverId === ctx.driver?.id);
    return (
      myTrips.find((t) => t.status === 'EM_VIAGEM' && t.truckId === currentTruck?.id) ??
      myTrips.find((t) => t.status === 'EM_VIAGEM') ??
      null
    );
  }, [ctx?.trips, ctx?.driver?.id, currentTruck?.id]);

  // Cálculos de despesas diárias do motorista
  const expenseSummary = useMemo(() => {
    const list = ctx?.expenses ?? [];
    const todayStr = today();
    let todayTotal = 0;
    let activeTripTotal = 0;
    let monthTotal = 0;
    const now = new Date();
    const curMonth = now.getMonth();
    const curYear = now.getFullYear();

    for (const e of list) {
      const val = Number(e.amount) || 0;
      const dStr = (e.date || '').slice(0, 10);
      if (dStr === todayStr) {
        todayTotal += val;
      }
      if (activeTrip && e.tripId === activeTrip.id) {
        activeTripTotal += val;
      }
      const dObj = new Date(e.date);
      if (dObj.getMonth() === curMonth && dObj.getFullYear() === curYear) {
        monthTotal += val;
      }
    }

    return { todayTotal, activeTripTotal, monthTotal };
  }, [ctx?.expenses, activeTrip]);

  return (
    <div className="min-h-[100dvh] bg-slate-100 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 pb-[calc(5.25rem+env(safe-area-inset-bottom))] transition-colors">
      {/* Header com a nova identidade visual VSM Garcia */}
      <header className="sticky top-0 z-30 bg-[#0b111a]/95 backdrop-blur-md text-white px-4 py-3 flex items-center justify-between border-b border-emerald-500/20 shadow-lg shadow-black/40 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-emerald-500/40 bg-[#111926] shadow-md shadow-emerald-500/10 shrink-0">
            <Image
              src="/logo.png"
              alt="VSM Garcia"
              width={512}
              height={512}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  online ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <p className="text-[10px] text-emerald-300/90 font-bold uppercase tracking-wider leading-none">
                {online ? 'Motorista Online' : 'Modo Offline'}
              </p>
            </div>
            <p className="text-sm font-extrabold truncate mt-0.5 text-white">
              {ctx?.driver?.name ?? ctx?.userName ?? 'Carregando…'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Alternar Tema Escuro / Claro */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Alternar tema"
            title={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
            className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-900 transition"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-zinc-400" />
            )}
          </button>

          {/* Botão de Perfil do Motorista com Avatar */}
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            aria-label="Perfil do Motorista"
            title="Meu Perfil e Foto"
            className="p-1 rounded-full text-zinc-300 hover:text-white hover:bg-zinc-900 transition relative"
          >
            {ctx?.avatarUrl || ctx?.driver?.avatarUrl ? (
              <div className="w-7 h-7 rounded-full overflow-hidden border border-emerald-500/60 shrink-0">
                <Image
                  src={ctx.avatarUrl || ctx.driver?.avatarUrl || ''}
                  alt={ctx.userName}
                  width={28}
                  height={28}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-200">
                {(ctx?.userName || 'M').slice(0, 1).toUpperCase()}
              </div>
            )}
          </button>

          {ctx?.role === 'ADMIN' && (
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white text-xs font-bold"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Painel</span>
            </Link>
          )}
          <button
            onClick={logout}
            aria-label="Sair"
            title="Sair"
            className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-900"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Modal de Perfil */}
      <ProfileModal
        isOpen={profileOpen}
        onClose={() => setProfileOpen(false)}
        initialProfile={
          ctx
            ? {
                id: ctx.driver?.id || 'profile',
                name: ctx.driver?.name || ctx.userName,
                email: ctx.userName,
                role: ctx.role || 'DRIVER',
                avatarUrl: ctx.avatarUrl || ctx.driver?.avatarUrl,
                canChangeTruck: ctx.canChangeTruck ?? true,
                driver: ctx.driver
                  ? {
                      id: ctx.driver.id,
                      name: ctx.driver.name,
                      phone: '',
                      avatarUrl: ctx.avatarUrl || ctx.driver.avatarUrl,
                    }
                  : null,
                truck: currentTruck
                  ? {
                      plate: currentTruck.plate,
                      model: currentTruck.model,
                      brand: currentTruck.brand || '',
                    }
                  : null,
              }
            : null
        }
        onProfileUpdated={(upd) => {
          setCtx((prev) =>
            prev
              ? {
                  ...prev,
                  avatarUrl: upd.avatarUrl,
                  userName: upd.name || prev.userName,
                  driver: prev.driver
                    ? { ...prev.driver, name: upd.name || prev.driver.name, avatarUrl: upd.avatarUrl }
                    : null,
                }
              : null
          );
          notify(true, 'Perfil e foto atualizados!');
        }}
      />

      {/* Alerta de confirmação */}
      {toast && (
        <div
          role="status"
          className="fixed top-16 inset-x-4 z-40 mx-auto max-w-md flex items-center gap-2.5 rounded-xl p-3.5 text-sm font-bold shadow-lg border bg-black text-white border-zinc-700"
        >
          {toast.ok ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      <main className="w-full max-w-md mx-auto p-3.5 sm:p-4 space-y-3.5">
        {(!online || pending > 0) && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-xl bg-zinc-200 border border-zinc-300 p-3 text-xs font-semibold text-zinc-900"
          >
            <WifiOff className="w-4 h-4 shrink-0 text-black" />
            <span>
              {!online ? 'Sem internet no momento. ' : ''}
              {pending > 0
                ? `${pending} lançamento(s) aguardando sincronização.`
                : 'Seus lançamentos ficam salvos no celular e são enviados quando o sinal voltar.'}
            </span>
          </div>
        )}

        {loadError && !ctx && (
          <div
            role="alert"
            className="rounded-xl bg-white border border-zinc-300 p-4 text-xs font-semibold text-zinc-900 space-y-2"
          >
            <p>{loadError}</p>
            <button
              onClick={load}
              className="inline-flex items-center gap-1 font-bold underline"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
            </button>
          </div>
        )}

        {!ctx && !loadError && (
          <div className="flex flex-col items-center justify-center py-16 gap-2 text-zinc-700">
            <Loader2 className="w-7 h-7 animate-spin" />
            <span className="text-xs font-semibold">Carregando…</span>
          </div>
        )}

        {ctx && ctx.trucks.length === 0 && (
          <div className="rounded-xl bg-white border border-zinc-300 p-4 text-xs font-medium text-zinc-800">
            Nenhum caminhão ativo liberado. Fale com a administração da frota.
          </div>
        )}

        {ctx && currentTruck && (
          <>
            {/* Notificação ao vivo quando o Admin agenda uma nova carga para o motorista */}
            {unseenSchedules.length > 0 && (
              <div
                role="alert"
                className="rounded-2xl bg-black text-white p-4 border-2 border-emerald-400 shadow-lg space-y-2.5 animate-in fade-in"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-400 text-xs font-extrabold uppercase tracking-wider">
                    <BellRing className="w-4 h-4 animate-bounce shrink-0" />
                    <span>Nova Carga Agendada pela Administração!</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => markScheduleSeen(unseenSchedules.map((s) => s.id))}
                    className="text-zinc-400 hover:text-white p-1"
                    aria-label="Fechar aviso"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {unseenSchedules.slice(0, 2).map((s) => {
                  const dt = new Date(s.pickupDate).toLocaleString('pt-BR', {
                    timeZone: 'UTC',
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div
                      key={s.id}
                      className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-emerald-300 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {dt}
                        </span>
                        <span className="text-zinc-300 font-bold truncate">{s.customerName}</span>
                      </div>
                      <p className="text-sm font-extrabold text-white">
                        {s.origin} → {s.destination}
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-zinc-300">
                          Carga: <strong className="text-white">{s.cargoDescription}</strong>
                        </p>
                        {Number(s.commission) > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-1 text-xs font-extrabold text-emerald-300">
                            Comissão: {formatBRL(Number(s.commission))}
                          </span>
                        )}
                      </div>
                      {s.notes && (
                        <div className="bg-amber-500/20 border border-amber-400/40 text-amber-200 rounded-lg px-2.5 py-1.5 font-bold">
                          ⚠️ Obs. da Administração: {s.notes}
                        </div>
                      )}
                    </div>
                  );
                })}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      markScheduleSeen(unseenSchedules.map((s) => s.id));
                      setTab('agenda');
                    }}
                    className="flex-1 h-10 rounded-xl bg-emerald-400 text-black font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <CalendarClock className="w-4 h-4" />
                    <span>Abrir Minha Agenda</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => markScheduleSeen(unseenSchedules.map((s) => s.id))}
                    className="px-3 h-10 rounded-xl bg-zinc-800 text-zinc-200 font-bold text-xs"
                  >
                    Ciente
                  </button>
                </div>
              </div>
            )}

            {/* Barra de Caminhão + Resumo Rápido da Carga Atual e Gasto do Dia */}
            <TruckAndStatusHeader
              trucks={ctx.trucks}
              selectedTruck={currentTruck}
              activeTrip={activeTrip}
              todayExpenseTotal={expenseSummary.todayTotal}
              canChangeTruck={ctx.canChangeTruck ?? true}
              onSelectTruck={handleSelectTruck}
              onGoToCargo={() => setTab('cargo')}
              onGoToExpense={() => setTab('expense')}
            />

            {tab === 'home' && (
              <DriverDashboardView
                ctx={ctx}
                activeTrip={activeTrip}
                monthExpenseTotal={expenseSummary.monthTotal}
                onGoTo={(t) => setTab(t)}
              />
            )}

            {tab === 'cargo' && (
              <CargoTabView
                ctx={ctx}
                truck={currentTruck}
                activeTrip={activeTrip}
                activeTripExpenseTotal={expenseSummary.activeTripTotal}
                onDone={(msg, newOdo) => {
                  if (newOdo) updateLocalOdometer(currentTruck.id, newOdo);
                  notify(true, msg);
                  load();
                }}
                onError={(m) => notify(false, m)}
                onOpenExpense={() => setTab('expense')}
                onOpenAgenda={() => setTab('agenda')}
              />
            )}

            {tab === 'agenda' && (
              <AgendaTabView
                ctx={ctx}
                truck={currentTruck}
                onStartSuccess={(msg) => {
                  notify(true, msg);
                  setTab('cargo');
                  load();
                }}
                onError={(m) => notify(false, m)}
              />
            )}

            {tab === 'expense' && (
              <ExpenseTabView
                ctx={ctx}
                truck={currentTruck}
                activeTrip={activeTrip}
                summary={expenseSummary}
                onDone={(m) => {
                  notify(true, m);
                  load();
                }}
                onError={(m) => notify(false, m)}
              />
            )}

            {tab === 'fuel' && (
              <FuelForm
                truck={currentTruck}
                recentLogs={
                  ctx.recentFuelLogs?.filter((f) => f.truckId === currentTruck.id) ?? []
                }
                onDone={(msg, newOdo) => {
                  if (newOdo) updateLocalOdometer(currentTruck.id, newOdo);
                  notify(true, msg);
                  load();
                }}
                onError={(m) => notify(false, m)}
              />
            )}

            {tab === 'odometer' && (
              <OdometerForm
                truck={currentTruck}
                onDone={(msg, newOdo) => {
                  if (newOdo) updateLocalOdometer(currentTruck.id, newOdo);
                  notify(true, msg);
                  load();
                }}
                onError={(m) => notify(false, m)}
              />
            )}
          </>
        )}
      </main>

      {/* Navegação inferior (6 abas diretas e claras) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-[#0b111a]/95 backdrop-blur-md border-t border-slate-200 dark:border-emerald-500/20 grid grid-cols-6 pb-[env(safe-area-inset-bottom)] transition-colors"
        aria-label="Ações do motorista"
      >
        {tabs.map(({ id, label: l, icon: Icon, badge }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[58px] py-2 text-[10px] sm:text-[11px] font-extrabold transition ${
                active
                  ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border-t-2 border-emerald-500 dark:border-emerald-400'
                  : 'text-slate-700 dark:text-slate-200 active:bg-slate-100 dark:active:bg-slate-800/60'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5 shrink-0" />
                {badge && badge > 0 ? (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-black text-[10px] font-extrabold flex items-center justify-center">
                    {badge}
                  </span>
                ) : null}
              </div>
              <span className="truncate max-w-full px-0.5">{l}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/* ---------------- Cabeçalho: Caminhão + Carga Atual + Despesa do Dia ---------------- */

function TruckAndStatusHeader({
  trucks,
  selectedTruck,
  activeTrip,
  todayExpenseTotal,
  canChangeTruck = true,
  onSelectTruck,
  onGoToCargo,
  onGoToExpense,
}: {
  trucks: DriverTruck[];
  selectedTruck: DriverTruck;
  activeTrip: DriverTrip | null;
  todayExpenseTotal: number;
  canChangeTruck?: boolean;
  onSelectTruck: (id: string) => void;
  onGoToCargo: () => void;
  onGoToExpense: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-emerald-500/20 shadow-sm overflow-hidden transition-colors">
      {/* Linha do Caminhão */}
      <div className="p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-400 text-slate-950 shadow-sm shrink-0">
            <TruckIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Conjunto Atual
              </p>
              {!canChangeTruck && (
                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                  Fixo pelo Admin
                </span>
              )}
            </div>
            <p className="text-base font-black text-slate-950 dark:text-white truncate">
              {selectedTruck.plate} — {selectedTruck.model}
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-200 font-bold">
              Painel: {selectedTruck.currentOdometer.toLocaleString('pt-BR')} km
            </p>
            <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
              Carreta: {selectedTruck.currentTrailer ? selectedTruck.currentTrailer.plate : 'nenhuma engatada'}
            </p>
          </div>
        </div>

        {trucks.length > 1 && canChangeTruck && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-900 dark:text-emerald-300 border border-slate-300 dark:border-emerald-500/30 shrink-0 transition"
          >
            {open ? 'Fechar' : 'Trocar'}
          </button>
        )}
      </div>

      {/* Lista de troca de caminhão */}
      {open && trucks.length > 1 && canChangeTruck && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
          <p className="text-xs text-slate-700 dark:text-slate-200 font-medium">
            Selecione o caminhão que está com você:
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {trucks.map((t) => {
              const active = t.id === selectedTruck.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onSelectTruck(t.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between p-3 rounded-lg text-left text-xs font-bold border transition ${
                    active
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 border-emerald-500'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>
                    {t.plate} — {t.model}
                  </span>
                  <span className={active ? 'text-slate-900 font-extrabold' : 'text-slate-700 dark:text-slate-200'}>
                    {t.currentOdometer.toLocaleString('pt-BR')} km
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Faixa Inferior de Status: Carga Atual & Despesa Hoje */}
      <div className="bg-slate-50 dark:bg-[#0b111a]/70 border-t border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={onGoToCargo}
          className="flex items-center gap-2 min-w-0 text-left flex-1"
        >
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              activeTrip ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
            }`}
          />
          <div className="min-w-0">
            {activeTrip ? (
              <>
                <span className="font-extrabold text-slate-950 dark:text-white block truncate">
                  Em Rota: {activeTrip.cargoDescription || 'Carga em Andamento'}
                </span>
                <span className="text-[11px] text-slate-700 dark:text-slate-200 font-semibold block truncate">
                  {activeTrip.origin} → {activeTrip.destination}
                </span>
              </>
            ) : (
              <>
                <span className="font-extrabold text-slate-900 dark:text-white block">
                  Nenhuma carga em rota no momento
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Toque para ver o painel da carga atual
                </span>
              </>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={onGoToExpense}
          className="shrink-0 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-right hover:border-emerald-500 transition"
        >
          <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 block leading-none">
            Gasto Hoje
          </span>
          <span className="text-xs font-extrabold text-slate-900 dark:text-emerald-300">
            {formatBRL(todayExpenseTotal)}
          </span>
        </button>
      </div>
    </div>
  );
}

/* ---------------- ABA 1: CARGA ATUAL (Exclusivamente a carga que o motorista está em rota) ---------------- */

function CargoTabView({
  ctx,
  truck,
  activeTrip,
  activeTripExpenseTotal,
  onDone,
  onError,
  onOpenExpense,
  onOpenAgenda,
}: {
  ctx: Ctx;
  truck: DriverTruck;
  activeTrip: DriverTrip | null;
  activeTripExpenseTotal: number;
  onDone: (msg: string, newOdo?: number) => void;
  onError: (msg: string) => void;
  onOpenExpense: () => void;
  onOpenAgenda: () => void;
}) {
  const [finishing, setFinishing] = useState(false);
  const [finalKm, setFinalKm] = useState('');
  const [finishNotes, setFinishNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const myDriverId = ctx.driver?.id;
  const scheduledCount =
    (ctx.scheduledLoads ?? []).filter(
      (s) => (s.status ?? 'AGENDADA') === 'AGENDADA' && Boolean(myDriverId) && s.driverId === myDriverId
    ).length +
    (ctx.trips ?? []).filter(
      (t) => t.status === 'PLANEJADO' && Boolean(myDriverId) && t.driverId === myDriverId
    ).length;

  const handleFinishCargo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip || busy) return;
    const numFinal = Number(finalKm) || 0;
    if (numFinal > 0 && activeTrip.initialKm && numFinal < activeTrip.initialKm) {
      onError(`O KM final não pode ser menor que o KM inicial (${activeTrip.initialKm} km).`);
      return;
    }

    setBusy(true);
    try {
      await postDriverAction(
        '/api/driver/cargo',
        {
          tripId: activeTrip.id,
          status: 'CONCLUIDO',
          finalKm: numFinal > 0 ? numFinal : undefined,
          notes: finishNotes.trim() || activeTrip.notes || undefined,
        },
        'PATCH'
      );
      setFinishing(false);
      setFinalKm('');
      setFinishNotes('');
      onDone('Entrega concluída com sucesso!', numFinal > 0 ? numFinal : undefined);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao concluir carga.');
    } finally {
      setBusy(false);
    }
  };

  if (!activeTrip) {
    return (
      <div className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/25 p-6 text-center space-y-3.5 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
          <Package className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-black text-slate-950 dark:text-white">
            Nenhuma carga em rota no momento
          </h2>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
            Assim que você estiver em rota com uma carga, os dados do trajeto, produto e sua comissão aparecerão aqui.
          </p>
        </div>
        {scheduledCount > 0 && (
          <button type="button" onClick={onOpenAgenda} className={submitBtnCls}>
            <CalendarClock className="w-5 h-5" />
            <span>VER MINHA AGENDA ({scheduledCount})</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <div className="bg-white dark:bg-[#111926] rounded-2xl border-2 border-emerald-500/50 p-4 shadow-md space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-[11px] font-black uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Em Rota • Carga Atual
            </span>
            <h2 className="text-xl font-black text-slate-950 dark:text-white mt-2">
              {activeTrip.cargoDescription || 'Carga em Trânsito'}
            </h2>
            {activeTrip.customerName && (
              <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200 mt-0.5">
                Cliente: {activeTrip.customerName}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <CommissionTag
              value={activeTrip.commission}
              isEstimate={activeTrip.commissionIsEstimate}
              size="lg"
            />
            {activeTrip.cargoWeightKg ? (
              <span className="bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white font-black text-xs px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700">
                {(activeTrip.cargoWeightKg / 1000).toFixed(1).replace('.', ',')} t
              </span>
            ) : null}
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-[#0b111a] rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center gap-2 text-base font-black text-slate-950 dark:text-white">
            <MapPin className="w-5 h-5 shrink-0 text-emerald-500" />
            <span>{activeTrip.origin}</span>
            <ArrowRight className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{activeTrip.destination}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 font-bold pt-2 border-t border-slate-200 dark:border-slate-800">
            <span>
              KM Saída:{' '}
              <strong className="text-slate-950 dark:text-white">
                {(activeTrip.initialKm || truck.currentOdometer).toLocaleString('pt-BR')} km
              </strong>
            </span>
            <span>
              Despesas na rota:{' '}
              <strong className="text-slate-950 dark:text-emerald-300">
                {formatBRL(activeTripExpenseTotal)}
              </strong>
            </span>
          </div>
        </div>

        {activeTrip.notes && (
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400/70 p-3 text-xs text-amber-950 dark:text-amber-100">
            <MessageSquare className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-black uppercase text-[10px] text-amber-800 dark:text-amber-300 block">
                Observação da Administração
              </span>
              <span className="font-bold text-sm">{activeTrip.notes}</span>
            </div>
          </div>
        )}

        {!finishing ? (
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenExpense}
              className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-950 dark:text-white font-extrabold text-xs flex items-center justify-center gap-1.5 border border-slate-300 dark:border-slate-700 transition"
            >
              <Receipt className="w-4 h-4 text-emerald-500" />
              <span>+ Despesa</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFinishing(true);
                setFinalKm('');
                setFinishNotes(activeTrip.notes || '');
              }}
              className="h-12 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20"
            >
              <Flag className="w-4 h-4" />
              <span>Finalizar Entrega</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleFinishCargo}
            className="bg-slate-50 dark:bg-[#0b111a] rounded-xl p-3.5 space-y-3 border border-slate-300 dark:border-emerald-500/30"
          >
            <p className="text-xs font-black text-slate-950 dark:text-white uppercase">
              Confirmar Entrega / Conclusão da Carga
            </p>
            <div>
              <label className={labelCls}>KM Final no Painel (Opcional)</label>
              <input
                type="number"
                inputMode="numeric"
                className={fieldCls}
                value={finalKm}
                onChange={(e) => setFinalKm(e.target.value)}
                placeholder={`Maior que ${(activeTrip.initialKm || truck.currentOdometer).toLocaleString('pt-BR')} km`}
              />
            </div>
            <div>
              <label className={labelCls}>Observação da Entrega (Opcional)</label>
              <input
                className={fieldCls}
                value={finishNotes}
                onChange={(e) => setFinishNotes(e.target.value)}
                placeholder="Observação final ou ocorrência"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFinishing(false)}
                className="flex-1 h-12 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-extrabold text-slate-900 dark:text-white"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 h-12 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Confirmar Entrega</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/* ---------------- ABA AGENDA: CARGAS PROGRAMADAS PARA O MOTORISTA ---------------- */

function AgendaTabView({
  ctx,
  truck,
  onStartSuccess,
  onError,
}: {
  ctx: Ctx;
  truck: DriverTruck;
  onStartSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const myDriverId = ctx.driver?.id;
  const schedules = useMemo(
    () => (ctx.scheduledLoads ?? []).filter((s) => Boolean(myDriverId) && s.driverId === myDriverId),
    [ctx.scheduledLoads, myDriverId]
  );
  const plannedTrips = useMemo(
    () =>
      (ctx.trips ?? []).filter(
        (t) => t.status === 'PLANEJADO' && Boolean(myDriverId) && t.driverId === myDriverId
      ),
    [ctx.trips, myDriverId]
  );

  const getTruckLabel = (id?: string | null) => {
    if (!id) return truck.plate;
    return ctx.trucks.find((t) => t.id === id)?.plate ?? truck.plate;
  };

  const handleStartSchedule = async (s: ScheduledLoadItem) => {
    if (busyId) return;
    setBusyId(s.id);
    try {
      await postDriverAction('/api/driver/cargo', {
        scheduleId: s.id,
        truckId: s.truckId || truck.id,
        origin: s.origin,
        destination: s.destination,
        customerName: s.customerName,
        cargoDescription: s.cargoDescription,
        cargoWeightKg: s.cargoWeightKg,
        initialKm: truck.currentOdometer,
        notes: s.notes || '',
      });
      onStartSuccess(`Carga "${s.cargoDescription}" iniciada! Boa viagem!`);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Erro ao iniciar carga da agenda.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStartPlanned = async (t: DriverTrip) => {
    if (busyId) return;
    setBusyId(t.id);
    try {
      await postDriverAction('/api/driver/cargo', {
        tripId: t.id,
        truckId: t.truckId || truck.id,
        origin: t.origin,
        destination: t.destination,
        cargoDescription: t.cargoDescription || 'Carga Geral',
        initialKm: truck.currentOdometer,
      });
      onStartSuccess('Viagem iniciada! Boa viagem!');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Erro ao iniciar viagem.');
    } finally {
      setBusyId(null);
    }
  };

  const fmtFullDateTime = (iso: string) =>
    new Date(iso).toLocaleString('pt-BR', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className="space-y-3.5">
      <div className="bg-[#111926] border border-emerald-500/30 text-white rounded-2xl p-4 space-y-1 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
            <CalendarClock className="w-4 h-4" />
            Painel de Agenda do Motorista
          </span>
          <span className="text-xs font-extrabold bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 rounded-full text-emerald-300">
            {schedules.length + plannedTrips.length} programada(s)
          </span>
        </div>
        <h2 className="text-base font-black text-white">Suas Próximas Cargas e Horários</h2>
        <p className="text-xs text-slate-200 font-medium">
          Confira horários de coleta, destinos prontos e recomendações da administração.
        </p>
      </div>

      {schedules.length === 0 && plannedTrips.length === 0 && (
        <div className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/20 p-6 text-center space-y-2">
          <CalendarClock className="w-8 h-8 text-emerald-500 mx-auto" />
          <p className="text-sm font-black text-slate-950 dark:text-white">
            Nenhuma carga agendada para você no momento.
          </p>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Assim que a administração programar uma nova coleta, você receberá um aviso aqui no topo da tela.
          </p>
        </div>
      )}

      {schedules.map((s) => {
        const isInTransit = s.status === 'EM_TRANSITO';
        return (
          <div
            key={s.id}
            className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/25 p-4 space-y-3 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 bg-slate-900 dark:bg-[#0b111a] border border-slate-700 text-white text-xs font-extrabold px-2.5 py-1 rounded-lg">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    {fmtFullDateTime(s.pickupDate)}
                  </span>
                  <span
                    className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md ${
                      isInTransit
                        ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    {isInTransit ? 'Em Trânsito' : 'Agendada'}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-1.5">
                  Cliente: <strong className="text-slate-950 dark:text-white">{s.customerName}</strong> • Caminhão:{' '}
                  <strong className="text-slate-950 dark:text-white">{getTruckLabel(s.truckId)}</strong>
                </p>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <CommissionTag
                  value={s.commission}
                  isEstimate={s.commissionIsEstimate}
                  size="lg"
                />
                {s.cargoWeightKg > 0 && (
                  <span className="text-xs font-black bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-1 rounded-lg text-slate-950 dark:text-white">
                    {(s.cargoWeightKg / 1000).toFixed(1).replace('.', ',')} t
                  </span>
                )}
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-[#0b111a] rounded-xl p-3 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1.5 text-sm font-black text-slate-950 dark:text-white">
                <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{s.origin}</span>
                <ArrowRight className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{s.destination}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between text-xs text-slate-700 dark:text-slate-200 font-semibold pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>
                  Carga: <strong className="text-slate-950 dark:text-white">{s.cargoDescription}</strong>
                </span>
                {s.distanceKm > 0 && (
                  <span>
                    Distância: <strong className="text-slate-950 dark:text-white">{s.distanceKm} km</strong>
                  </span>
                )}
              </div>
            </div>

            {s.notes && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400/70 p-3 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 block">
                    Orientação da Administração
                  </span>
                  <span className="font-bold text-sm">{s.notes}</span>
                </div>
              </div>
            )}

            {!isInTransit && (
              <button
                type="button"
                disabled={busyId === s.id}
                onClick={() => handleStartSchedule(s)}
                className={submitBtnCls}
              >
                {busyId === s.id ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Play className="w-5 h-5" />
                )}
                <span>INICIAR ESTA CARGA AGORA</span>
              </button>
            )}
          </div>
        );
      })}

      {plannedTrips.map((t) => (
        <div
          key={t.id}
          className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/25 p-4 space-y-3 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-extrabold bg-slate-900 dark:bg-[#0b111a] border border-slate-700 text-white px-2.5 py-1 rounded-lg">
                Viagem Planejada • {t.startDate ? formatDate(t.startDate) : 'Hoje'}
              </span>
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block mt-1">
                {t.customerName}
              </span>
            </div>
            <CommissionTag value={t.commission} isEstimate={t.commissionIsEstimate} size="lg" />
          </div>

          <div className="bg-slate-50 dark:bg-[#0b111a] rounded-xl p-3 border border-slate-200 dark:border-slate-800 space-y-1">
            <p className="text-sm font-black text-slate-950 dark:text-white">
              {t.origin} → {t.destination}
            </p>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Carga: <strong className="text-slate-950 dark:text-white">{t.cargoDescription || 'Carga Geral'}</strong>
            </p>
          </div>

          {t.notes && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400/70 p-3 text-xs text-amber-950 dark:text-amber-100">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 block">
                Orientação da Administração
              </span>
              <span className="font-bold">{t.notes}</span>
            </div>
          )}

          <button
            type="button"
            disabled={busyId === t.id}
            onClick={() => handleStartPlanned(t)}
            className={submitBtnCls}
          >
            {busyId === t.id ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Play className="w-5 h-5" />
            )}
            <span>INICIAR VIAGEM</span>
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------------- ABA 2: DESPESA DIÁRIA INTEGRADA DO MOTORISTA ---------------- */

function ExpenseTabView({
  ctx,
  truck,
  activeTrip,
  summary,
  onDone,
  onError,
}: {
  ctx: Ctx;
  truck: DriverTruck;
  activeTrip: DriverTrip | null;
  summary: { todayTotal: number; activeTripTotal: number; monthTotal: number };
  onDone: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [recordId, setRecordId] = useState(() => crypto.randomUUID());
  const [tripId, setTripId] = useState(activeTrip?.id ?? ctx.trips[0]?.id ?? '');
  const [category, setCategory] = useState('ALIMENTACAO');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (activeTrip?.id) {
      setTripId(activeTrip.id);
    }
  }, [activeTrip?.id]);

  const pick = (f: File | null) => {
    setFile(f);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return f ? URL.createObjectURL(f) : null;
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      onError('Informe o valor da despesa.');
      return;
    }

    setBusy(true);
    try {
      let receiptPhotoUrl: string | null = null;
      let offlinePhotoDataUrl: string | undefined;

      if (file) {
        if (navigator.onLine) {
          try {
            const fd = new FormData();
            fd.append('file', file);
            const up = await fetch('/api/driver/upload', { method: 'POST', body: fd });
            if (up.ok) {
              const upData = await up.json().catch(() => ({}));
              receiptPhotoUrl = upData.path ?? null;
            }
          } catch {
            offlinePhotoDataUrl = await compressImageToDataUrl(file).catch(() => undefined);
          }
        } else {
          offlinePhotoDataUrl = await compressImageToDataUrl(file).catch(() => undefined);
        }
      }

      const res = await postDriverAction('/api/driver/expense', {
        id: recordId,
        tripId: tripId || null,
        truckId: truck.id,
        date: `${date}T12:00:00.000Z`,
        category,
        amount: numAmount,
        description: description.trim(),
        receiptPhotoUrl,
        ...(offlinePhotoDataUrl ? { _offlinePhotoDataUrl: offlinePhotoDataUrl } : {}),
      });

      setRecordId(crypto.randomUUID());
      setAmount('');
      setDescription('');
      pick(null);

      if (res.queued) {
        onDone('Despesa diária salva no aparelho.');
      } else {
        onDone('Despesa diária integrada com sucesso!');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao registrar despesa.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Resumo Financeiro Diário do Motorista */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl p-4 shadow-sm bg-gradient-to-br from-emerald-500 to-teal-400 text-slate-950">
          <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-80 block">Despesas de hoje</span>
          <span className="text-xl font-black mt-0.5 block">{formatBRL(summary.todayTotal)}</span>
          <span className="text-[11px] font-semibold opacity-80">Acumulado no dia</span>
        </div>
        <div className="rounded-2xl p-4 shadow-sm bg-white dark:bg-[#111926] border border-zinc-200 dark:border-emerald-500/20">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 block">
            {activeTrip ? 'Gasto na carga atual' : 'Acumulado no mês'}
          </span>
          <span className="text-xl font-black text-black dark:text-white mt-0.5 block">
            {formatBRL(activeTrip ? summary.activeTripTotal : summary.monthTotal)}
          </span>
          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate block">
            {activeTrip ? `${activeTrip.origin} → ${activeTrip.destination}` : 'Total registrado no mês'}
          </span>
        </div>
      </div>

      {/* Formulário de lançamento de despesa */}
      <form
        onSubmit={submit}
        className="bg-white dark:bg-[#111926] rounded-2xl border border-zinc-200 dark:border-emerald-500/20 p-4 space-y-5 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Receipt className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-black dark:text-white leading-tight">Lançar despesa</h2>
            <p className="text-xs text-slate-700 dark:text-slate-200">Vai direto para o acerto da viagem</p>
          </div>
        </div>

        {/* 1. Tipo de gasto */}
        <div>
          <label className={labelCls}>1. Tipo de gasto</label>
          <div className="grid grid-cols-4 gap-2">
            {CATEGORIES.map((c) => {
              const Icon = c.icon;
              const selected = category === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategory(c.value)}
                  aria-pressed={selected}
                  className={`flex flex-col items-center justify-center gap-1.5 py-3 px-1 rounded-2xl border-2 text-[11px] font-extrabold transition active:scale-95 ${
                    selected
                      ? 'bg-emerald-500 text-slate-950 border-emerald-500 shadow-md shadow-emerald-500/30'
                      : 'bg-zinc-50 dark:bg-slate-900/60 text-slate-900 dark:text-white border-zinc-200 dark:border-slate-700'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="truncate max-w-full">{c.short}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Valor em destaque */}
        <div>
          <label className={labelCls}>2. Valor</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
              R$
            </span>
            <input
              required
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              className={`${fieldCls} !h-16 !text-3xl !font-black !pl-14`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
            />
          </div>
          <div className="mt-2 flex gap-2">
            {[10, 20, 50, 100].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAmount(String((Number(amount) || 0) + v))}
                className="flex-1 h-9 rounded-xl border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-900/60 text-xs font-extrabold text-slate-900 dark:text-white active:scale-95 transition"
              >
                +{v}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Data */}
        <div>
          <label className={labelCls}>3. Data</label>
          <div className="grid grid-cols-[auto_auto_1fr] gap-2">
            {[
              ['Hoje', 0],
              ['Ontem', 1],
            ].map(([label, back]) => {
              const d = new Date();
              d.setDate(d.getDate() - Number(back));
              const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              const active = date === iso;
              return (
                <button
                  key={String(label)}
                  type="button"
                  onClick={() => setDate(iso)}
                  className={`h-12 px-4 rounded-xl border-2 text-sm font-extrabold transition ${
                    active
                      ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                      : 'bg-white dark:bg-slate-900/60 text-slate-900 dark:text-white border-zinc-200 dark:border-slate-700'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <input
              required
              type="date"
              max={today()}
              className={`${fieldCls} !h-12`}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        {/* Vínculo com a carga */}
        {ctx.trips.length > 0 && (
          <div>
            <label className={labelCls}>Carga / viagem</label>
            <select className={fieldCls} value={tripId} onChange={(e) => setTripId(e.target.value)}>
              {ctx.trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.cargoDescription ? `${t.cargoDescription}: ` : ''}
                  {t.origin} → {t.destination}
                </option>
              ))}
              <option value="">Despesa avulsa (sem carga)</option>
            </select>
          </div>
        )}

        <div>
          <label className={labelCls}>Observação (opcional)</label>
          <input
            className={fieldCls}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: almoço no posto, pedágio BR-116"
          />
        </div>

        <div>
          <label className={labelCls}>Comprovante (opcional)</label>
          {preview ? (
            <div className="flex items-center gap-3 rounded-2xl bg-zinc-50 dark:bg-slate-900/60 p-2.5 border border-zinc-200 dark:border-slate-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Comprovante" className="w-16 h-16 object-cover rounded-xl border border-zinc-300" />
              <span className="flex-1 text-xs font-bold text-zinc-800 dark:text-slate-200">Foto anexada</span>
              <button
                type="button"
                onClick={() => pick(null)}
                aria-label="Remover foto"
                className="p-2 text-zinc-500 hover:text-black dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <label className="flex h-16 cursor-pointer items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-emerald-500/50 bg-emerald-50 dark:bg-emerald-500/10 text-sm font-extrabold text-emerald-700 dark:text-emerald-300 active:scale-[0.99] transition">
              <Camera className="w-5 h-5" />
              <span>Tirar foto do recibo</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => pick(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full h-14 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 text-base font-black shadow-lg shadow-emerald-500/30 active:scale-[0.99] transition disabled:opacity-40"
        >
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
          <span>{busy ? 'Gravando…' : `SALVAR ${amount ? formatBRL(Number(amount) || 0) : 'DESPESA'}`}</span>
        </button>
      </form>

      {/* Histórico de despesas diárias do motorista */}
      {ctx.expenses.length > 0 && (
        <section className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/25 p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
              Suas Últimas Despesas Lançadas
            </h3>
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {ctx.expenses.length} registro(s)
            </span>
          </div>
          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0b111a] border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5">
            Somente a administração pode editar ou excluir gastos após o lançamento.
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {ctx.expenses.slice(0, 12).map((e) => {
              const linkedTrip = ctx.trips.find((t) => t.id === e.tripId);
              return (
                <div
                  key={e.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-extrabold text-slate-950 dark:text-white block">
                      {catLabel(e.category)}
                    </span>
                    <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                      {formatDate(e.date)}
                      {e.description ? ` • ${e.description}` : ''}
                      {linkedTrip ? ` • ${linkedTrip.origin} → ${linkedTrip.destination}` : ''}
                    </span>
                  </div>
                  <strong className="text-sm font-black text-slate-950 dark:text-emerald-300 shrink-0">
                    {formatBRL(e.amount)}
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------------- ABA 3: ABASTECIMENTO (SOMENTE HODÔMETRO, VALOR TOTAL E FOTO) ---------------- */

function FuelForm({
  truck,
  recentLogs,
  onDone,
  onError,
}: {
  truck: DriverTruck;
  recentLogs: DriverFuelItem[];
  onDone: (msg: string, newOdometer?: number) => void;
  onError: (msg: string) => void;
}) {
  const MAX_JUMP_KM = 2500;
  const [recordId, setRecordId] = useState(() => crypto.randomUUID());
  const [odometer, setOdometer] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [ocrLiters, setOcrLiters] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [askJump, setAskJump] = useState<{ km: number; draft: boolean } | null>(null);

  const lastKm = truck.currentOdometer;
  const numOdo = Number(odometer) || 0;
  const numTotal = Number(totalAmount.replace(',', '.')) || 0;
  const lowerThanLast = lastKm > 0 && numOdo > 0 && numOdo < lastKm;
  const hasPhoto = !!file;

  /** Foto do cupom + leitura automática opcional para ajudar a preencher Valor Total / KM. */
  const pick = async (f: File | null) => {
    setFile(f);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return f ? URL.createObjectURL(f) : null;
    });
    if (!f) {
      setOcrLiters(0);
      return;
    }
    if (!navigator.onLine) return;
    setReading(true);
    try {
      const fd = new FormData();
      fd.append('file', f);
      const res = await fetch('/api/ocr-fuel', { method: 'POST', body: fd });
      if (!res.ok) return;
      let d = await res.json();
      if (d.needsLocalOcr) {
        const Tesseract = (await import('tesseract.js')).default;
        const ocr = await Tesseract.recognize(f, 'por');
        const rawText = ocr?.data?.text ?? '';
        if (rawText.trim()) {
          const parsedRes = await fetch('/api/ocr-fuel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rawOcrText: rawText }),
          });
          if (parsedRes.ok) d = await parsedRes.json();
        }
      }
      if (d.liters && Number(d.liters) > 0) setOcrLiters(Number(d.liters));
      if (d.totalAmount && Number(d.totalAmount) > 0 && !totalAmount) {
        setTotalAmount(String(Number(d.totalAmount)));
      }
      if (d.odometer && Number(d.odometer) > 0 && !odometer) {
        setOdometer(String(Number(d.odometer)));
      }
    } catch {
      /* OCR é opcional */
    } finally {
      setReading(false);
    }
  };

  const reset = () => {
    setRecordId(crypto.randomUUID());
    setOdometer('');
    setTotalAmount('');
    setOcrLiters(0);
    setAskJump(null);
    void pick(null);
  };

  const send = async (draft: boolean) => {
    setBusy(true);
    try {
      let receiptPhotoUrl: string | null = null;
      let offlinePhotoDataUrl: string | undefined;

      if (file) {
        if (navigator.onLine) {
          try {
            const fd = new FormData();
            fd.append('file', file);
            const up = await fetch('/api/driver/upload', { method: 'POST', body: fd });
            if (up.ok) {
              const upData = await up.json().catch(() => ({}));
              receiptPhotoUrl = upData.path ?? null;
            }
          } catch {
            offlinePhotoDataUrl = await compressImageToDataUrl(file).catch(() => undefined);
          }
        } else {
          offlinePhotoDataUrl = await compressImageToDataUrl(file).catch(() => undefined);
        }
      }

      const res = await postDriverAction('/api/driver/fuel', {
        id: recordId,
        truckId: truck.id,
        date: new Date().toISOString(),
        odometer: numOdo,
        draft,
        ...(draft && numTotal <= 0
          ? {}
          : {
              totalAmount: Number(numTotal.toFixed(2)),
              ...(ocrLiters > 0 ? { liters: ocrLiters } : {}),
            }),
        receiptPhotoUrl,
        ...(offlinePhotoDataUrl ? { _offlinePhotoDataUrl: offlinePhotoDataUrl } : {}),
      });

      reset();
      if (draft) {
        onDone('Rascunho enviado! A administração vai validar os dados.');
      } else if (res.queued) {
        onDone('Abastecimento salvo no celular.', numOdo);
      } else {
        onDone('Abastecimento registrado com sucesso!', numOdo);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao registrar abastecimento.');
    } finally {
      setBusy(false);
    }
  };

  const attempt = (draft: boolean, jumpConfirmed = false) => {
    if (busy) return;
    if (!numOdo) return onError('Digite o Hodômetro Atual do painel.');
    if (lowerThanLast)
      return onError(`O KM não pode ser menor que o último registrado (${lastKm.toLocaleString('pt-BR')} km).`);
    if (draft) {
      if (!hasPhoto) return onError('Tire a foto do cupom para salvar como rascunho.');
    } else if (numTotal <= 0) {
      return onError('Informe o Valor Total (R$) do abastecimento.');
    }
    const jump = lastKm > 0 ? numOdo - lastKm : 0;
    if (jump > MAX_JUMP_KM && !jumpConfirmed) {
      setAskJump({ km: jump, draft });
      return;
    }
    setAskJump(null);
    void send(draft);
  };

  return (
    <div className="space-y-3.5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          attempt(false);
        }}
        className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/25 p-4 space-y-4 shadow-sm"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Fuel className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-black text-slate-950 dark:text-white leading-tight">
                Lançar Diesel
              </h2>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {truck.plate}
                {truck.currentTrailer ? ` + ${truck.currentTrailer.plate}` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* 1. HODÔMETRO ATUAL */}
        <div>
          <label className={labelCls}>1. Hodômetro Atual (KM) *</label>
          <input
            required
            type="number"
            inputMode="numeric"
            className={`${fieldCls} !h-16 !text-2xl text-center ${lowerThanLast ? '!border-rose-500' : ''}`}
            value={odometer}
            onChange={(e) => {
              setOdometer(e.target.value);
              setAskJump(null);
            }}
            placeholder="Digite o KM do painel"
          />
          <p className="mt-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
            Último KM registrado:{' '}
            <strong className="text-slate-950 dark:text-emerald-300">
              {lastKm.toLocaleString('pt-BR')} km
            </strong>
          </p>
          {lowerThanLast && (
            <p className="mt-1 text-xs font-extrabold text-rose-600 dark:text-rose-400">
              KM menor que o último registrado. Confira o painel do caminhão.
            </p>
          )}
        </div>

        {/* 2. VALOR TOTAL (R$) */}
        <div>
          <label className={labelCls}>2. Valor Total do Diesel (R$) *</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-black text-emerald-600 dark:text-emerald-400">
              R$
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              className={`${fieldCls} !h-16 !text-2xl !font-black !pl-14`}
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              placeholder="0,00"
            />
          </div>
        </div>

        {/* 3. TIRAR A FOTO */}
        <div>
          <label className={labelCls}>3. Foto do Cupom / Nota</label>
          {preview ? (
            <div className="flex items-center gap-3 rounded-2xl bg-slate-50 dark:bg-[#0b111a] p-3 border border-slate-200 dark:border-slate-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview}
                alt="Cupom"
                className="w-16 h-16 object-cover rounded-xl border border-slate-300 dark:border-slate-700"
              />
              <span className="flex-1 text-xs font-extrabold text-slate-900 dark:text-white">
                {reading ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-300">
                    <Loader2 className="w-4 h-4 animate-spin" /> Lendo nota...
                  </span>
                ) : (
                  'Foto do cupom anexada'
                )}
              </span>
              <button
                type="button"
                onClick={() => void pick(null)}
                aria-label="Remover foto"
                className="p-2 text-slate-600 dark:text-slate-300 hover:text-rose-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <label className="flex h-20 cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-base font-black text-emerald-800 dark:text-emerald-300 active:scale-[0.99] transition">
              <Camera className="w-6 h-6" />
              <span>Tirar Foto do Cupom</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void pick(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
        </div>

        {/* Alerta de salto absurdo de hodômetro */}
        {askJump && (
          <div className="rounded-xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/60 p-3.5 space-y-2.5">
            <p className="text-sm font-extrabold text-amber-950 dark:text-amber-100 flex items-start gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0 text-amber-500" />
              <span>
                Você rodou {askJump.km.toLocaleString('pt-BR')} km desde o último registro. Confirma esse número?
              </span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAskJump(null)}
                className="h-11 rounded-xl border-2 border-slate-300 bg-white text-sm font-black text-slate-950"
              >
                Corrigir
              </button>
              <button
                type="button"
                onClick={() => attempt(askJump.draft, true)}
                className="h-11 rounded-xl bg-amber-400 text-sm font-black text-slate-950"
              >
                Sim, confirmo
              </button>
            </div>
          </div>
        )}

        <button type="submit" disabled={busy || reading || lowerThanLast} className={submitBtnCls}>
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Fuel className="w-5 h-5" />}
          <span>{busy ? 'Enviando…' : 'CONFIRMAR DIESEL'}</span>
        </button>

        <button
          type="button"
          disabled={busy || reading || lowerThanLast || !hasPhoto || !numOdo}
          onClick={() => attempt(true)}
          className="w-full h-11 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 text-xs font-extrabold text-slate-800 dark:text-slate-200 disabled:opacity-40"
        >
          Sem tempo? Enviar só Foto + KM
        </button>
      </form>

      {recentLogs.length > 0 && (
        <section className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/25 p-4 space-y-2 shadow-sm">
          <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
            Últimos Abastecimentos ({truck.plate})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentLogs.slice(0, 5).map((f) => (
              <div key={f.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-extrabold text-slate-950 dark:text-white">
                    {Number(f.odometer).toLocaleString('pt-BR')} km
                  </span>
                  <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {formatDate(f.date)}
                  </span>
                </div>
                <strong className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                  {Number(f.totalAmount) > 0 ? formatBRL(f.totalAmount) : 'Em conferência'}
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------------- ABA 4: HODÔMETRO ---------------- */

function OdometerForm({
  truck,
  onDone,
  onError,
}: {
  truck: DriverTruck;
  onDone: (msg: string, newOdometer?: number) => void;
  onError: (msg: string) => void;
}) {
  const [odometer, setOdometer] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const numOdo = Number(odometer);
    if (!numOdo || numOdo <= 0) {
      onError('Digite o KM atual do painel.');
      return;
    }

    setBusy(true);
    try {
      const res = await postDriverAction('/api/driver/odometer', {
        truckId: truck.id,
        odometer: numOdo,
      });
      setOdometer('');
      if (res.queued) {
        onDone('Hodômetro salvo no aparelho.', numOdo);
      } else {
        onDone('Hodômetro atualizado com sucesso.', numOdo);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao atualizar hodômetro.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/25 p-4 space-y-4 shadow-sm"
    >
      <div className="border-b border-slate-200 dark:border-slate-800 pb-2.5">
        <h2 className="text-base font-black text-slate-950 dark:text-white">Atualizar Hodômetro</h2>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Quilometragem atual no painel do cavalo {truck.plate}
        </p>
      </div>

      <div className="p-3.5 bg-slate-100 dark:bg-[#0b111a] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-extrabold text-slate-800 dark:text-slate-200 flex justify-between items-center">
        <span>Último KM registrado:</span>
        <span className="text-sm font-black text-slate-950 dark:text-emerald-300">
          {truck.currentOdometer.toLocaleString('pt-BR')} km
        </span>
      </div>

      <div>
        <label className={labelCls}>Novo KM no Painel *</label>
        <input
          required
          type="number"
          inputMode="numeric"
          min={truck.currentOdometer > 0 ? truck.currentOdometer : 1}
          className={`${fieldCls} !h-16 !text-2xl text-center`}
          value={odometer}
          onChange={(e) => setOdometer(e.target.value)}
          placeholder="Digite o KM atual"
        />
      </div>

      <button type="submit" disabled={busy} className={submitBtnCls}>
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Gauge className="w-5 h-5" />}
        <span>{busy ? 'Gravando…' : 'CONFIRMAR KM'}</span>
      </button>
    </form>
  );
}

/* ---------------- Selo de comissão (definida pelo admin / estimada / a definir) ---------------- */

function CommissionTag({
  value,
  isEstimate,
  size = 'sm',
}: {
  value?: number;
  isEstimate?: boolean;
  size?: 'sm' | 'lg';
}) {
  const v = Number(value) || 0;
  if (v <= 0) {
    return (
      <span className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
        Comissão a definir
      </span>
    );
  }
  return (
    <span
      className={`inline-flex flex-col items-end rounded-xl bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-400/60 ${
        size === 'lg' ? 'px-3 py-1.5' : 'px-2.5 py-1'
      }`}
    >
      <span className="text-[9px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300 leading-tight">
        {isEstimate ? 'Comissão estimada' : 'Sua comissão'}
      </span>
      <span
        className={`font-black text-emerald-800 dark:text-emerald-300 leading-tight ${
          size === 'lg' ? 'text-lg' : 'text-sm'
        }`}
      >
        {formatBRL(v)}
      </span>
    </span>
  );
}

/* ---------------- ABA INÍCIO: DASHBOARD DO MOTORISTA (ganhos e produção) ---------------- */

const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function DriverDashboardView({
  ctx,
  activeTrip,
  monthExpenseTotal,
  onGoTo,
}: {
  ctx: Ctx;
  activeTrip: DriverTrip | null;
  monthExpenseTotal: number;
  onGoTo: (t: Tab) => void;
}) {
  const now = new Date();
  const curKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [selectedKey, setSelectedKey] = useState(curKey);
  const [showReportModal, setShowReportModal] = useState(false);

  const history = useMemo(() => ctx.tripHistory ?? ctx.recentTrips ?? [], [ctx.tripHistory, ctx.recentTrips]);
  const schedules = useMemo(
    () =>
      (ctx.scheduledLoads ?? []).filter(
        (s) =>
          (s.status ?? 'AGENDADA') === 'AGENDADA' &&
          Boolean(ctx.driver?.id) &&
          s.driverId === ctx.driver?.id
      ),
    [ctx.scheduledLoads, ctx.driver?.id]
  );
  const pct = ctx.driver?.commissionPercent ?? 10;

  // Gamificação: Total de cargas entregues no histórico
  const allDeliveredLoadsCount = useMemo(
    () => history.filter((t) => t.status === 'CONCLUIDO').length,
    [history]
  );
  const rankInfo = useMemo(() => getDriverRank(allDeliveredLoadsCount), [allDeliveredLoadsCount]);

  const monthKeyOf = (iso?: string | null) => (iso ? iso.slice(0, 7) : '');

  // Últimos 6 meses (para gráfico e seletor)
  const last6 = useMemo(() => {
    const arr: { key: string; label: string; total: number; loads: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const monthTrips = history.filter((t) => monthKeyOf(t.startDate) === key && t.status !== 'PLANEJADO');
      arr.push({
        key,
        label: MONTH_SHORT[d.getMonth()],
        total: monthTrips.reduce((a, t) => a + (Number(t.commission) || 0), 0),
        loads: monthTrips.length,
      });
    }
    return arr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history]);

  const maxBar = Math.max(1, ...last6.map((m) => m.total));

  const monthTrips = useMemo(
    () =>
      history.filter((t) => monthKeyOf(t.startDate) === selectedKey && t.status !== 'PLANEJADO'),
    [history, selectedKey]
  );

  const stats = useMemo(() => {
    const done = monthTrips.filter((t) => t.status === 'CONCLUIDO');
    const running = monthTrips.filter((t) => t.status === 'EM_VIAGEM');
    const confirmed = done.reduce((a, t) => a + (Number(t.commission) || 0), 0);
    const inProgress = running.reduce((a, t) => a + (Number(t.commission) || 0), 0);
    const km = monthTrips.reduce((a, t) => {
      const k =
        t.distanceKm ??
        (t.finalKm && t.initialKm ? Math.max(0, t.finalKm - (t.initialKm ?? 0)) : 0);
      return a + (Number(k) || 0);
    }, 0);
    return {
      confirmed,
      inProgress,
      total: confirmed + inProgress,
      doneCount: done.length,
      runningCount: running.length,
      km,
    };
  }, [monthTrips]);

  const forecast = useMemo(
    () => schedules.reduce((a, s) => a + (Number(s.commission) || 0), 0),
    [schedules]
  );

  const isCurrentMonth = selectedKey === curKey;
  const selectedLabel = (() => {
    const [y, m] = selectedKey.split('-').map(Number);
    return `${MONTH_SHORT[(m || 1) - 1]}/${y}`;
  })();

  const nextSchedule = schedules[0];

  return (
    <div className="space-y-3.5">
      {/* CARD DE GAMIFICAÇÃO: NÍVEL DO MOTORISTA NO TRANSPORTE */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0f1722] via-[#111926] to-[#0f1722] border border-emerald-500/30 p-4 text-white shadow-lg shadow-emerald-950/30 relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-12 -left-12 w-36 h-36 rounded-full bg-emerald-500/15 blur-2xl"
          aria-hidden="true"
        />
        <div className="flex items-center justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#0b111a] border border-emerald-500/40 flex items-center justify-center text-2xl shadow-inner shrink-0">
              {rankInfo.currentRank.badge}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                  Nível {rankInfo.currentRank.level} • Carreira VSM
                </span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  {Math.round((rankInfo.currentRank.bonusMultiplier - 1) * 100)}% bônus
                </span>
              </div>
              <h2 className="text-base font-extrabold truncate text-white">
                {rankInfo.currentRank.title}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {allDeliveredLoadsCount} cargas entregues no histórico
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowReportModal(true)}
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-extrabold text-xs shrink-0 flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition active:scale-95"
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Relatório</span>
            <span className="sm:hidden">Desempenho</span>
          </button>
        </div>

        {/* Barra de Progresso para o próximo nível */}
        <div className="mt-3.5 pt-3 border-t border-slate-800/80 relative z-10 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">
              {rankInfo.nextRank ? (
                <>
                  Próximo nível: <strong className="text-white font-bold">{rankInfo.nextRank.badge} {rankInfo.nextRank.title}</strong>
                </>
              ) : (
                <strong className="text-emerald-400 font-extrabold">🏆 Nível Máximo Alcançado!</strong>
              )}
            </span>
            <span className="font-extrabold text-emerald-400">
              {rankInfo.nextRank ? `${rankInfo.loadsForNext} carga(s) restante(s)` : 'Elite da Frota'}
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-500"
              style={{ width: `${rankInfo.progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* HERO: Ganhos do mês */}
      <div className="rounded-2xl bg-[#111926] text-white p-4 space-y-3 shadow-lg shadow-black/30 relative overflow-hidden border border-emerald-500/25 transition-colors">
        <div
          className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-emerald-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
            Seus ganhos • {selectedLabel}
          </span>
          <span className="text-[11px] font-bold bg-[#0b111a] border border-slate-700 text-slate-200 px-2.5 py-0.5 rounded-full">
            Comissão padrão: {pct}%
          </span>
        </div>

        <div className="relative">
          <p className="text-4xl font-extrabold tracking-tight">{formatBRL(stats.total)}</p>
          <p className="text-xs text-slate-400 mt-0.5">
            {stats.doneCount + stats.runningCount} carga(s) no mês •{' '}
            {stats.km.toLocaleString('pt-BR')} km
          </p>
        </div>

        <div className="relative grid grid-cols-3 gap-2 text-xs">
          <div className="rounded-xl bg-[#0b111a]/90 border border-slate-800 p-2.5">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Confirmado</span>
            <span className="font-extrabold text-emerald-400 block">{formatBRL(stats.confirmed)}</span>
            <span className="text-[10px] text-slate-500">{stats.doneCount} entregue(s)</span>
          </div>
          <div className="rounded-xl bg-[#0b111a]/90 border border-slate-800 p-2.5">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Em viagem</span>
            <span className="font-extrabold text-amber-300 block">{formatBRL(stats.inProgress)}</span>
            <span className="text-[10px] text-slate-500">{stats.runningCount} ativa(s)</span>
          </div>
          <div className="rounded-xl bg-[#0b111a]/90 border border-slate-800 p-2.5">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Previsto</span>
            <span className="font-extrabold text-teal-300 block">{formatBRL(forecast)}</span>
            <span className="text-[10px] text-slate-500">{schedules.length} agendada(s)</span>
          </div>
        </div>
      </div>

      {/* Gráfico: comissão dos últimos 6 meses (toque para filtrar) */}
      <div className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3 transition-colors">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
            Comissão por mês
          </h3>
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => setSelectedKey(curKey)}
              className="text-[11px] font-bold underline text-zinc-600 dark:text-zinc-400"
            >
              Voltar ao mês atual
            </button>
          )}
        </div>
        <div className="flex items-end justify-between gap-2 h-32">
          {last6.map((m) => {
            const h = Math.max(4, Math.round((m.total / maxBar) * 100));
            const active = m.key === selectedKey;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedKey(m.key)}
                className="flex-1 flex flex-col items-center justify-end gap-1 h-full"
                aria-label={`${m.label}: ${formatBRL(m.total)}`}
              >
                <span className={`text-[9px] font-bold ${active ? 'text-black dark:text-white' : 'text-zinc-400'}`}>
                  {m.total > 0 ? `${Math.round(m.total / 100) / 10}k` : ''}
                </span>
                <div
                  className={`w-full rounded-t-lg transition-all ${
                    active ? 'bg-emerald-500' : 'bg-zinc-200 dark:bg-zinc-800'
                  }`}
                  style={{ height: `${h}%` }}
                />
                <span className={`text-[11px] font-bold ${active ? 'text-black dark:text-white' : 'text-zinc-500'}`}>
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs rápidos */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onGoTo('cargo')}
          className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-left shadow-sm transition-colors hover:border-emerald-500/40"
        >
          <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 flex items-center gap-1">
            <Package className="w-3.5 h-3.5 text-emerald-500" /> Carga atual
          </span>
          {activeTrip ? (
            <>
              <span className="text-sm font-extrabold text-slate-900 dark:text-white block truncate mt-1">
                {activeTrip.cargoDescription || 'Em viagem'}
              </span>
              <span className="text-[11px] text-slate-700 dark:text-slate-200 block truncate">
                → {activeTrip.destination}
              </span>
              {Number(activeTrip.commission) > 0 && (
                <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 block mt-0.5">
                  {formatBRL(Number(activeTrip.commission))}
                </span>
              )}
            </>
          ) : (
            <span className="text-sm font-bold text-slate-700 dark:text-slate-300 block mt-1">Nenhuma ativa</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onGoTo('agenda')}
          className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-left shadow-sm transition-colors hover:border-emerald-500/40"
        >
          <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 flex items-center gap-1">
            <CalendarClock className="w-3.5 h-3.5 text-emerald-500" /> Próxima carga
          </span>
          {nextSchedule ? (
            <>
              <span className="text-sm font-extrabold text-slate-900 dark:text-white block mt-1">
                {new Date(nextSchedule.pickupDate).toLocaleString('pt-BR', {
                  timeZone: 'UTC',
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <span className="text-[11px] text-slate-700 dark:text-slate-200 block truncate">
                → {nextSchedule.destination}
              </span>
              {Number(nextSchedule.commission) > 0 && (
                <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 block mt-0.5">
                  {formatBRL(Number(nextSchedule.commission))}
                </span>
              )}
            </>
          ) : (
            <span className="text-sm font-bold text-slate-700 dark:text-slate-300 block mt-1">Sem agendamentos</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onGoTo('expense')}
          className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-left shadow-sm transition-colors hover:border-emerald-500/40"
        >
          <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 flex items-center gap-1">
            <Receipt className="w-3.5 h-3.5 text-emerald-500" /> Despesas do mês
          </span>
          <span className="text-base font-extrabold text-slate-900 dark:text-white block mt-1">
            {formatBRL(monthExpenseTotal)}
          </span>
          <span className="text-[11px] text-slate-700 dark:text-slate-200">Lançadas por você</span>
        </button>

        <div className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-sm transition-colors">
          <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 flex items-center gap-1">
            <Gauge className="w-3.5 h-3.5 text-emerald-500" /> Média por carga
          </span>
          <span className="text-base font-extrabold text-slate-900 dark:text-white block mt-1">
            {formatBRL(
              stats.doneCount + stats.runningCount > 0
                ? stats.total / (stats.doneCount + stats.runningCount)
                : 0
            )}
          </span>
          <span className="text-[11px] text-slate-700 dark:text-slate-200">de comissão</span>
        </div>
      </div>

      {/* Próximas cargas agendadas com comissão prevista */}
      {schedules.length > 0 && (
        <div className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2.5 transition-colors">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Quanto você vai ganhar nas próximas cargas
            </h3>
            <button
              type="button"
              onClick={() => onGoTo('agenda')}
              className="text-[11px] font-bold underline text-emerald-600 dark:text-emerald-400"
            >
              Agenda
            </button>
          </div>
          {schedules.slice(0, 4).map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0b111a]/80 border border-slate-200 dark:border-slate-800"
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {s.origin} → {s.destination}
                </p>
                <p className="text-[11px] text-slate-700 dark:text-slate-200 truncate">
                  {new Date(s.pickupDate).toLocaleString('pt-BR', {
                    timeZone: 'UTC',
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  • {s.cargoDescription}
                </p>
              </div>
              <CommissionTag value={s.commission} isEstimate={s.commissionIsEstimate} />
            </div>
          ))}
        </div>
      )}

      {/* Extrato de comissão por viagem no mês */}
      <div className="bg-white dark:bg-[#111926] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2.5 transition-colors">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Comissão por viagem • {selectedLabel}
          </h3>
          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{monthTrips.length} viagem(ns)</span>
        </div>

        {monthTrips.length === 0 ? (
          <p className="text-xs text-slate-700 dark:text-slate-200 py-3 text-center">
            Nenhuma viagem registrada neste mês.
          </p>
        ) : (
          monthTrips.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0b111a]/80 border border-slate-200 dark:border-slate-800"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                      t.status === 'EM_VIAGEM'
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-300'
                    }`}
                  >
                    {t.status === 'EM_VIAGEM' ? 'Em viagem' : 'Entregue'}
                  </span>
                  <span className="text-[11px] text-slate-700 dark:text-slate-200">
                    {t.startDate ? formatDate(t.startDate) : ''}
                  </span>
                </div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate mt-0.5">
                  {t.origin} → {t.destination}
                </p>
                <p className="text-[11px] text-slate-700 dark:text-slate-200 truncate">
                  {t.cargoDescription || 'Carga'} • {t.customerName}
                </p>
              </div>
              <CommissionTag value={t.commission} isEstimate={t.commissionIsEstimate} />
            </div>
          ))
        )}

        <p className="text-[10px] text-slate-700 dark:text-slate-200 pt-1">
          “Sua comissão” = valor definido pela administração no agendamento. “Estimada” = calculada
          pelo seu percentual padrão ({pct}%). Valores finais são confirmados no fechamento.
        </p>
      </div>

      {/* MODAL: RELATÓRIO MENSAL DE DESEMPENHO DO MOTORISTA */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-[#111926] rounded-2xl border border-slate-200 dark:border-emerald-500/30 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-400 text-slate-950">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Relatório de Desempenho
                  </h3>
                  <p className="text-[11px] text-slate-700 dark:text-slate-200">
                    {ctx.driver?.name ?? ctx.userName} • {selectedLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumo executivo do relatório */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b111a]/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 block">
                  Cargas Realizadas
                </span>
                <span className="text-lg font-extrabold text-slate-900 dark:text-white block mt-0.5">
                  {stats.doneCount + stats.runningCount} viagem(ns)
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  {stats.doneCount} entregues • {stats.runningCount} ativas
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b111a]/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 block">
                  KM Rodado no Mês
                </span>
                <span className="text-lg font-extrabold text-slate-900 dark:text-white block mt-0.5">
                  {stats.km.toLocaleString('pt-BR')} km
                </span>
                <span className="text-[10px] text-slate-700 dark:text-slate-200 font-semibold">
                  Média: {stats.doneCount + stats.runningCount > 0 ? Math.round(stats.km / (stats.doneCount + stats.runningCount)) : 0} km/viagem
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b111a]/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 block">
                  Comissão Líquida
                </span>
                <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 block mt-0.5">
                  {formatBRL(stats.total)}
                </span>
                <span className="text-[10px] text-slate-700 dark:text-slate-200">
                  {stats.confirmed > 0 ? `${formatBRL(stats.confirmed)} faturado` : 'Aguardando entrega'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b111a]/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200 block">
                  Despesas Lançadas
                </span>
                <span className="text-lg font-extrabold text-rose-600 dark:text-rose-400 block mt-0.5">
                  {formatBRL(monthExpenseTotal)}
                </span>
                <span className="text-[10px] text-slate-700 dark:text-slate-200">
                  Alimentação, pedágio, etc.
                </span>
              </div>
            </div>

            {/* Destaque da Carreira e Gamificação no Relatório */}
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-500/15 to-transparent border border-emerald-500/30 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-emerald-400 flex items-center gap-1.5">
                  <span>{rankInfo.currentRank.badge}</span>
                  <span>{rankInfo.currentRank.title}</span>
                </span>
                <span className="text-[10px] font-extrabold text-slate-400">
                  Nível {rankInfo.currentRank.level} de 5
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                {rankInfo.currentRank.description}
              </p>
            </div>

            {/* Lista detalhada das viagens do mês no relatório */}
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Detalhamento das Viagens
              </h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {monthTrips.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-2">Sem viagens no período selecionado.</p>
                ) : (
                  monthTrips.map((t, idx) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0b111a]/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-extrabold text-slate-900 dark:text-white truncate">
                          {idx + 1}. {t.origin} → {t.destination}
                        </p>
                        <p className="text-[10px] text-slate-700 dark:text-slate-200 truncate">
                          {t.cargoDescription || 'Carga'} • {t.distanceKm || 0} km
                        </p>
                      </div>
                      <span className="font-extrabold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {formatBRL(Number(t.commission) || 0)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Botões de Ação do Relatório */}
            <div className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 h-10 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 hover:opacity-90 transition shadow-md shadow-emerald-500/20"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir / Salvar PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-4 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
