'use client';

import React, { useMemo, useState } from 'react';
import {
  DollarSign,
  TrendingDown,
  TrendingUp,
  Fuel,
  Gauge,
  AlertTriangle,
  AlertCircle,
  MapPin,
  ArrowUpRight,
  Calendar,
  Truck as TruckIcon,
  Package,
  Receipt,
  Activity,
  Navigation,
  User,
  CheckCircle2,
  Clock,
  ArrowRight,
  Layers,
  Wrench,
  Pencil,
  Trash2,
  Plus,
  ShieldCheck,
  Loader2,
  Award,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  ComposedChart,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  Line,
  CartesianGrid,
} from 'recharts';
import {
  Truck,
  Driver,
  FuelLog,
  MaintenanceLog,
  FreightTrip,
  TravelExpenseRecord,
  ExpenseCategoryType,
  CargoSchedule,
} from '@/types';
import { computeDashboardMetrics, resolveTripCommissionValue } from '@/mock-data';
import { DashboardFilterBar } from '@/components/DashboardFilterBar';
import {
  DashboardFilters,
  defaultDashboardFilters,
  isDateInFilter,
} from '@/lib/dashboardFilters';
import {
  formatBRL,
  formatDate,
  Modal,
  Field,
  inputCls,
  primaryBtn,
  secondaryBtn,
  newId,
} from '@/components/ui';
import { routeLabel } from '@/lib/geo';

interface DashboardViewProps {
  trucks: Truck[];
  drivers: Driver[];
  fuelLogs: FuelLog[];
  maintenanceLogs: MaintenanceLog[];
  trips: FreightTrip[];
  travelExpenses?: TravelExpenseRecord[];
  schedules?: CargoSchedule[];
  onOpenQuickEntry: () => void;
  onOpenCommissions?: () => void;
  onAddExpense?: (e: TravelExpenseRecord) => Promise<unknown>;
  onUpdateExpense?: (id: string, patch: Partial<TravelExpenseRecord>) => Promise<unknown>;
  onRemoveExpense?: (id: string) => Promise<boolean>;
  onClearExpenses?: () => Promise<boolean>;
}

const fmtKmL = (val: number) => val.toFixed(2).replace('.', ',');
const fmtCpk = (val: number) => val.toFixed(2).replace('.', ',');

const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  ALIMENTACAO: 'Alimentação / Refeição',
  PEDAGIO: 'Pedágio',
  CHAPA: 'Chapa / Descarga',
  BORRACHARIA: 'Borracharia / Pneu',
  ESTACIONAMENTO: 'Estacionamento / Pátio',
  HOSPEDAGEM: 'Pernoite / Hotel',
  OUTROS: 'Outros Gastos',
};

