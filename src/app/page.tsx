'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, ArrowUpCircle, ArrowDownCircle } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { DashboardView } from '@/components/DashboardView';
import { QuickEntryView } from '@/components/QuickEntryView';
import { FreightTripsView } from '@/components/FreightTripsView';
import { MaintenanceView } from '@/components/MaintenanceView';
import { CargoScheduleView } from '@/components/CargoScheduleView';
import { RegistrationsView } from '@/components/RegistrationsView';
import { DriverProductionView } from '@/components/DriverProductionView';
import { FleetSetsView } from '@/components/FleetSetsView';
import { PayablesView } from '@/components/PayablesView';
import { ReceivablesView } from '@/components/ReceivablesView';
import { ReportsView } from '@/components/ReportsView';
import { computeDashboardMetrics } from '@/mock-data';
import { useFleetStore } from '@/lib/store';
import { formatBRL, newId } from '@/components/ui';
import { CargoSchedule, FreightTrip } from '@/types';
import { splitDestination } from '@/lib/geo';

interface FinanceAlertsSummary {
  payables: {
    overdueCount: number;
    overdueTotal: number;
    dueTodayCount: number;
    dueTodayTotal: number;
    dueSoonCount: number;
    dueSoonTotal: number;
  };
  receivables: {
    overdueCount: number;
    overdueTotal: number;
    dueTodayCount: number;
    dueSoonCount: number;
  };
  cnhAlerts: { id: string; name: string; cnhExpiry: string }[];
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [alerts, setAlerts] = useState<FinanceAlertsSummary | null>(null);

  const {
    data,
    loading,
    error,
    clearError,
    reload,
    addItem,
    updateItem,
    removeItem,
    addFuelLog,
    clearTravelExpenses,
  } = useFleetStore();

