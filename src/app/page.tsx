'use client';

import React, { useMemo, useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { DashboardView } from '@/components/DashboardView';
import { QuickEntryView } from '@/components/QuickEntryView';
import { FreightTripsView } from '@/components/FreightTripsView';
import { MaintenanceView } from '@/components/MaintenanceView';
import { CargoScheduleView } from '@/components/CargoScheduleView';
import { RegistrationsView } from '@/components/RegistrationsView';
import { DriverProductionView } from '@/components/DriverProductionView';
import { FleetSetsView } from '@/components/FleetSetsView';
import { ReportsView } from '@/components/ReportsView';
import { computeDashboardMetrics } from '@/mock-data';
import { useFleetStore } from '@/lib/store';
import { newId } from '@/components/ui';
import { CargoSchedule, FreightTrip } from '@/types';
import { splitDestination } from '@/lib/geo';

export default function Home() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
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

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        trucks: data.trucks,
        fuelLogs: data.fuelLogs,
        maintenanceLogs: data.maintenanceLogs,
        trips: data.trips.filter((t) => t.status !== 'CANCELADO'),
        travelExpenses: data.travelExpenses,
      }),
    [data.trucks, data.fuelLogs, data.maintenanceLogs, data.trips, data.travelExpenses]
  );

  const rawLastPrice = metrics.dieselPriceTrend.at(-1)?.price ?? 6.2;
  const lastDieselPrice = rawLastPrice >= 3 && rawLastPrice <= 15 ? rawLastPrice : 6.2;

  // Transforma uma carga agendada em frete efetivo (viagem em andamento, sem descontar custo estimado no frete)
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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} />

      {error && (
        <div role="alert" className="lg:pl-64 xl:pl-72 bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-sm">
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

      {/* Workspace com recuo da Sidebar no Desktop e pb extra no celular para menu inferior */}
      <div className="flex-1 flex flex-col lg:pl-64 xl:pl-72">
        <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:px-8 lg:py-7">
        {activeTab === 'dashboard' && (
          <DashboardView
            trucks={data.trucks}
            drivers={data.drivers}
            fuelLogs={data.fuelLogs}
            maintenanceLogs={data.maintenanceLogs}
            trips={data.trips}
            travelExpenses={data.travelExpenses}
            schedules={data.schedules}
            onOpenQuickEntry={() => setActiveTab('quick-entry')}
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
          />
        )}

        {activeTab === 'fleet-sets' && <FleetSetsView />}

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