const MODERN_COST_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#64748b'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  trucks,
  drivers,
  fuelLogs,
  maintenanceLogs,
  trips,
  travelExpenses = [],
  schedules = [],
  onOpenQuickEntry,
  onOpenCommissions,
  onAddExpense,
  onUpdateExpense,
  onRemoveExpense,
  onClearExpenses,
}) => {
  const [filters, setFilters] = useState<DashboardFilters>(defaultDashboardFilters);
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('ALL');
  const [expenseModal, setExpenseModal] = useState<{
    open: boolean;
    initial: TravelExpenseRecord | null;
  }>({ open: false, initial: null });
  const { truckIds: selectedTruckIds, driverIds: selectedDriverIds } = filters;

  const filteredData = useMemo(() => {
    const filteredTrips = trips.filter((t) => {
      if (t.status === 'CANCELADO') return false;
      if (!isDateInFilter(t.startDate, filters)) return false;
      if (selectedTruckIds.length > 0 && !selectedTruckIds.includes(t.truckId)) return false;
      if (selectedDriverIds.length > 0 && !selectedDriverIds.includes(t.driverId)) return false;
      return true;
    });

    const filteredFuelLogs = fuelLogs.filter((f) => {
      if (!isDateInFilter(f.date, filters)) return false;
      if (selectedTruckIds.length > 0 && !selectedTruckIds.includes(f.truckId)) return false;
      if (selectedDriverIds.length > 0 && !selectedDriverIds.includes(f.driverId)) return false;
      return true;
    });

    const filteredMaintenanceLogs = maintenanceLogs.filter((m) => {
      if (!isDateInFilter(m.date, filters)) return false;
      if (selectedTruckIds.length > 0 && !selectedTruckIds.includes(m.truckId)) return false;
      return true;
    });

    const filteredTravelExpenses = travelExpenses.filter((e) => {
      if (!isDateInFilter(e.date, filters)) return false;
      if (selectedTruckIds.length > 0 && e.truckId && !selectedTruckIds.includes(e.truckId))
        return false;
      if (selectedDriverIds.length > 0 && !selectedDriverIds.includes(e.driverId)) return false;
      return true;
    });

    const targetTrucks =
      selectedTruckIds.length > 0
        ? trucks.filter((t) => selectedTruckIds.includes(t.id))
        : trucks;

    const metrics = computeDashboardMetrics({
      trucks: targetTrucks,
      drivers,
      fuelLogs: filteredFuelLogs,
      maintenanceLogs: filteredMaintenanceLogs,
      trips: filteredTrips,
      travelExpenses: filteredTravelExpenses,
    });

    const routePerformance: Record<
      string,
      { route: string; tripsCount: number; gross: number; net: number; margin: number }
    > = {};

    filteredTrips.forEach((trip) => {
      const label = routeLabel(trip);
      if (!routePerformance[label]) {
        routePerformance[label] = {
          route: label,
          tripsCount: 0,
          gross: 0,
          net: 0,
          margin: 0,
        };
      }
      routePerformance[label].tripsCount += 1;
      routePerformance[label].gross += trip.grossFreightValue;
      routePerformance[label].net += trip.netFreightValue;
    });

    const routeList = Object.values(routePerformance)
      .map((r) => ({
        ...r,
        margin: r.gross > 0 ? (r.net / r.gross) * 100 : 0,
      }))
      .sort((a, b) => b.net - a.net);

    return {
      metrics,
      filteredTrips,
      filteredFuelLogs,
      filteredMaintenanceLogs,
      filteredTravelExpenses,
      targetTrucks,
      routeList,
    };
  }, [
    trucks,
    fuelLogs,
    maintenanceLogs,
    trips,
    travelExpenses,
    filters,
    selectedTruckIds,
    selectedDriverIds,
  ]);

  const { metrics, routeList, filteredTravelExpenses, filteredTrips, filteredFuelLogs } =
    filteredData;

  // Status ao vivo de cada caminhão e qual carga está realizando no momento
  const liveFleetStatus = useMemo(() => {
    return trucks.map((truck) => {
      const activeTrip = trips.find(
        (t) => t.truckId === truck.id && t.status === 'EM_VIAGEM'
      );
      const plannedTrip = trips.find(
        (t) => t.truckId === truck.id && t.status === 'PLANEJADO'
      );
      const scheduled = schedules.find(
        (s) => s.truckId === truck.id && s.status === 'AGENDADA'
      );
      const lastFuel = fuelLogs.find((f) => f.truckId === truck.id);

      const fixedDriver = drivers.find((d) => d.truckId === truck.id);
      const driverId =
        activeTrip?.driverId ||
        fixedDriver?.id ||
        plannedTrip?.driverId ||
        scheduled?.driverId ||
        lastFuel?.driverId;
      const driver = drivers.find((d) => d.id === driverId) ?? null;

      // Soma das despesas diárias desta viagem ativa
      const tripExpensesSum = activeTrip
        ? (Number(activeTrip.tollCosts) || 0) +
          (Number(activeTrip.loadingUnloadingCosts) || 0) +
          (Number(activeTrip.otherExpenses) || 0)
        : 0;

      return {
        truck,
        driver,
        activeTrip: activeTrip ?? null,
        plannedTrip: plannedTrip ?? null,
        scheduled: scheduled ?? null,
        tripExpensesSum,
      };
    });
  }, [trucks, trips, schedules, fuelLogs, drivers]);

  const activeLoadsCount = useMemo(
    () => liveFleetStatus.filter((item) => item.activeTrip !== null).length,
    [liveFleetStatus]
  );

  const totalDriverDailyExpenses = useMemo(
    () => filteredTravelExpenses.reduce((acc, e) => acc + Number(e.amount || 0), 0),
    [filteredTravelExpenses]
  );

  // Custos separados: Diesel, Comissões, Oficina e Diárias/Despesas de Viagem
  const separatedCosts = useMemo(() => {
    const diesel = filteredFuelLogs.reduce(
      (acc, f) => acc + Number(f.totalAmount || 0) + Number(f.arlaAmount || 0),
      0
    );
    const comissoes = filteredTrips.reduce(
      (acc, t) => acc + resolveTripCommissionValue(t, drivers),
      0
    );
    const oficina = filteredData.filteredMaintenanceLogs.reduce(
      (acc, m) => acc + Number(m.totalCost || 0),
      0
    );
    const preventivaCount = filteredData.filteredMaintenanceLogs.filter(
      (m) => m.type === 'PREVENTIVA'
    ).length;
    const corretivaCount = filteredData.filteredMaintenanceLogs.filter(
      (m) => m.type === 'CORRETIVA'
    ).length;

    const tripExpensesSum = filteredTrips.reduce(
      (acc, t) =>
        acc +
        Number(t.tollCosts || 0) +
        Number(t.loadingUnloadingCosts || 0) +
        Number(t.otherExpenses || 0),
      0
    );
    const diariasTotal = Math.max(totalDriverDailyExpenses, tripExpensesSum);
    const dailyOnly = filteredTravelExpenses
      .filter((e) => e.category === 'ALIMENTACAO' || e.category === 'OUTROS')
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);
    const tollsAndChapa = Math.max(0, diariasTotal - dailyOnly);

    const total = diesel + comissoes + oficina + diariasTotal;
    return {
      diesel,
      dieselPct: total > 0 ? Math.round((diesel / total) * 100) : 0,
      comissoes,
      comissoesPct: total > 0 ? Math.round((comissoes / total) * 100) : 0,
      oficina,
      oficinaPct: total > 0 ? Math.round((oficina / total) * 100) : 0,
      preventivaCount,
      corretivaCount,
      diariasTotal,
      diariasPct: total > 0 ? Math.round((diariasTotal / total) * 100) : 0,
      dailyOnly,
      tollsAndChapa,
      total,
    };
  }, [
    filteredFuelLogs,
    filteredData.filteredMaintenanceLogs,
    filteredTrips,
    filteredTravelExpenses,
    totalDriverDailyExpenses,
    drivers,
  ]);

  // Comissionamento consolidado de TODOS os motoristas para exibição na Dashboard
  const driverCommissionsSummary = useMemo(() => {
    const visibleDrivers =
      selectedDriverIds.length > 0
        ? drivers.filter((d) => selectedDriverIds.includes(d.id))
        : drivers.filter((d) => d.status !== 'INATIVO');

    return visibleDrivers
      .map((drv) => {
        const dTrips = filteredTrips.filter((t) => t.driverId === drv.id);
        const commission = dTrips.reduce(
          (acc, t) => acc + resolveTripCommissionValue(t, drivers),
          0
        );
        const grossGenerated = dTrips.reduce(
          (acc, t) => acc + Number(t.grossFreightValue || 0),
          0
        );
        const km = dTrips.reduce((acc, t) => {
          const dist =
            Number(t.distanceKm) ||
            (t.finalKm && t.initialKm ? Math.max(0, t.finalKm - t.initialKm) : 0);
          return acc + dist;
        }, 0);
        const fixedTruck = drv.truckId
          ? trucks.find((tr) => tr.id === drv.truckId) ?? null
          : null;
        return {
          driver: drv,
          fixedTruck,
          tripsCount: dTrips.length,
          km,
          grossGenerated,
          commission,
        };
      })
      .sort((a, b) => b.commission - a.commission || b.tripsCount - a.tripsCount);
  }, [drivers, selectedDriverIds, filteredTrips, trucks]);

  // Dados dos caminhões para o gráfico e cards
  const truckCardsData = useMemo(() => {
    return metrics.truckMetrics.map((t) => {
      const truckRevenue = filteredTrips
        .filter((tr) => tr.truckId === t.truckId)
        .reduce((sum, tr) => sum + tr.grossFreightValue, 0);

      if (selectedPeriodKey !== 'ALL') {
        const monthEntry = t.monthlyHistory.find((m) => m.periodKey === selectedPeriodKey);
        if (monthEntry) {
          return {
            ...t,
            revenue: truckRevenue,
            kmTraveled: monthEntry.distanceTraveled,
            totalLiters: monthEntry.totalLiters,
            startOdometer: monthEntry.startOdometer,
            endOdometer: monthEntry.endOdometer,
            fuelCost: monthEntry.totalFuelCost,
            monthlyAvgKmL: monthEntry.monthlyAvgKmL,
            fuelCpk: monthEntry.fuelCpk,
            isAnomalous: monthEntry.isAnomalous,
            anomalyType: monthEntry.anomalyType,
            anomalyMessage: monthEntry.anomalyMessage,
            anomalyPeriodLabel: monthEntry.periodLabel,
          };
        }
        return {
          ...t,
          revenue: 0,
          kmTraveled: 0,
          totalLiters: 0,
          startOdometer: 0,
          endOdometer: 0,
          fuelCost: 0,
          monthlyAvgKmL: 0,
          fuelCpk: 0,
          isAnomalous: false,
          anomalyType: null,
          anomalyMessage: null,
          anomalyPeriodLabel: null,
        };
      }
      return { ...t, revenue: truckRevenue };
    });
  }, [metrics.truckMetrics, selectedPeriodKey, filteredTrips]);

  const totalLitersAll = useMemo(
    () => filteredFuelLogs.reduce((acc, f) => acc + f.liters, 0),
    [filteredFuelLogs]
  );

  const coloredCostBreakdown = useMemo(() => {
    return metrics.costBreakdown.map((item, idx) => ({
      ...item,
      color: MODERN_COST_COLORS[idx % MODERN_COST_COLORS.length],
      pct:
        metrics.totalExpenses > 0
          ? Number(((item.value / metrics.totalExpenses) * 100).toFixed(1))
          : 0,
    }));
  }, [metrics.costBreakdown, metrics.totalExpenses]);

  return (
    <div className="space-y-6">
      {/* 1. HERO COMMAND CENTER */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b111a] via-[#111926] to-[#0b111a] text-white p-6 sm:p-7 shadow-xl border border-emerald-500/30">
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-teal-500/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold tracking-wider uppercase">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Telemetria &amp; Gestão em Tempo Real</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Central de Inteligência da Frota
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              Monitoramento integrado de cargas em andamento, despesas diárias dos motoristas,
              consumo acumulado (km/L) e rentabilidade por veículo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="grid grid-cols-2 sm:flex items-center gap-2.5 w-full sm:w-auto">
              <div className="bg-[#0b111a]/90 border border-slate-800 rounded-2xl px-4 py-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Cargas Ativas
                </span>
                <span className="text-lg font-extrabold text-emerald-400">
                  {activeLoadsCount} / {trucks.length} veíc.
                </span>
              </div>
              <div className="bg-[#0b111a]/90 border border-slate-800 rounded-2xl px-4 py-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  KM Monitorados
                </span>
                <span className="text-lg font-extrabold text-white">
                  {metrics.totalKmTraveled.toLocaleString('pt-BR')} km
                </span>
              </div>
            </div>

            <button
              onClick={onOpenQuickEntry}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-extrabold px-5 py-3.5 rounded-2xl shadow-lg shadow-emerald-500/25 transition-all active:scale-95 text-sm"
            >
              <Fuel className="w-4 h-4" />
              <span>+ Lançar Abastecimento</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. RADAR DE CARGAS E OPERAÇÃO EM TEMPO REAL (O que cada caminhão/motorista está fazendo agora) */}
      <section className="bg-white dark:bg-[#111926] rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/90 dark:border-slate-800 space-y-4 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-slate-900 dark:bg-emerald-500/15 text-emerald-400">
              <Navigation className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Status ao Vivo da Frota &amp; Cargas no Momento
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Atualizado diretamente pelo aplicativo dos motoristas e programação de fretes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              {activeLoadsCount} em viagem agora
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {liveFleetStatus.map(
            ({ truck, driver, activeTrip, plannedTrip, scheduled, tripExpensesSum }) => {
              const isTraveling = Boolean(activeTrip);
              const hasPlanned = !isTraveling && Boolean(plannedTrip || scheduled);

              return (
                <div
                  key={truck.id}
                  className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                    isTraveling
                      ? 'bg-gradient-to-br from-[#0b111a] to-[#111926] text-white border-emerald-500/40 shadow-md shadow-emerald-950/30'
                      : hasPlanned
                      ? 'bg-sky-50/50 dark:bg-sky-950/20 border-sky-200 dark:border-sky-800/50 text-slate-900 dark:text-slate-100'
                      : 'bg-slate-50/80 dark:bg-[#0b111a]/70 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Topo do Card: Placa e Badge de Status */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-extrabold tracking-wider ${
                            isTraveling
                              ? 'bg-emerald-400 text-slate-950'
                              : 'bg-slate-900 dark:bg-slate-800 text-white dark:text-emerald-300'
                          }`}
                        >
                          {truck.plate}
                        </span>
                        <span
                          className={`text-xs font-bold truncate ${
                            isTraveling ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {truck.brand} {truck.model}
                        </span>
                      </div>

                      {isTraveling ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                          EM CARGA
                        </span>
                      ) : hasPlanned ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-100 dark:bg-sky-900/40 text-sky-900 dark:text-sky-300 text-[11px] font-bold">
                          <Clock className="w-3 h-3" />
                          PROGRAMADO
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          DISPONÍVEL
                        </span>
                      )}
                    </div>

                    {/* Informações da Carga Atual */}
                    {activeTrip ? (
                      <div className="rounded-xl bg-white/10 border border-white/10 p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-extrabold uppercase tracking-wide">
                            <Package className="w-4 h-4 shrink-0" />
                            <span>{activeTrip.cargoDescription || 'Carga em Trânsito'}</span>
                          </div>
                          {activeTrip.cargoWeightKg ? (
                            <span className="text-[11px] font-bold bg-white/15 px-2 py-0.5 rounded text-white">
                              {(activeTrip.cargoWeightKg / 1000).toFixed(1).replace('.', ',')} t
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="truncate">{activeTrip.origin}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{activeTrip.destination}</span>
                        </div>

                        <div className="text-[11px] text-slate-300 flex items-center justify-between pt-1 border-t border-white/10">
                          <span className="truncate">Cliente: {activeTrip.customerName}</span>
                          {tripExpensesSum > 0 && (
                            <span className="font-bold text-amber-300 shrink-0 ml-2">
                              Despesas: {formatBRL(tripExpensesSum)}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : plannedTrip || scheduled ? (
                      <div className="rounded-xl bg-white dark:bg-[#111926] p-3 border border-sky-200/80 dark:border-sky-800/50 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900 dark:text-sky-300">
                          <Package className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                          <span>
                            {plannedTrip?.cargoDescription ||
                              scheduled?.cargoDescription ||
                              'Próxima Carga'}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                          <span>{plannedTrip?.origin || scheduled?.origin}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span>{plannedTrip?.destination || scheduled?.destination}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-white dark:bg-[#111926] p-3 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                        Sem carga ativa no momento. Aguardando início de viagem pelo motorista ou
                        programação.
                      </div>
                    )}
                  </div>

                  {/* Rodapé do Card: Motorista & Hodômetro */}
                  <div
                    className={`flex items-center justify-between text-xs pt-2 border-t ${
                      isTraveling
                        ? 'border-slate-800 text-slate-300'
                        : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-semibold truncate">
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{driver?.name ?? 'Motorista'}</span>
                    </span>
                    <span className="font-bold shrink-0">
                      {truck.currentOdometer.toLocaleString('pt-BR')} km
                    </span>
                  </div>
                </div>
              );
            }
          )}
        </div>
      </section>

      {/* 3. BARRA DE FILTROS GLOBAIS DINÂMICOS */}
      <DashboardFilterBar
        trucks={trucks}
        drivers={drivers}
        value={filters}
        onChange={setFilters}
        resultCount={
          filteredData.filteredTrips.length +
          filteredData.filteredFuelLogs.length +
          filteredData.filteredMaintenanceLogs.length +
          filteredData.filteredTravelExpenses.length
        }
      />

      {/* 4. CARDS DE KPIS EXECUTIVOS (HIGH-TECH) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Receita Bruta */}
        <div className="bg-white dark:bg-[#111926] p-5 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between relative overflow-hidden transition-colors">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Faturamento Bruto
            </span>
            <div className="p-2.5 bg-emerald-500/10 rounded-2xl text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="my-3">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {formatBRL(metrics.totalRevenue)}
            </div>
            <div className="text-xs text-emerald-700 dark:text-emerald-400 font-bold mt-1.5 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{filteredTrips.length} viagem(ns) contabilizada(s)</span>
            </div>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
            <div className="bg-emerald-500 h-full rounded-full w-full" />
          </div>
        </div>

        {/* KPI 2: Custo Operacional Total */}
        <div className="bg-white dark:bg-[#111926] p-5 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between transition-colors">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Custo Operacional Total
            </span>
            <div className="p-2.5 bg-rose-500/10 rounded-2xl text-rose-600 dark:text-rose-400">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
          <div className="my-3">
            <div className="text-2xl sm:text-3xl font-extrabold text-rose-600 dark:text-rose-400 tracking-tight">
              {formatBRL(metrics.totalExpenses)}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-semibold mt-1.5 flex items-center justify-between">
              <span>Diesel + Comissões + Oficina + Despesas</span>
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                CPK: R$ {fmtCpk(metrics.fleetCpk)}/km
              </span>
            </div>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-rose-500 h-full rounded-full"
              style={{
                width: `${
                  metrics.totalRevenue > 0
                    ? Math.min(100, Math.round((metrics.totalExpenses / metrics.totalRevenue) * 100))
                    : 60
                }%`,
              }}
            />
          </div>
        </div>

        {/* KPI 3: Lucro Líquido Real */}
        <div className="bg-white dark:bg-[#111926] p-5 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between transition-colors">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Resultado Líquido
            </span>
            <div
              className={`p-2.5 rounded-2xl ${
                metrics.netProfit >= 0
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
              }`}
            >
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="my-3">
            <div
              className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                metrics.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatBRL(metrics.netProfit)}
            </div>
            <div className="text-xs font-semibold mt-1.5 flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md font-extrabold text-xs ${
                  metrics.profitMarginPercent >= 0
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                }`}
              >
                {metrics.profitMarginPercent}% margem
              </span>
              <span className="text-slate-500 dark:text-slate-400">Lucro livre</span>
            </div>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${
                metrics.netProfit >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
              style={{
                width: `${Math.max(0, Math.min(100, Math.abs(metrics.profitMarginPercent)))}%`,
              }}
            />
          </div>
        </div>

        {/* KPI 4: Telemetria de Combustível */}
        <div className="bg-white dark:bg-[#111926] p-5 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between transition-colors">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Eficiência &amp; Consumo
            </span>
            <div className="p-2.5 bg-sky-500/10 rounded-2xl text-sky-600 dark:text-sky-400">
              <Gauge className="w-5 h-5" />
            </div>
          </div>
          <div className="my-3">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {fmtKmL(metrics.fleetAverageKmL)} <span className="text-base font-bold text-slate-500 dark:text-slate-400">km/L</span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-semibold mt-1.5 flex items-center justify-between">
              <span>
                Diesel/KM: <strong className="text-slate-900 dark:text-white">R$ {fmtCpk(metrics.fleetFuelCpk)}</strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {Math.round(totalLitersAll).toLocaleString('pt-BR')} L
              </span>
            </div>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-sky-500 h-full rounded-full"
              style={{
                width: `${Math.min(100, Math.round((metrics.fleetAverageKmL / 4.0) * 100))}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* 4.1 PAINEL DE DADOS SEPARADOS: DIESEL vs OFICINA vs DIÁRIAS */}
      <section className="bg-white dark:bg-[#111926] rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/90 dark:border-slate-800 space-y-4 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              Detalhamento Separado de Custos: Diesel, Comissões, Oficina e Despesas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Visão isolada de cada centro de custo da frota (incluindo comissões dos motoristas)
            </p>
          </div>
          <span className="text-xs font-extrabold px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 self-start sm:self-auto">
            Custo Operacional: {formatBRL(separatedCosts.total)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 1: DIESEL */}
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-gradient-to-br from-emerald-50/70 to-white dark:from-emerald-950/30 dark:to-[#0b111a] p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-500/20 px-2.5 py-0.5 rounded-md">
                  <Fuel className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  1. Diesel &amp; Arla
                </span>
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2 tracking-tight">
                  {formatBRL(separatedCosts.diesel)}
                </div>
              </div>
              <span className="text-xs font-extrabold bg-emerald-600 text-white px-2.5 py-1 rounded-lg">
                {separatedCosts.dieselPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-200/60 dark:border-emerald-500/20 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Volume Abastecido</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {Math.round(totalLitersAll).toLocaleString('pt-BR')} Litros
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Abastecimentos</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {filteredFuelLogs.length} lançamento(s)
                </strong>
              </div>
            </div>

            <div className="w-full bg-emerald-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all"
                style={{ width: `${Math.max(4, separatedCosts.dieselPct)}%` }}
              />
            </div>
          </div>

          {/* Card 2: COMISSÕES DOS MOTORISTAS */}
          <div className="rounded-2xl border border-purple-200 dark:border-purple-500/30 bg-gradient-to-br from-purple-50/70 to-white dark:from-purple-950/30 dark:to-[#0b111a] p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-purple-900 dark:text-purple-300 bg-purple-100 dark:bg-purple-500/20 px-2.5 py-0.5 rounded-md">
                  <Award className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  2. Comissões Motoristas
                </span>
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2 tracking-tight">
                  {formatBRL(separatedCosts.comissoes)}
                </div>
              </div>
              <span className="text-xs font-extrabold bg-purple-600 text-white px-2.5 py-1 rounded-lg">
                {separatedCosts.comissoesPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-purple-200/60 dark:border-purple-500/20 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Viagens</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {filteredTrips.length} carga(s)
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Sobre Faturamento</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {metrics.totalRevenue > 0
                    ? `${((separatedCosts.comissoes / metrics.totalRevenue) * 100).toFixed(1)}%`
                    : '0%'}
                </strong>
              </div>
            </div>

            <div className="w-full bg-purple-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-purple-500 h-full rounded-full transition-all"
                style={{ width: `${Math.max(4, separatedCosts.comissoesPct)}%` }}
              />
            </div>
          </div>

          {/* Card 2: OFICINA */}
          <div className="rounded-2xl border border-sky-200 dark:border-sky-500/30 bg-gradient-to-br from-sky-50/70 to-white dark:from-sky-950/30 dark:to-[#0b111a] p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-sky-900 dark:text-sky-300 bg-sky-100 dark:bg-sky-500/20 px-2.5 py-0.5 rounded-md">
                  <Wrench className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  3. Gasto com Oficina
                </span>
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2 tracking-tight">
                  {formatBRL(separatedCosts.oficina)}
                </div>
              </div>
              <span className="text-xs font-extrabold bg-sky-600 text-white px-2.5 py-1 rounded-lg">
                {separatedCosts.oficinaPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-sky-200/60 dark:border-sky-500/20 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Manutenções</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {filteredData.filteredMaintenanceLogs.length} serviço(s)
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Prev. / Corretiva</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {separatedCosts.preventivaCount} prev. • {separatedCosts.corretivaCount} corr.
                </strong>
              </div>
            </div>

            <div className="w-full bg-sky-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-sky-500 h-full rounded-full transition-all"
                style={{ width: `${Math.max(4, separatedCosts.oficinaPct)}%` }}
              />
            </div>
          </div>

          {/* Card 3: DIÁRIAS & DESPESAS DE VIAGEM */}
          <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-gradient-to-br from-amber-50/70 to-white dark:from-amber-950/30 dark:to-[#0b111a] p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/20 px-2.5 py-0.5 rounded-md">
                  <Receipt className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  4. Diárias &amp; Descargas
                </span>
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2 tracking-tight">
                  {formatBRL(separatedCosts.diariasTotal)}
                </div>
              </div>
              <span className="text-xs font-extrabold bg-amber-500 text-slate-950 px-2.5 py-1 rounded-lg">
                {separatedCosts.diariasPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-amber-200/60 dark:border-amber-500/20 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Diárias / Alimentação</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {formatBRL(separatedCosts.dailyOnly)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Pedágios / Chapa</span>
                <strong className="text-slate-900 dark:text-white font-extrabold">
                  {formatBRL(separatedCosts.tollsAndChapa)}
                </strong>
              </div>
            </div>

            {(onAddExpense || (onClearExpenses && travelExpenses.length > 0)) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onAddExpense && (
                  <button
                    type="button"
                    onClick={() => setExpenseModal({ open: true, initial: null })}
                    className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-500/30 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Lançar Gasto
                  </button>
                )}
                {onClearExpenses && travelExpenses.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      confirm('Deseja zerar todas as diárias e despesas registradas?') &&
                      onClearExpenses()
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-500/30 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Zerar Diárias
                  </button>
                )}
              </div>
            )}

            <div className="w-full bg-amber-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-amber-500 h-full rounded-full transition-all"
                style={{ width: `${Math.max(4, separatedCosts.diariasPct)}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 4.2 COMISSIONAMENTO DE TODOS OS MOTORISTAS NA DASHBOARD */}
      <section className="bg-white dark:bg-[#111926] rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/90 dark:border-slate-800 space-y-4 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Comissionamento dos Motoristas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Resumo consolidado de comissões, viagens e caminhão fixo de cada motorista no período filtrado
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
              Total Comissões: {formatBRL(separatedCosts.comissoes)}
            </span>
            {onOpenCommissions && (
              <button
                type="button"
                onClick={onOpenCommissions}
                className={secondaryBtn}
              >
                <span>Ver Detalhes</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {driverCommissionsSummary.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
            Nenhum motorista encontrado para os filtros atuais.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {driverCommissionsSummary.map(
              ({ driver, fixedTruck, tripsCount, km, grossGenerated, commission }) => {
                const sharePct =
                  separatedCosts.comissoes > 0
                    ? Math.round((commission / separatedCosts.comissoes) * 100)
                    : 0;
                return (
                  <div
                    key={driver.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b111a]/80 p-4 flex flex-col justify-between gap-3 hover:border-emerald-500/40 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-400 text-slate-950 font-black text-sm flex items-center justify-center shrink-0 overflow-hidden">
                          {driver.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={driver.avatarUrl}
                              alt={driver.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            driver.name.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {driver.name}
                          </p>
                          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                            <TruckIcon className="w-3 h-3 shrink-0" />
                            <span>
                              {fixedTruck
                                ? `${fixedTruck.plate} (${fixedTruck.model})`
                                : 'Sem caminhão fixo'}
                            </span>
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                        {sharePct}%
                      </span>
                    </div>

                    <div className="rounded-xl bg-white dark:bg-[#111926] border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                          Comissão
                        </span>
                        <strong className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                          {formatBRL(commission)}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                        <span>
                          <strong>{tripsCount}</strong> carga(s) •{' '}
                          <strong>{km.toLocaleString('pt-BR')}</strong> km
                        </span>
                        <span>Frete: {formatBRL(grossGenerated)}</span>
                      </div>
                    </div>

                    <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all"
                        style={{ width: `${Math.max(tripsCount > 0 ? 8 : 0, sharePct)}%` }}
                      />
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* Alertas Ativos de Manutenção */}
      {metrics.activeAlerts.length > 0 && (
        <div className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 rounded-3xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <h2 className="text-base font-extrabold text-amber-950 dark:text-amber-200">
              Alertas Preditivos de Manutenção ({metrics.activeAlerts.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {metrics.activeAlerts.map((alert, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border ${
                  alert.severity === 'CRITICAL'
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/40 text-rose-900 dark:text-rose-200'
                    : 'bg-white dark:bg-[#111926] border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
                }`}
              >
                {alert.severity === 'CRITICAL' ? (
                  <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="text-xs space-y-1">
                  <div className="font-bold flex items-center gap-2">
                    <span className="bg-slate-900 dark:bg-slate-800 text-white px-2 py-0.5 rounded text-[11px]">
                      {alert.truckPlate}
                    </span>
                    <span>{alert.truckModel}</span>
                  </div>
                  <p>{alert.message}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Hodômetro Atual: {alert.currentOdometer.toLocaleString('pt-BR')} km • Revisão:{' '}
                    {alert.nextServiceOdometer.toLocaleString('pt-BR')} km
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. GRÁFICO PRINCIPAL: TELEMETRIA E DESEMPENHO POR CAMINHÃO + DONUT DE CUSTOS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between space-y-5 transition-colors">
          <div>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Activity className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    Performance Operacional por Caminhão
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Comparativo de Quilometragem Rodada, Custo de Combustível e Eficiência (km/L)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-stretch sm:self-auto">
                <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                <select
                  aria-label="Selecionar mês de referência"
                  value={selectedPeriodKey}
                  onChange={(e) => setSelectedPeriodKey(e.target.value)}
                  className="text-xs font-bold bg-slate-100 dark:bg-[#0b111a] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                >
                  <option value="ALL">
                    Período Acumulado ({metrics.truckMetrics.length} veículos)
                  </option>
                  {metrics.monthlyFuelSeries.map((m) => (
                    <option key={m.periodKey} value={m.periodKey}>
                      Mês: {m.periodLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={truckCardsData}
                  margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="gradKm" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#059669" stopOpacity={0.65} />
                    </linearGradient>
                    <linearGradient id="gradFuelCost" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#0284c7" stopOpacity={0.65} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" strokeOpacity={0.35} />
                  <XAxis
                    dataKey="plate"
                    tick={{ fontSize: 12, fontWeight: 700, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Number(v).toLocaleString('pt-BR')} km`}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `R$ ${(v / 1000).toFixed(0)}k`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '14px',
                      color: '#f8fafc',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                    itemStyle={{ color: '#f8fafc' }}
                    formatter={(value: any, name: any, item: any) => {
                      if (name === 'KM Rodados') {
                        const p = item?.payload;
                        return [
                          `${Number(value).toLocaleString('pt-BR')} km (Média: ${fmtKmL(
                            p?.monthlyAvgKmL ?? 0
                          )} km/L)`,
                          name,
                        ];
                      }
                      if (name === 'Combustível (R$)') {
                        const p = item?.payload;
                        return [
                          `${formatBRL(Number(value))} (R$ ${fmtCpk(p?.fuelCpk ?? 0)}/km)`,
                          name,
                        ];
                      }
                      return [formatBRL(Number(value)), name];
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, fontWeight: 600 }} />
                  <Bar
                    yAxisId="left"
                    dataKey="kmTraveled"
                    name="KM Rodados"
                    fill="url(#gradKm)"
                    radius={[8, 8, 0, 0]}
                    barSize={38}
                  />
                  <Bar
                    yAxisId="right"
                    dataKey="fuelCost"
                    name="Combustível (R$)"
                    fill="url(#gradFuelCost)"
                    radius={[8, 8, 0, 0]}
                    barSize={38}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Cards de Telemetria Individual de cada Caminhão */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            {truckCardsData.map((t) => (
              <div
                key={t.truckId}
                className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition ${
                  t.isAnomalous
                    ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/40'
                    : 'bg-slate-50/90 dark:bg-[#0b111a]/80 border-slate-200/90 dark:border-slate-800 hover:border-emerald-500/40'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-emerald-300 bg-white dark:bg-slate-800 px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      {t.plate}
                    </span>
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      {t.kmTraveled.toLocaleString('pt-BR')} km
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block truncate pt-0.5">
                    {t.model} • {Math.round(t.totalLiters).toLocaleString('pt-BR')} L
                  </span>
                </div>

                <div className="bg-white dark:bg-[#111926] rounded-xl p-3 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Consumo:</span>
                    <span
                      className={`text-sm font-extrabold ${
                        t.isAnomalous ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {fmtKmL(t.monthlyAvgKmL)} km/L
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Custo Diesel:</span>
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      R$ {fmtCpk(t.fuelCpk)} / km
                    </span>
                  </div>
                </div>

                {t.isAnomalous && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-rose-100 dark:bg-rose-950/50 text-rose-950 dark:text-rose-200 border border-rose-300 dark:border-rose-500/40 px-3 py-2 text-[11px]"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold uppercase tracking-wide text-rose-800 dark:text-rose-300">
                        Alerta {t.anomalyPeriodLabel ? `(${t.anomalyPeriodLabel})` : ''}
                      </strong>
                      <span>
                        {t.anomalyMessage ?? 'Consumo fora da faixa padrão (2,0 a 4,5 km/L).'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Gráfico 2: Donut de Composição de Custos com Barras de Proporção */}
        <div className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between transition-colors">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  Distribuição de Custos
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Peso de cada centro de custo na operação
                </p>
              </div>
            </div>

            <div className="h-56 w-full relative my-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={coloredCostBreakdown}
                    innerRadius={60}
                    outerRadius={86}
                    paddingAngle={4}
                    dataKey="value"
                    stroke="none"
                  >
                    {coloredCostBreakdown.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                    itemStyle={{ color: '#f8fafc' }}
                    formatter={(value: any) => formatBRL(Number(value))}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Gasto Total
                </span>
                <span className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {formatBRL(metrics.totalExpenses)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-3.5">
            {coloredCostBreakdown.map((item, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-md shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400">{item.pct}%</span>
                    <span className="font-extrabold text-slate-900 dark:text-white">{formatBRL(item.value)}</span>
                  </div>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, item.pct)}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6. EVOLUÇÃO MENSAL DE CONSUMO E CPK (AREA + LINE COM GRADIENTE) */}
      {metrics.monthlyFuelSeries.length > 0 && (
        <div className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 space-y-5 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Curva de Evolução Mensal (Média km/L vs Custo por KM)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Histórico consolidado de rendimento energético mês a mês
              </p>
            </div>
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl">
              {metrics.monthlyFuelSeries.length} período(s) analisado(s)
            </span>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={metrics.monthlyFuelSeries}
                margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="gradMonthlyKml" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" strokeOpacity={0.35} />
                <XAxis
                  dataKey="periodLabel"
                  tick={{ fontSize: 12, fontWeight: 700, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="kml"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${fmtKmL(Number(v))} km/L`}
                />
                <YAxis
                  yAxisId="cpk"
                  orientation="right"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$ ${fmtCpk(Number(v))}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '14px',
                    color: '#f8fafc',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                  itemStyle={{ color: '#f8fafc' }}
                  formatter={(val: any, name: any) => {
                    if (name === 'Média Mensal (km/L)') {
                      return [`${fmtKmL(Number(val))} km/L`, name];
                    }
                    return [`R$ ${fmtCpk(Number(val))} / km`, name];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12, fontWeight: 600 }} />
                <Area
                  yAxisId="kml"
                  type="monotone"
                  dataKey="monthlyAvgKmL"
                  name="Média Mensal (km/L)"
                  stroke="#10b981"
                  strokeWidth={3}
                  fill="url(#gradMonthlyKml)"
                />
                <Line
                  yAxisId="cpk"
                  type="monotone"
                  dataKey="fuelCpk"
                  name="Custo de Diesel por KM (R$)"
                  stroke="#0ea5e9"
                  strokeWidth={3}
                  dot={{ r: 5, fill: '#0ea5e9', strokeWidth: 2, stroke: '#fff' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 7. SEÇÃO DUPLA: DESPESAS DIÁRIAS DOS MOTORISTAS + CURVA DO PREÇO DO DIESEL */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Painel de Despesas Diárias Integradas do Motorista (Edição Exclusiva Admin) */}
        <div className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between space-y-4 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Despesas Diárias dos Motoristas
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    <ShieldCheck className="w-3 h-3" />
                    Edição Exclusiva Admin
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Somente o administrador pode editar, ajustar valores ou excluir gastos
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onAddExpense && (
                <button
                  type="button"
                  onClick={() => setExpenseModal({ open: true, initial: null })}
                  className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Novo Gasto
                </button>
              )}
              {onClearExpenses && travelExpenses.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    confirm('Tem certeza que deseja zerar todas as diárias registradas?') &&
                    onClearExpenses()
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-500/30 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Zerar
                </button>
              )}
              <span className="text-xs font-extrabold bg-slate-900 dark:bg-emerald-500/20 text-white dark:text-emerald-300 border border-transparent dark:border-emerald-500/30 px-3 py-1.5 rounded-xl">
                {formatBRL(totalDriverDailyExpenses)}
              </span>
            </div>
          </div>

          {filteredTravelExpenses.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 font-medium">
              Nenhuma despesa diária registrada no período selecionado (R$ 0,00).
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto pr-1">
              {filteredTravelExpenses.slice(0, 25).map((exp) => {
                const drv = drivers.find((d) => d.id === exp.driverId);
                const trk = trucks.find((t) => t.id === exp.truckId);
                const trp = trips.find((t) => t.id === exp.tripId);
                return (
                  <div
                    key={exp.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900 dark:text-white">
                          {EXPENSE_CATEGORY_LABELS[exp.category] ?? exp.category}
                        </span>
                        {trk && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-emerald-300 font-bold text-[10px]">
                            {trk.plate}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {drv?.name ?? 'Motorista'} • {formatDate(exp.date)}
                        {exp.description ? ` • ${exp.description}` : ''}
                        {trp ? ` • Carga: ${trp.origin} → ${trp.destination}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-amber-300">
                        {formatBRL(exp.amount)}
                      </span>
                      {onUpdateExpense && (
                        <button
                          type="button"
                          onClick={() => setExpenseModal({ open: true, initial: exp })}
                          title="Editar gasto (exclusivo Admin)"
                          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onRemoveExpense && (
                        <button
                          type="button"
                          onClick={() =>
                            confirm('Excluir este registro de gasto?') && onRemoveExpense(exp.id)
                          }
                          title="Excluir gasto (exclusivo Admin)"
                          className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Gráfico: Variação do Preço do Diesel S10 nos Postos */}
        <div className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between space-y-4 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Fuel className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Curva do Preço do Diesel S10 (R$/L)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Monitoramento dos valores pagos nos postos
                </p>
              </div>
            </div>
            {metrics.dieselPriceTrend.length > 0 && (
              <span className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-3 py-1.5 rounded-xl">
                Último: R$ {(metrics.dieselPriceTrend.at(-1)?.price ?? 0).toFixed(2).replace('.', ',')}/L
              </span>
            )}
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={metrics.dieselPriceTrend}
                margin={{ top: 10, right: 15, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="gradDieselPrice" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" strokeOpacity={0.35} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$ ${Number(v).toFixed(2)}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                  itemStyle={{ color: '#f8fafc' }}
                  formatter={(val: any, _name: any, item: any) => [
                    `R$ ${Number(val).toFixed(2)} / L (${item?.payload?.station || 'Posto'})`,
                    'Diesel S10',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke="#10b981"
                  strokeWidth={3}
                  fill="url(#gradDieselPrice)"
                  dot={{ r: 4, fill: '#10b981', strokeWidth: 2, stroke: '#fff' }}
                  activeDot={{ r: 6 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 8. RANKING DE RENTABILIDADE POR ROTA */}
      {routeList.length > 0 && (
        <div className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-200/90 dark:border-slate-800 space-y-4 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                Rentabilidade por Rota de Destino
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Comparativo de margem líquida real entre os trajetos operados
              </p>
            </div>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {routeList.length} rota(s) apurada(s)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {routeList.map((r, idx) => {
              const isProfit = r.net >= 0;
              return (
                <div
                  key={idx}
                  className="bg-slate-50/90 dark:bg-[#0b111a]/80 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white block truncate">
                      {r.route}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      {r.tripsCount} viagem(ns) • Bruto: {formatBRL(r.gross)}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-extrabold block ${
                        isProfit ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatBRL(r.net)}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        r.margin >= 30
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : r.margin >= 10
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {r.margin.toFixed(1)}% margem
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {expenseModal.open && (
        <AdminExpenseModal
          initial={expenseModal.initial}
          drivers={drivers}
          trucks={trucks}
          trips={trips}
          onClose={() => setExpenseModal({ open: false, initial: null })}
          onSave={async (payload) => {
            if (expenseModal.initial && onUpdateExpense) {
              const saved = await onUpdateExpense(expenseModal.initial.id, payload);
              if (saved) setExpenseModal({ open: false, initial: null });
            } else if (onAddExpense) {
              const saved = await onAddExpense(payload);
              if (saved) setExpenseModal({ open: false, initial: null });
            }
          }}
        />
      )}
    </div>
  );
};

function AdminExpenseModal({
  initial,
  drivers,
  trucks,
  trips,
  onSave,
  onClose,
}: {
  initial: TravelExpenseRecord | null;
  drivers: Driver[];
  trucks: Truck[];
  trips: FreightTrip[];
  onSave: (exp: TravelExpenseRecord) => Promise<void>;
  onClose: () => void;
}) {
  const [driverId, setDriverId] = useState(initial?.driverId ?? drivers[0]?.id ?? '');
  const [truckId, setTruckId] = useState(initial?.truckId ?? trucks[0]?.id ?? '');
  const [tripId, setTripId] = useState(initial?.tripId ?? '');
  const [category, setCategory] = useState<ExpenseCategoryType>(
    initial?.category ?? 'ALIMENTACAO'
  );
  const [date, setDate] = useState(
    initial?.date ? initial.date.slice(0, 10) : new Date().toISOString().slice(0, 10)
  );
  const [amount, setAmount] = useState(
    initial?.amount !== undefined ? String(initial.amount) : ''
  );
  const [description, setDescription] = useState(initial?.description ?? '');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverId) return;
    setSaving(true);
    try {
      await onSave({
        id: initial?.id ?? newId(),
        driverId,
        truckId: truckId || null,
        tripId: tripId || null,
        category,
        date: `${date}T12:00:00.000Z`,
        amount: Math.max(0, Number(amount) || 0),
        description: description.trim(),
        receiptPhotoUrl: initial?.receiptPhotoUrl ?? null,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={initial ? 'Editar Gasto / Diária (Admin)' : 'Lançar Gasto / Diária (Admin)'}
      subtitle="Controle exclusivo da administração. Alterações atualizam automaticamente o painel e os fretes vinculados."
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Categoria do Gasto *">
            <select
              className={inputCls}
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategoryType)}
            >
              {Object.entries(EXPENSE_CATEGORY_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Valor (R$) *">
            <input
              required
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              className={inputCls}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
            />
          </Field>

          <Field label="Motorista *">
            <select
              required
              className={inputCls}
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Data *">
            <input
              required
              type="date"
              className={inputCls}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>

          <Field label="Caminhão (Opcional)">
            <select
              className={inputCls}
              value={truckId}
              onChange={(e) => setTruckId(e.target.value)}
            >
              <option value="">Sem caminhão específico</option>
              {trucks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.plate} — {t.model}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Vincular a Frete / Viagem (Opcional)">
            <select
              className={inputCls}
              value={tripId}
              onChange={(e) => setTripId(e.target.value)}
            >
              <option value="">Despesa avulsa (sem vínculo)</option>
              {trips
                .filter((t) => t.status !== 'CANCELADO')
                .slice(0, 30)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {formatDate(t.startDate)} • {t.origin} → {t.destination}
                  </option>
                ))}
            </select>
          </Field>

          <Field label="Descrição / Observação" className="sm:col-span-2">
            <input
              className={inputCls}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Diária de viagem, refeição, estacionamento..."
            />
          </Field>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancelar
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{saving ? 'Salvando…' : initial ? 'Salvar Alterações' : 'Registrar Gasto'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