  const reloadAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/finance-alerts');
      if (res.ok) setAlerts(await res.json());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void reloadAlerts();
  }, [reloadAlerts]);

  const alertCounts = useMemo(() => {
    if (!alerts) return undefined;
    const payUrgent =
      alerts.payables.overdueCount + alerts.payables.dueTodayCount + alerts.payables.dueSoonCount;
    const recUrgent =
      alerts.receivables.overdueCount + alerts.receivables.dueTodayCount;
    return {
      payables: payUrgent,
      receivables: recUrgent,
    };
  }, [alerts]);

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        trucks: data.trucks,
        drivers: data.drivers,
        fuelLogs: data.fuelLogs,
        maintenanceLogs: data.maintenanceLogs,
        trips: data.trips.filter((t) => t.status !== 'CANCELADO'),
        travelExpenses: data.travelExpenses,
      }),
    [data.trucks, data.drivers, data.fuelLogs, data.maintenanceLogs, data.trips, data.travelExpenses]
  );

  const rawLastPrice = metrics.dieselPriceTrend.at(-1)?.price ?? 6.2;
  const lastDieselPrice = rawLastPrice >= 3 && rawLastPrice <= 15 ? rawLastPrice : 6.2;

  const convertScheduleToTrip = async (s: CargoSchedule) => {
    const truck = data.trucks.find((t) => t.id === s.truckId);
    const customer = data.customers.find((c) => c.id === s.customerId);
    if (!truck || !s.driverId) return;

    const parsedDest = splitDestination(s.destination);
    const destCity = parsedDest?.city ?? s.destination;
    const destState = parsedDest?.state ?? 'RS';

    const trip: FreightTrip = {
      id: newId(),
      truckId: truck.id,
      driverId: s.driverId,
      customerId: s.customerId,
      customerName: customer?.name ?? 'Cliente',
      origin: s.origin,
      destination: s.destination,
      destinationCity: destCity,
      destinationState: destState,
      startDate: s.pickupDate,
      endDate: s.deliveryDate ?? null,
      initialKm: truck.currentOdometer,
      finalKm: null,
      distanceKm: s.distanceKm,
      cargoDescription: s.cargoDescription,
      cargoWeightKg: s.cargoWeightKg,
      grossFreightValue: s.freightValue,
      tollCosts: 0,
      loadingUnloadingCosts: 0,
      otherExpenses: 0,
      netFreightValue: s.freightValue,
      paymentTerms: customer ? `${customer.paymentTermsDays} dias` : undefined,
      notes: s.notes,
      driverCommission: s.driverCommission ?? null,
      status: 'EM_VIAGEM',
    };
    const created = await addItem('trips', trip);
    if (!created) return;
    await updateItem('schedules', s.id, { status: 'EM_TRANSITO' });
    setActiveTab('trips');
  };

  if (loading && data.trucks.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b111a] text-emerald-400 text-sm font-semibold">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
          <span>Carregando dados da frota...</span>
        </div>
      </div>
    );
  }

  const hasDashboardAlerts =
    alerts &&
    (alerts.payables.overdueCount > 0 ||
      alerts.payables.dueTodayCount > 0 ||
      alerts.payables.dueSoonCount > 0 ||
      alerts.receivables.overdueCount > 0 ||
      alerts.cnhAlerts.length > 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} alertCounts={alertCounts} />

      {error && (
        <div
          role="alert"
          className="lg:pl-64 xl:pl-72 bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-sm"
        >
          <div className="max-w-[1600px] mx-auto px-4 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
            <span>
              <strong>Aviso:</strong> {error}
            </span>
            <span className="flex gap-2">
              <button onClick={reload} className="font-bold underline">
                Tentar novamente
              </button>
              <button onClick={clearError} className="font-bold underline">
                Fechar
              </button>
            </span>
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col lg:pl-64 xl:pl-72">
        <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:px-8 lg:py-7">
          {activeTab === 'dashboard' && (
            <div className="space-y-5">
              {hasDashboardAlerts && alerts && (
                <div className="rounded-2xl border-2 border-amber-400/60 dark:border-amber-500/40 bg-gradient-to-r from-amber-50 via-white to-rose-50 dark:from-amber-950/30 dark:via-[#111926] dark:to-rose-950/25 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-center gap-3">
                    <span className="p-2.5 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-300">
                      <BellRing className="w-5 h-5" />
                    </span>
                    <div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Alertas de Vencimento da Frota
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5">
                        {alerts.payables.overdueCount > 0 && (
                          <strong className="text-rose-600 dark:text-rose-400">
                            {alerts.payables.overdueCount} boleto(s) em atraso ({formatBRL(alerts.payables.overdueTotal)})
                          </strong>
                        )}
                        {alerts.payables.dueTodayCount > 0 && (
                          <strong className="text-amber-700 dark:text-amber-300">
                            {alerts.payables.dueTodayCount} vence(m) hoje ({formatBRL(alerts.payables.dueTodayTotal)})
                          </strong>
                        )}
                        {alerts.payables.dueSoonCount > 0 && (
                          <span>
                            {alerts.payables.dueSoonCount} boleto(s) nos próximos 7 dias ({formatBRL(alerts.payables.dueSoonTotal)})
                          </span>
                        )}
                        {alerts.receivables.overdueCount > 0 && (
                          <strong className="text-emerald-700 dark:text-emerald-300">
                            {alerts.receivables.overdueCount} conta(s) a receber vencida(s) ({formatBRL(alerts.receivables.overdueTotal)})
                          </strong>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('payables')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
                    >
                      <ArrowUpCircle className="w-4 h-4" /> Ver Contas a Pagar
                    </button>
                    {alerts.receivables.overdueCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('receivables')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition"
                      >
                        <ArrowDownCircle className="w-4 h-4" /> Ver Contas a Receber
                      </button>
                    )}
                  </div>
                </div>
              )}

              <DashboardView
                trucks={data.trucks}
                drivers={data.drivers}
                fuelLogs={data.fuelLogs}
                maintenanceLogs={data.maintenanceLogs}
                trips={data.trips}
                travelExpenses={data.travelExpenses}
                schedules={data.schedules}
                onOpenQuickEntry={() => setActiveTab('quick-entry')}
                onOpenCommissions={() => setActiveTab('production')}
                onAddExpense={async (e) => {
                  const saved = await addItem('travelExpenses', e);
                  if (saved) await reload();
                  return saved;
                }}
                onUpdateExpense={async (id, patch) => {
                  const saved = await updateItem('travelExpenses', id, patch);
                  if (saved) await reload();
                  return saved;
                }}
                onRemoveExpense={async (id) => {
                  const ok = await removeItem('travelExpenses', id);
                  if (ok) await reload();
                  return ok;
                }}
                onClearExpenses={clearTravelExpenses}
              />
            </div>
          )}

          {activeTab === 'quick-entry' && (
            <QuickEntryView
              trucks={data.trucks}
              drivers={data.drivers}
              fuelLogs={data.fuelLogs}
              onSubmitLog={addFuelLog}
              onRemoveLog={(id) => removeItem('fuelLogs', id)}
            />
          )}

          {activeTab === 'trips' && (
            <FreightTripsView
              trips={data.trips}
              trucks={data.trucks}
              drivers={data.drivers}
              customers={data.customers}
              fuelLogs={data.fuelLogs}
              estKmL={metrics.fleetAverageKmL || 2.1}
              estDieselPrice={lastDieselPrice}
              onAdd={(t) => addItem('trips', t)}
              onUpdate={(id, patch) => updateItem('trips', id, patch)}
              onRemove={(id) => removeItem('trips', id)}
              onAddFuelLog={addFuelLog}
              onRemoveFuelLog={(id) => removeItem('fuelLogs', id)}
              onAddCustomer={(c) => addItem('customers', c)}
              onAddDriver={(d) => addItem('drivers', d)}
              onAddTruck={(t) => addItem('trucks', t)}
            />
          )}

          {activeTab === 'schedule' && (
            <CargoScheduleView
              schedules={data.schedules}
              customers={data.customers}
              trucks={data.trucks}
              drivers={data.drivers}
              onAdd={(s) => addItem('schedules', s)}
              onAddCustomer={(c) => addItem('customers', c)}
              onUpdate={(id, patch) => updateItem('schedules', id, patch)}
              onRemove={(id) => removeItem('schedules', id)}
              onConvert={convertScheduleToTrip}
            />
          )}

          {activeTab === 'production' && (
            <DriverProductionView
              drivers={data.drivers}
              trips={data.trips}
              trucks={data.trucks}
              travelExpenses={data.travelExpenses}
              onUpdateDriver={(id, patch) => updateItem('drivers', id, patch)}
              onUpdateTrip={(id, patch) => updateItem('trips', id, patch)}
              onRemoveTrip={(id) => removeItem('trips', id)}
              onUpdateExpense={async (id, patch) => {
                const saved = await updateItem('travelExpenses', id, patch);
                if (saved) await reload();
                return saved;
              }}
              onRemoveExpense={async (id) => {
                const ok = await removeItem('travelExpenses', id);
                if (ok) await reload();
                return ok;
              }}
            />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceView
              maintenances={data.maintenanceLogs}
              trucks={data.trucks}
              onAdd={(m) => addItem('maintenanceLogs', m)}
              onUpdate={(id, patch) => updateItem('maintenanceLogs', id, patch)}
              onRemove={(id) => removeItem('maintenanceLogs', id)}
              onPayablesChanged={reloadAlerts}
              onGoToPayables={() => setActiveTab('payables')}
            />
          )}

          {activeTab === 'fleet-sets' && (
            <FleetSetsView
              onAddTruck={(t) => addItem('trucks', t)}
              onUpdateTruck={(id, patch) => updateItem('trucks', id, patch)}
              onRemoveTruck={(id) => removeItem('trucks', id)}
              onReloadStore={reload}
            />
          )}

          {activeTab === 'payables' && <PayablesView onDataChanged={reloadAlerts} />}

          {activeTab === 'receivables' && <ReceivablesView onDataChanged={reloadAlerts} />}

          {activeTab === 'reports' && (
            <ReportsView
              trucks={data.trucks}
              drivers={data.drivers}
              trips={data.trips}
              fuelLogs={data.fuelLogs}
              maintenanceLogs={data.maintenanceLogs}
              travelExpenses={data.travelExpenses}
            />
          )}

          {activeTab === 'registrations' && (
            <RegistrationsView
              trucks={data.trucks}
              drivers={data.drivers}
              customers={data.customers}
              tireSuppliers={data.tireSuppliers}
              onAddTruck={(t) => addItem('trucks', t)}
              onUpdateTruck={(id, patch) => updateItem('trucks', id, patch)}
              onAddDriver={(d) => addItem('drivers', d)}
              onUpdateDriver={(id, patch) => updateItem('drivers', id, patch)}
              onAddCustomer={(c) => addItem('customers', c)}
              onUpdateCustomer={(id, patch) => updateItem('customers', id, patch)}
              onAddSupplier={(s) => addItem('tireSuppliers', s)}
              onUpdateSupplier={(id, patch) => updateItem('tireSuppliers', id, patch)}
              onRemove={(key, id) => removeItem(key, id)}
            />
          )}
        </main>

        <footer className="hidden lg:block bg-white/50 dark:bg-[#0b111a] text-slate-400 border-t border-slate-200/80 dark:border-slate-800/90 py-4 text-center text-xs">
          <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">VSM Garcia</span> • Controle Operacional de Frota • &copy; 2026
        </footer>
      </div>
    </div>
  );
}
