'use client';

import React, { useMemo, useState } from 'react';
import {
  Navigation,
  ArrowRight,
  Plus,
  Package,
  Route,
  MapPin,
  Trash2,
  Pencil,
  MessageSquare,
  Fuel,
  Check,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { FreightTrip, Truck, Driver, Customer, TripStatus, FuelLog } from '@/types';
import {
  Field,
  Modal,
  EmptyState,
  Badge,
  inputCls,
  primaryBtn,
  secondaryBtn,
  formatBRL,
  formatDate,
  newId,
} from '@/components/ui';
import { Combobox } from '@/components/ui/combobox';
import { BR_STATES, splitDestination } from '@/lib/geo';

interface FreightTripsViewProps {
  trips: FreightTrip[];
  trucks: Truck[];
  drivers: Driver[];
  customers: Customer[];
  fuelLogs: FuelLog[];
  estKmL: number;
  estDieselPrice: number;
  onAdd: (trip: FreightTrip) => Promise<unknown> | void;
  onUpdate: (id: string, patch: Partial<FreightTrip>) => Promise<unknown> | void;
  onRemove?: (id: string) => void;
  onAddFuelLog?: (log: FuelLog) => Promise<unknown>;
  onRemoveFuelLog?: (id: string) => Promise<boolean>;
  onAddCustomer?: (customer: Customer) => Promise<Customer | null>;
  onAddDriver?: (driver: Driver) => Promise<Driver | null>;
  onAddTruck?: (truck: Truck) => Promise<Truck | null>;
}

const statusLabel: Record<TripStatus, string> = {
  PLANEJADO: 'Planejado',
  EM_VIAGEM: 'Em viagem',
  CONCLUIDO: 'Concluído',
  CANCELADO: 'Cancelado',
};
const statusTone: Record<TripStatus, 'slate' | 'green' | 'amber' | 'red'> = {
  PLANEJADO: 'amber',
  EM_VIAGEM: 'green',
  CONCLUIDO: 'slate',
  CANCELADO: 'red',
};

const emptyForm = {
  customerId: '',
  truckId: '',
  driverId: '',
  origin: '',
  destinationCity: '',
  destinationState: 'RS',
  destination: '',
  distanceKm: '',
  cargoDescription: '',
  cargoWeightKg: '',
  grossFreightValue: '',
  startDate: '',
  endDate: '',
  initialKm: '',
  finalKm: '',
  paymentTerms: '',
  driverCommission: '',
  notes: '',
  status: 'PLANEJADO' as TripStatus,
};

const emptyDieselForm = {
  truckId: '',
  driverId: '',
  date: '',
  odometer: '',
  liters: '',
  totalAmount: '',
  gasStationName: 'Posto Rodovia',
};

export const FreightTripsView: React.FC<FreightTripsViewProps> = ({
  trips,
  trucks,
  drivers,
  customers,
  fuelLogs,
  estDieselPrice,
  onAdd,
  onUpdate,
  onRemove,
  onAddFuelLog,
  onRemoveFuelLog,
  onAddCustomer,
  onAddDriver,
  onAddTruck,
}) => {
  const [viewTab, setViewTab] = useState<'fretes' | 'diesel'>('fretes');
  const [selectedTruck, setSelectedTruck] = useState<string>('ALL');
  const [open, setOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'frete' | 'diesel'>('frete');
  const [dieselOnlyMode, setDieselOnlyMode] = useState(false);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [modalDiesel, setModalDiesel] = useState(emptyDieselForm);
  const [savingModal, setSavingModal] = useState(false);

  // Estado da Aba Principal de Diesel (para lançar diesel direto pela aba)
  const [pageDiesel, setPageDiesel] = useState(() => ({
    ...emptyDieselForm,
    truckId: trucks[0]?.id ?? '',
    driverId: drivers[0]?.id ?? '',
    date: new Date().toISOString().slice(0, 10),
    odometer: trucks[0]?.currentOdometer ? String(trucks[0].currentOdometer) : '',
  }));
  const [savingPageDiesel, setSavingPageDiesel] = useState(false);
  const [dieselSuccess, setDieselSuccess] = useState<string | null>(null);

  // Sub-modais de criação rápida (Inline Creation)
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickCustomerName, setQuickCustomerName] = useState('');
  const [quickCustomerPhone, setQuickCustomerPhone] = useState('');

  const [quickTruckOpen, setQuickTruckOpen] = useState(false);
  const [quickTruckPlate, setQuickTruckPlate] = useState('');

  const [quickDriverOpen, setQuickDriverOpen] = useState(false);
  const [quickDriverName, setQuickDriverName] = useState('');
  const [quickDriverPhone, setQuickDriverPhone] = useState('');

  const safeRefDieselPrice =
    estDieselPrice >= 3 && estDieselPrice <= 15 ? estDieselPrice : 6.2;

  const filteredTrips = (selectedTruck === 'ALL'
    ? trips
    : trips.filter((t) => t.truckId === selectedTruck)
  )
    .slice()
    .sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime());

  const filteredFuelLogs = (selectedTruck === 'ALL'
    ? fuelLogs
    : fuelLogs.filter((f) => f.truckId === selectedTruck)
  )
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const totalDieselFiltered = useMemo(
    () => filteredFuelLogs.reduce((acc, f) => acc + (Number(f.totalAmount) || 0), 0),
    [filteredFuelLogs]
  );

  const getTruckPlate = (id: string) => trucks.find((t) => t.id === id)?.plate || 'Caminhão';
  const getDriverName = (id: string) => drivers.find((d) => d.id === id)?.name || 'Motorista';

  const set = (k: keyof typeof emptyForm) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const selectedDriverPct = useMemo(() => {
    const d = drivers.find((x) => x.id === form.driverId);
    return d?.commissionPercent != null ? Number(d.commissionPercent) : 10;
  }, [drivers, form.driverId]);

  const suggestedCommission = useMemo(
    () => Number((((Number(form.grossFreightValue) || 0) * selectedDriverPct) / 100).toFixed(2)),
    [form.grossFreightValue, selectedDriverPct]
  );

  const freightPerKm = useMemo(() => {
    const km = Number(form.distanceKm) || 0;
    const gross = Number(form.grossFreightValue) || 0;
    return km > 0 ? gross / km : 0;
  }, [form.distanceKm, form.grossFreightValue]);

  const openModal = (initialTab: 'frete' | 'diesel' = 'frete') => {
    setEditingTripId(null);
    setDieselOnlyMode(false);
    setModalTab(initialTab);
    const defaultTruck =
      (selectedTruck !== 'ALL' ? trucks.find((t) => t.id === selectedTruck) : null) ?? trucks[0];
    const todayIso = new Date().toISOString().slice(0, 10);
    setForm({
      ...emptyForm,
      truckId: defaultTruck?.id ?? '',
      driverId: drivers[0]?.id ?? '',
      customerId: customers[0]?.id ?? '',
      destinationState: 'RS',
      startDate: todayIso,
      initialKm: defaultTruck ? String(defaultTruck.currentOdometer) : '',
      paymentTerms: customers[0] ? `${customers[0].paymentTermsDays} dias` : '',
      status: 'PLANEJADO',
    });
    setModalDiesel({
      ...emptyDieselForm,
      truckId: defaultTruck?.id ?? '',
      driverId: drivers[0]?.id ?? '',
      date: todayIso,
      odometer: defaultTruck ? String(defaultTruck.currentOdometer) : '',
    });
    setOpen(true);
  };

  const openDieselForTrip = (trip: FreightTrip) => {
    const trk = trucks.find((t) => t.id === trip.truckId);
    const dateStr = trip.startDate
      ? trip.startDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    setEditingTripId(null);
    setDieselOnlyMode(true);
    setModalTab('diesel');
    setModalDiesel({
      truckId: trip.truckId,
      driverId: trip.driverId,
      date: dateStr,
      odometer: String(trip.finalKm || trip.initialKm || trk?.currentOdometer || 0),
      liters: '',
      totalAmount: '',
      gasStationName: `Viagem ${trip.origin} → ${trip.destination}`,
    });
    setOpen(true);
  };

  const openEditModal = (trip: FreightTrip) => {
    setEditingTripId(trip.id);
    setDieselOnlyMode(false);
    setModalTab('frete');
    const parsedDest = splitDestination(trip.destination);
    const dateStr = trip.startDate
      ? trip.startDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const trk = trucks.find((t) => t.id === trip.truckId);

    setForm({
      customerId: trip.customerId || '',
      truckId: trip.truckId,
      driverId: trip.driverId,
      origin: trip.origin,
      destinationCity: trip.destinationCity || parsedDest?.city || trip.destination,
      destinationState: trip.destinationState || parsedDest?.state || 'RS',
      destination: trip.destination,
      distanceKm: trip.distanceKm ? String(trip.distanceKm) : '',
      cargoDescription: trip.cargoDescription || '',
      cargoWeightKg: trip.cargoWeightKg ? String(trip.cargoWeightKg) : '',
      grossFreightValue: String(trip.grossFreightValue || 0),
      startDate: dateStr,
      endDate: trip.endDate ? trip.endDate.slice(0, 10) : '',
      initialKm: String(trip.initialKm || 0),
      finalKm: trip.finalKm ? String(trip.finalKm) : '',
      paymentTerms: trip.paymentTerms || '',
      driverCommission:
        trip.driverCommission !== null && trip.driverCommission !== undefined
          ? String(trip.driverCommission)
          : '',
      notes: trip.notes || '',
      status: trip.status || 'EM_VIAGEM',
    });
    setModalDiesel({
      truckId: trip.truckId,
      driverId: trip.driverId,
      date: dateStr,
      odometer: String(trip.finalKm || trip.initialKm || trk?.currentOdometer || 0),
      liters: '',
      totalAmount: '',
      gasStationName: `Viagem ${trip.origin} → ${trip.destination}`,
    });
    setOpen(true);
  };

  // Handlers para salvamento de cadastro rápido
  const handleSaveQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustomerName.trim() || !quickCustomerPhone.trim()) return;

    const newCust: Customer = {
      id: newId(),
      name: quickCustomerName.trim(),
      phone: quickCustomerPhone.trim(),
      cnpj: null,
      contactName: quickCustomerName.trim(),
      email: '',
      city: '',
      state: '',
      paymentTermsDays: 30,
    };

    const created = onAddCustomer ? await onAddCustomer(newCust) : null;
    if (!created?.id) return;
    setForm((f) => ({ ...f, customerId: created.id }));
    setQuickCustomerName('');
    setQuickCustomerPhone('');
    setQuickCustomerOpen(false);
  };

  const handleSaveQuickTruck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPlate = quickTruckPlate.trim().toUpperCase();
    if (!cleanPlate) return;

    const newTrk: Truck = {
      id: newId(),
      plate: cleanPlate,
      model: 'Caminhão Cadastrado Rápido',
      brand: 'Diversas',
      year: new Date().getFullYear(),
      tankCapacityLiters: 600,
      initialOdometer: 0,
      currentOdometer: 0,
      status: 'ATIVO',
      createdAt: new Date().toISOString(),
    };

    const created = onAddTruck ? await onAddTruck(newTrk) : null;
    if (!created?.id) return;
    setForm((f) => ({ ...f, truckId: created.id }));
    setModalDiesel((d) => ({ ...d, truckId: created.id }));
    setQuickTruckPlate('');
    setQuickTruckOpen(false);
  };

  const handleSaveQuickDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickDriverName.trim() || !quickDriverPhone.trim()) return;

    const newDrv: Driver = {
      id: newId(),
      name: quickDriverName.trim(),
      phone: quickDriverPhone.trim(),
      cnhNumber: null,
      cnhCategory: 'E',
      status: 'ATIVO',
    };

    const created = onAddDriver ? await onAddDriver(newDrv) : null;
    if (!created?.id) return;
    setForm((f) => ({ ...f, driverId: created.id }));
    setModalDiesel((d) => ({ ...d, driverId: created.id }));
    setQuickDriverName('');
    setQuickDriverPhone('');
    setQuickDriverOpen(false);
  };

  const buildFuelLogFromState = (
    dState: typeof emptyDieselForm,
    fallbackTruckId: string,
    fallbackDriverId: string,
    fallbackDate: string
  ): FuelLog | null => {
    const amount = Number(dState.totalAmount) || 0;
    const rawLiters = Number(dState.liters) || 0;
    if (amount <= 0 && rawLiters <= 0) return null;

    const resolvedTotal = amount > 0 ? amount : Number((rawLiters * safeRefDieselPrice).toFixed(2));
    const resolvedLiters =
      rawLiters > 0 ? rawLiters : Number((resolvedTotal / safeRefDieselPrice).toFixed(2));
    const pricePerLiter =
      resolvedLiters > 0 ? Number((resolvedTotal / resolvedLiters).toFixed(3)) : safeRefDieselPrice;

    const chosenTruckId = dState.truckId || fallbackTruckId || trucks[0]?.id || '';
    const chosenDriverId = dState.driverId || fallbackDriverId || drivers[0]?.id || '';
    if (!chosenTruckId || !chosenDriverId) return null;

    const trk = trucks.find((t) => t.id === chosenTruckId);
    const odo = Number(dState.odometer) || trk?.currentOdometer || 0;
    const dateIso = `${dState.date || fallbackDate || new Date().toISOString().slice(0, 10)}T12:00:00.000Z`;

    return {
      id: newId(),
      truckId: chosenTruckId,
      driverId: chosenDriverId,
      date: dateIso,
      odometer: odo,
      fuelType: 'DIESEL_S10',
      liters: resolvedLiters,
      pricePerLiter,
      totalAmount: resolvedTotal,
      arlaLiters: 0,
      arlaAmount: 0,
      gasStationName: dState.gasStationName.trim() || 'Posto Rodovia',
      createdAt: new Date().toISOString(),
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingModal) return;

    // Modo rápido apenas Diesel (aberto pelo botão "+ Diesel" de um frete existente)
    if (dieselOnlyMode) {
      if (!onAddFuelLog) return;
      const fuelLog = buildFuelLogFromState(
        modalDiesel,
        modalDiesel.truckId,
        modalDiesel.driverId,
        modalDiesel.date
      );
      if (!fuelLog) return;
      setSavingModal(true);
      try {
        await onAddFuelLog(fuelLog);
        setOpen(false);
        setDieselOnlyMode(false);
      } finally {
        setSavingModal(false);
      }
      return;
    }

    const customer = customers.find((c) => c.id === form.customerId);
    const truck = trucks.find((t) => t.id === form.truckId);
    if (!truck) {
      setModalTab('frete');
      return;
    }

    const city = form.destinationCity.trim();
    const state = form.destinationState.trim().toUpperCase();
    const grossVal = Number(form.grossFreightValue) || 0;
    if (!form.origin.trim() || !city || !state || !form.cargoDescription.trim() || grossVal <= 0) {
      setModalTab('frete');
      return;
    }

    const fullDestination = `${city} - ${state}`;
    const km = Number(form.distanceKm) || 0;
    const initKm = form.initialKm ? Number(form.initialKm) : truck.currentOdometer;
    const finKm = form.finalKm ? Number(form.finalKm) : null;
    const commissionVal =
      form.driverCommission.trim() !== ''
        ? Math.max(0, Number(form.driverCommission) || 0)
        : suggestedCommission > 0
          ? suggestedCommission
          : null;

    setSavingModal(true);
    try {
      // Sem contabilizar custo do frete: valor líquido = valor bruto do frete
      if (editingTripId) {
        const existingTrip = trips.find((t) => t.id === editingTripId);
        await onUpdate(editingTripId, {
          truckId: form.truckId,
          driverId: form.driverId,
          customerId: customer?.id ?? existingTrip?.customerId ?? '',
          customerName: customer?.name ?? existingTrip?.customerName ?? 'Cliente',
          origin: form.origin.trim(),
          destination: fullDestination,
          destinationCity: city,
          destinationState: state,
          startDate: `${form.startDate}T00:00:00.000Z`,
          endDate: form.endDate ? `${form.endDate}T00:00:00.000Z` : null,
          initialKm: initKm,
          finalKm: finKm,
          distanceKm: km || (finKm && initKm && finKm > initKm ? finKm - initKm : 0),
          cargoDescription: form.cargoDescription.trim(),
          cargoWeightKg: Number(form.cargoWeightKg) || 0,
          grossFreightValue: grossVal,
          tollCosts: 0,
          loadingUnloadingCosts: 0,
          otherExpenses: 0,
          netFreightValue: grossVal,
          paymentTerms: form.paymentTerms.trim(),
          driverCommission: commissionVal,
          notes: form.notes.trim(),
          status: form.status || 'EM_VIAGEM',
        });
      } else {
        const trip: FreightTrip = {
          id: newId(),
          truckId: form.truckId,
          driverId: form.driverId,
          customerId: customer?.id ?? '',
          customerName: customer?.name ?? 'Cliente',
          origin: form.origin.trim(),
          destination: fullDestination,
          destinationCity: city,
          destinationState: state,
          startDate: `${form.startDate}T00:00:00.000Z`,
          endDate: form.endDate ? `${form.endDate}T00:00:00.000Z` : null,
          initialKm: initKm,
          finalKm: finKm,
          distanceKm: km,
          cargoDescription: form.cargoDescription.trim(),
          cargoWeightKg: Number(form.cargoWeightKg) || 0,
          grossFreightValue: grossVal,
          tollCosts: 0,
          loadingUnloadingCosts: 0,
          otherExpenses: 0,
          netFreightValue: grossVal,
          paymentTerms: form.paymentTerms.trim(),
          driverCommission: commissionVal,
          notes: form.notes.trim(),
          status: form.status || 'PLANEJADO',
        };
        await onAdd(trip);
      }

      // Se preencheu Diesel na Aba 2 do modal, registra o abastecimento automaticamente
      if (onAddFuelLog) {
        const fuelLog = buildFuelLogFromState(
          modalDiesel,
          form.truckId,
          form.driverId,
          form.startDate
        );
        if (fuelLog) {
          await onAddFuelLog(fuelLog);
        }
      }

      setOpen(false);
      setEditingTripId(null);
    } finally {
      setSavingModal(false);
    }
  };

  const handlePageDieselSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddFuelLog || savingPageDiesel) return;
    const fuelLog = buildFuelLogFromState(
      pageDiesel,
      pageDiesel.truckId || trucks[0]?.id || '',
      pageDiesel.driverId || drivers[0]?.id || '',
      pageDiesel.date
    );
    if (!fuelLog) return;

    setSavingPageDiesel(true);
    setDieselSuccess(null);
    try {
      const saved = await onAddFuelLog(fuelLog);
      if (saved) {
        setPageDiesel((prev) => ({
          ...prev,
          liters: '',
          totalAmount: '',
          odometer: fuelLog.odometer > 0 ? String(fuelLog.odometer) : prev.odometer,
        }));
        setDieselSuccess(`Diesel de ${formatBRL(fuelLog.totalAmount)} registrado com sucesso!`);
        setTimeout(() => setDieselSuccess(null), 4000);
      }
    } finally {
      setSavingPageDiesel(false);
    }
  };

  // Opções para Comboboxes
  const customerOptions = customers.map((c) => ({
    value: c.id,
    label: c.name,
    hint: c.phone || undefined,
  }));

  const truckOptions = trucks.map((t) => ({
    value: t.id,
    label: t.plate,
    hint: `${t.model} • ${t.currentOdometer.toLocaleString()} km`,
  }));

  const driverOptions = drivers.map((d) => ({
    value: d.id,
    label: d.name,
    hint: d.phone || undefined,
  }));

  const modalDieselAmountNum = Number(modalDiesel.totalAmount) || 0;
  const modalDieselLitersNum = Number(modalDiesel.liters) || 0;
  const hasModalDiesel = modalDieselAmountNum > 0 || modalDieselLitersNum > 0;

  return (
    <div className="space-y-6">
      {/* Header com Abas (Fretes vs Diesel), Filtro e Botão */}
      <div className="bg-white dark:bg-[#111926] p-5 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Navigation className="w-5 h-5 text-emerald-500" />
              Lançamento de Fretes &amp; Diesel
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Registre os fretes realizados sem descontar custos estimados e lance o diesel separadamente na aba dedicada.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row w-full md:w-auto items-stretch sm:items-center gap-3">
            <select
              aria-label="Filtrar por caminhão"
              value={selectedTruck}
              onChange={(e) => setSelectedTruck(e.target.value)}
              className="text-xs font-semibold p-2.5 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            >
              <option value="ALL">Todos os caminhões ({trucks.length})</option>
              {trucks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.plate} - {t.model}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => openModal('frete')} className={primaryBtn}>
              <Plus className="w-4 h-4" />
              Novo Frete
            </button>
          </div>
        </div>

        {/* Abas da tela de Fretes: 1) Fretes Lançados  |  2) Lançar Diesel */}
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setViewTab('fretes')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              viewTab === 'fretes'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 shadow-sm'
                : 'bg-slate-100 dark:bg-[#0b111a] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent dark:border-slate-800'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Fretes Lançados ({filteredTrips.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setViewTab('diesel')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              viewTab === 'diesel'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 shadow-sm'
                : 'bg-slate-100 dark:bg-[#0b111a] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent dark:border-slate-800'
            }`}
          >
            <Fuel className="w-4 h-4" />
            <span>Aba de Diesel ({filteredFuelLogs.length})</span>
          </button>
        </div>
      </div>

      {/* ================= ABA 1 DA PÁGINA: LISTA DE FRETES (SEM CUSTO DEDUZIDO) ================= */}
      {viewTab === 'fretes' && (
        <>
          {filteredTrips.length === 0 && (
            <EmptyState text="Nenhum frete encontrado para este filtro." />
          )}

          <div className="grid grid-cols-1 gap-4">
            {filteredTrips.map((trip) => {
              const kmDistance =
                trip.distanceKm ??
                (trip.finalKm && trip.initialKm ? trip.finalKm - trip.initialKm : 0);
              const status = trip.status ?? 'CONCLUIDO';

              return (
                <div
                  key={trip.id}
                  className="bg-white dark:bg-[#111926] p-5 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 hover:ring-emerald-500/60 transition-all space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="bg-slate-900 dark:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold px-2.5 py-0.5 rounded-lg">
                          {getTruckPlate(trip.truckId)}
                        </span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-lg">
                          {trip.customerName}
                        </span>
                        <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>
                        {trip.destinationState && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/50 px-2 py-0.5 rounded-md">
                            <MapPin className="w-3 h-3 text-emerald-500" />
                            {trip.destinationCity
                              ? `${trip.destinationCity}/${trip.destinationState}`
                              : trip.destinationState}
                          </span>
                        )}
                      </div>
                      <div className="text-base font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <span>{trip.origin}</span>
                        <ArrowRight className="w-4 h-4 text-emerald-500" />
                        <span>{trip.destination}</span>
                      </div>
                      {trip.cargoDescription && (
                        <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-emerald-500" />
                          {trip.cargoDescription}
                          {trip.cargoWeightKg
                            ? ` • ${trip.cargoWeightKg.toLocaleString('pt-BR')} kg`
                            : ''}
                        </div>
                      )}
                    </div>

                    <div className="text-left sm:text-right bg-slate-50 dark:bg-[#0b111a] sm:bg-transparent p-3 sm:p-0 rounded-xl">
                      <span className="text-xs text-slate-500 dark:text-slate-400 block">
                        Valor do Frete
                      </span>
                      <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                        {formatBRL(trip.grossFreightValue)}
                      </span>
                      {kmDistance > 0 && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          {formatBRL(trip.grossFreightValue / kmDistance)} / km
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Grid de detalhes sem custos descontados no frete */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 dark:bg-[#0b111a] border border-slate-100 dark:border-slate-800/80 p-3.5 rounded-xl">
                    <div>
                      <span className="text-slate-400 block">Motorista</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {getDriverName(trip.driverId)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Distância</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                        <Route className="w-3.5 h-3.5 text-emerald-500" />
                        {kmDistance > 0 ? `${kmDistance.toLocaleString('pt-BR')} km` : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Período</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {formatDate(trip.startDate)} → {formatDate(trip.endDate)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Comissão Motorista</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {trip.driverCommission != null
                          ? formatBRL(Number(trip.driverCommission))
                          : '—'}
                      </span>
                    </div>
                  </div>

                  {trip.notes && (
                    <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3.5 py-2.5 rounded-xl">
                      <MessageSquare className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold block text-[11px] uppercase tracking-wider text-amber-800 dark:text-amber-400">
                          Observação do Frete / Motorista
                        </span>
                        <span className="font-medium text-amber-950 dark:text-amber-100">
                          {trip.notes}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                      {trip.paymentTerms && <span>Pagamento: <strong>{trip.paymentTerms}</strong></span>}

                      {onAddFuelLog && (
                        <button
                          type="button"
                          onClick={() => openDieselForTrip(trip)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 font-bold text-xs transition"
                          title="Lançar diesel referente a esta viagem/caminhão"
                        >
                          <Fuel className="w-3.5 h-3.5" />
                          + Lançar Diesel
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(trip)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60 font-bold text-xs transition"
                        title="Corrigir ou editar informações deste frete"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Corrigir / Editar
                      </button>

                      <select
                        aria-label="Alterar status do frete"
                        value={status}
                        onChange={(e) => onUpdate(trip.id, { status: e.target.value as TripStatus })}
                        className="text-xs p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 focus:outline-none font-semibold"
                      >
                        {(Object.keys(statusLabel) as TripStatus[]).map((s) => (
                          <option key={s} value={s}>
                            {statusLabel[s]}
                          </option>
                        ))}
                      </select>

                      {onRemove && (
                        <button
                          type="button"
                          onClick={() => confirm('Excluir este frete?') && onRemove(trip.id)}
                          className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg"
                          title="Excluir frete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ================= ABA 2 DA PÁGINA: LANÇAR E CONFERIR DIESEL ================= */}
      {viewTab === 'diesel' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Formulário Direto de Diesel */}
          <form
            onSubmit={handlePageDieselSubmit}
            className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-4"
          >
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                <Fuel className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Lançar Diesel da Viagem / Caminhão
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Vai direto para o centro de custo de Diesel da Dashboard
                </p>
              </div>
            </div>

            {dieselSuccess && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{dieselSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Caminhão (Placa) *">
                <select
                  required
                  className={inputCls}
                  value={pageDiesel.truckId}
                  onChange={(e) => {
                    const trk = trucks.find((t) => t.id === e.target.value);
                    setPageDiesel((d) => ({
                      ...d,
                      truckId: e.target.value,
                      odometer: trk ? String(trk.currentOdometer) : d.odometer,
                    }));
                  }}
                >
                  {trucks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.plate} — {t.model}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Motorista *">
                <select
                  required
                  className={inputCls}
                  value={pageDiesel.driverId}
                  onChange={(e) => setPageDiesel((d) => ({ ...d, driverId: e.target.value }))}
                >
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Valor Total do Diesel (R$) *">
                <input
                  required
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  className={inputCls}
                  value={pageDiesel.totalAmount}
                  onChange={(e) => setPageDiesel((d) => ({ ...d, totalAmount: e.target.value }))}
                  placeholder="Ex: 650,00"
                />
              </Field>

              <Field
                label="Litros Abastecidos (L)"
                hint="Opcional — se vazio, estima pelos R$/L"
              >
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="0.01"
                  className={inputCls}
                  value={pageDiesel.liters}
                  onChange={(e) => setPageDiesel((d) => ({ ...d, liters: e.target.value }))}
                  placeholder="Ex: 105"
                />
              </Field>

              <Field label="Data do Abastecimento *">
                <input
                  required
                  type="date"
                  className={inputCls}
                  value={pageDiesel.date}
                  onChange={(e) => setPageDiesel((d) => ({ ...d, date: e.target.value }))}
                />
              </Field>

              <Field label="Odômetro / KM no Painel">
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  className={inputCls}
                  value={pageDiesel.odometer}
                  onChange={(e) => setPageDiesel((d) => ({ ...d, odometer: e.target.value }))}
                  placeholder="KM atual"
                />
              </Field>

              <Field label="Posto / Observação" className="sm:col-span-2">
                <input
                  className={inputCls}
                  value={pageDiesel.gasStationName}
                  onChange={(e) => setPageDiesel((d) => ({ ...d, gasStationName: e.target.value }))}
                  placeholder="Ex: Posto Rodovia / Viagem Lajeado"
                />
              </Field>
            </div>

            <button
              type="submit"
              disabled={savingPageDiesel || !onAddFuelLog}
              className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-sm p-3.5 rounded-xl shadow-lg shadow-emerald-500/20 transition flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {savingPageDiesel ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{savingPageDiesel ? 'Salvando Diesel…' : 'Confirmar Lançamento de Diesel'}</span>
            </button>
          </form>

          {/* Histórico de Diesel Registrado */}
          <div className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Abastecimentos Registrados ({filteredFuelLogs.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Histórico consolidado de gastos com óleo diesel
                </p>
              </div>
              <span className="text-xs font-extrabold px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                Total: {formatBRL(totalDieselFiltered)}
              </span>
            </div>

            {filteredFuelLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                Nenhum abastecimento registrado para este filtro.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto pr-1">
                {filteredFuelLogs.slice(0, 25).map((log) => (
                  <div
                    key={log.id}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900 dark:text-white">
                        <span className="bg-slate-900 dark:bg-emerald-500/20 text-white dark:text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded">
                          {getTruckPlate(log.truckId)}
                        </span>
                        <span>{Number(log.liters).toLocaleString('pt-BR')} L</span>
                        {log.odometer > 0 && (
                          <span className="text-slate-500 dark:text-slate-400">
                            • {log.odometer.toLocaleString('pt-BR')} km
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {formatDate(log.date)} • {getDriverName(log.driverId)} •{' '}
                        {log.gasStationName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <strong className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                        {formatBRL(log.totalAmount)}
                      </strong>
                      {onRemoveFuelLog && (
                        <button
                          type="button"
                          onClick={() =>
                            confirm('Excluir este lançamento de diesel?') &&
                            onRemoveFuelLog(log.id)
                          }
                          className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg"
                          title="Excluir diesel"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL DE LANÇAMENTO DE FRETE COM ABA DE DIESEL ================= */}
      {open && (
        <Modal
          title={
            dieselOnlyMode
              ? 'Lançar Diesel da Viagem'
              : editingTripId
                ? 'Corrigir / Editar Frete'
                : 'Novo Frete'
          }
          subtitle={
            dieselOnlyMode
              ? 'Informe o gasto com diesel referente a esta viagem.'
              : 'Lance os dados do frete (sem descontar custos estimados) e use a aba Diesel se quiser registrar o abastecimento junto.'
          }
          onClose={() => {
            setOpen(false);
            setEditingTripId(null);
            setDieselOnlyMode(false);
          }}
        >
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Barra de Abas dentro do Lançamento do Frete */}
            {!dieselOnlyMode && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0b111a] border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalTab('frete')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-extrabold transition ${
                    modalTab === 'frete'
                      ? 'bg-white dark:bg-[#111926] text-emerald-600 dark:text-emerald-400 shadow-sm border border-slate-200/80 dark:border-emerald-500/30'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  <span>1. Dados do Frete</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setModalDiesel((d) => ({
                      ...d,
                      truckId: d.truckId || form.truckId,
                      driverId: d.driverId || form.driverId,
                      date: d.date || form.startDate,
                      odometer: d.odometer || form.initialKm,
                    }));
                    setModalTab('diesel');
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-extrabold transition ${
                    modalTab === 'diesel'
                      ? 'bg-white dark:bg-[#111926] text-emerald-600 dark:text-emerald-400 shadow-sm border border-slate-200/80 dark:border-emerald-500/30'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Fuel className="w-4 h-4" />
                  <span>2. Diesel</span>
                  {hasModalDiesel && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500 text-slate-950 font-extrabold">
                      {modalDieselAmountNum > 0 ? formatBRL(modalDieselAmountNum) : `${modalDieselLitersNum}L`}
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* CONTEÚDO ABA 1 DO MODAL: DADOS DO FRETE (SEM CUSTOS DO FRETE) */}
            {modalTab === 'frete' && !dieselOnlyMode && (
              <>
                <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <legend className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase mb-2">
                    Quem e com o quê
                  </legend>

                  <Field label="Cliente">
                    <Combobox
                      options={customerOptions}
                      value={form.customerId}
                      onChange={(v) => {
                        const c = customers.find((x) => x.id === v);
                        setForm((f) => ({
                          ...f,
                          customerId: v,
                          paymentTerms: c ? `${c.paymentTermsDays} dias` : f.paymentTerms,
                        }));
                      }}
                      placeholder="Selecione o cliente"
                      searchPlaceholder="Buscar por nome..."
                      createLabel="+ Novo Cliente"
                      onCreate={(search) => {
                        setQuickCustomerName(search);
                        setQuickCustomerOpen(true);
                      }}
                    />
                  </Field>

                  <Field label="Veículo (Caminhão)">
                    <Combobox
                      options={truckOptions}
                      value={form.truckId}
                      onChange={(v) => {
                        const trk = trucks.find((t) => t.id === v);
                        setForm((f) => ({
                          ...f,
                          truckId: v,
                          initialKm: trk ? String(trk.currentOdometer) : f.initialKm,
                        }));
                        setModalDiesel((d) => ({
                          ...d,
                          truckId: v,
                          odometer: trk ? String(trk.currentOdometer) : d.odometer,
                        }));
                      }}
                      placeholder="Selecione o caminhão"
                      searchPlaceholder="Buscar por placa..."
                      createLabel="+ Novo Veículo"
                      onCreate={(search) => {
                        setQuickTruckPlate(search);
                        setQuickTruckOpen(true);
                      }}
                    />
                  </Field>

                  <Field label="Motorista">
                    <Combobox
                      options={driverOptions}
                      value={form.driverId}
                      onChange={(v) => {
                        setForm((f) => ({ ...f, driverId: v }));
                        setModalDiesel((d) => ({ ...d, driverId: v }));
                      }}
                      placeholder="Selecione o motorista"
                      searchPlaceholder="Buscar por nome..."
                      createLabel="+ Novo Motorista"
                      onCreate={(search) => {
                        setQuickDriverName(search);
                        setQuickDriverOpen(true);
                      }}
                    />
                  </Field>
                </fieldset>

                <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <legend className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase mb-2">
                    Rota &amp; Destino
                  </legend>

                  <Field label="Origem *">
                    <input
                      required
                      className={inputCls}
                      value={form.origin}
                      onChange={set('origin')}
                      placeholder="Cidade de origem"
                    />
                  </Field>

                  <Field label="Cidade de Destino *">
                    <input
                      required
                      className={inputCls}
                      value={form.destinationCity}
                      onChange={set('destinationCity')}
                      placeholder="Cidade de destino"
                    />
                  </Field>

                  <Field label="UF de Destino *">
                    <select
                      required
                      aria-label="UF de Destino"
                      className={inputCls}
                      value={form.destinationState}
                      onChange={set('destinationState')}
                    >
                      {BR_STATES.map((uf) => (
                        <option key={uf} value={uf}>
                          {uf}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Distância (km) *">
                    <input
                      required
                      type="number"
                      min="0"
                      className={inputCls}
                      value={form.distanceKm}
                      onChange={set('distanceKm')}
                      placeholder="KM da viagem"
                    />
                  </Field>

                  <Field label="Data de Saída *">
                    <input
                      required
                      type="date"
                      className={inputCls}
                      value={form.startDate}
                      onChange={(e) => {
                        set('startDate')(e);
                        setModalDiesel((d) => ({ ...d, date: e.target.value }));
                      }}
                    />
                  </Field>

                  <Field label="Previsão / Data Entrega">
                    <input
                      type="date"
                      className={inputCls}
                      value={form.endDate}
                      onChange={set('endDate')}
                    />
                  </Field>

                  <Field label="KM Inicial (Odômetro)">
                    <input
                      type="number"
                      min="0"
                      className={inputCls}
                      value={form.initialKm}
                      onChange={set('initialKm')}
                      placeholder="KM na saída"
                    />
                  </Field>

                  <Field label="KM Final (Odômetro)">
                    <input
                      type="number"
                      min="0"
                      className={inputCls}
                      value={form.finalKm}
                      onChange={set('finalKm')}
                      placeholder="KM na chegada"
                    />
                  </Field>

                  <Field label="Status do Frete">
                    <select
                      aria-label="Status do Frete"
                      className={inputCls}
                      value={form.status}
                      onChange={set('status')}
                    >
                      {(Object.keys(statusLabel) as TripStatus[]).map((s) => (
                        <option key={s} value={s}>
                          {statusLabel[s]}
                        </option>
                      ))}
                    </select>
                  </Field>
                </fieldset>

                <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <legend className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase mb-2">
                    Carga
                  </legend>
                  <Field label="O que será carregado *" className="sm:col-span-2">
                    <input
                      required
                      className={inputCls}
                      value={form.cargoDescription}
                      onChange={set('cargoDescription')}
                      placeholder="Produto / mercadoria transportada"
                    />
                  </Field>
                  <Field label="Peso da Carga (kg)">
                    <input
                      type="number"
                      min="0"
                      className={inputCls}
                      value={form.cargoWeightKg}
                      onChange={set('cargoWeightKg')}
                      placeholder="Peso em kg"
                    />
                  </Field>
                </fieldset>

                {/* Valores Financeiros (R$) — com campo direto de Diesel e sem descontar custos no frete */}
                <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <legend className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase mb-2">
                    Valores Financeiros (R$)
                  </legend>
                  <Field label="Valor do Frete (R$) *">
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      className={inputCls}
                      value={form.grossFreightValue}
                      onChange={set('grossFreightValue')}
                      placeholder="0,00"
                    />
                  </Field>
                  <Field
                    label="Diesel (R$)"
                    hint="Lança no controle de Diesel (não desconta do frete)"
                  >
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      className={inputCls}
                      value={modalDiesel.totalAmount}
                      onChange={(e) =>
                        setModalDiesel((d) => ({
                          ...d,
                          truckId: d.truckId || form.truckId,
                          driverId: d.driverId || form.driverId,
                          date: d.date || form.startDate,
                          odometer: d.odometer || form.finalKm || form.initialKm,
                          totalAmount: e.target.value,
                        }))
                      }
                      placeholder="0,00"
                    />
                  </Field>
                  <Field
                    label="Litros de Diesel (L)"
                    hint="Opcional — se vazio, estima pelos R$/L"
                  >
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      className={inputCls}
                      value={modalDiesel.liters}
                      onChange={(e) =>
                        setModalDiesel((d) => ({
                          ...d,
                          truckId: d.truckId || form.truckId,
                          driverId: d.driverId || form.driverId,
                          date: d.date || form.startDate,
                          odometer: d.odometer || form.finalKm || form.initialKm,
                          liters: e.target.value,
                        }))
                      }
                      placeholder="Ex: 105"
                    />
                  </Field>
                  <Field label="Condição de Pagamento">
                    <input
                      className={inputCls}
                      value={form.paymentTerms}
                      onChange={set('paymentTerms')}
                      placeholder="Ex: À vista, 15 dias, 30 dias"
                    />
                  </Field>
                  <Field
                    label="Comissão do Motorista (R$)"
                    hint={`Sugestão (${selectedDriverPct}%): ${formatBRL(suggestedCommission)}`}
                  >
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className={inputCls}
                      value={form.driverCommission}
                      onChange={set('driverCommission')}
                      placeholder={
                        suggestedCommission > 0 ? suggestedCommission.toFixed(2) : '0,00'
                      }
                    />
                  </Field>
                  <Field label="Observações (Admin / Motorista)">
                    <input
                      className={inputCls}
                      value={form.notes}
                      onChange={set('notes')}
                      placeholder="Observações da viagem ou carga"
                    />
                  </Field>
                </fieldset>

                {/* Barra Resumo Limpa */}
                <div className="bg-slate-900 dark:bg-[#0b111a] border border-slate-800 text-white rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Valor do Frete</span>
                    <strong className="text-sm font-extrabold text-emerald-400">
                      {formatBRL(Number(form.grossFreightValue) || 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Frete / km</span>
                    <strong className="text-sm font-bold text-white">
                      {formatBRL(freightPerKm)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Comissão Motorista</span>
                    <strong className="text-sm font-bold text-emerald-300">
                      {formatBRL(
                        form.driverCommission.trim() !== ''
                          ? Number(form.driverCommission) || 0
                          : suggestedCommission
                      )}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Diesel Informado</span>
                    <strong className="text-sm font-bold text-amber-300">
                      {hasModalDiesel ? formatBRL(modalDieselAmountNum) : formatBRL(0)}
                    </strong>
                  </div>
                </div>
              </>
            )}

            {/* CONTEÚDO ABA 2 DO MODAL: COLOCAR O DIESEL */}
            {(modalTab === 'diesel' || dieselOnlyMode) && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-slate-700 dark:text-slate-300">
                  Informe abaixo o abastecimento de <strong>óleo diesel</strong>. Ele será salvo
                  separadamente como gasto de Diesel na Dashboard, sem descontar ou distorcer o
                  valor bruto do frete.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Field label="Caminhão (Placa)">
                    <select
                      className={inputCls}
                      value={modalDiesel.truckId || form.truckId}
                      onChange={(e) => {
                        const trk = trucks.find((t) => t.id === e.target.value);
                        setModalDiesel((d) => ({
                          ...d,
                          truckId: e.target.value,
                          odometer: trk ? String(trk.currentOdometer) : d.odometer,
                        }));
                      }}
                    >
                      {trucks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.plate} — {t.model}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Motorista">
                    <select
                      className={inputCls}
                      value={modalDiesel.driverId || form.driverId}
                      onChange={(e) =>
                        setModalDiesel((d) => ({ ...d, driverId: e.target.value }))
                      }
                    >
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Valor Gasto com Diesel (R$)">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      required={dieselOnlyMode}
                      className={inputCls}
                      value={modalDiesel.totalAmount}
                      onChange={(e) =>
                        setModalDiesel((d) => ({ ...d, totalAmount: e.target.value }))
                      }
                      placeholder="Ex: 650,00"
                    />
                  </Field>

                  <Field
                    label="Litros Abastecidos (L)"
                    hint="Opcional — se vazio, calcula pelos R$/L médios"
                  >
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      className={inputCls}
                      value={modalDiesel.liters}
                      onChange={(e) =>
                        setModalDiesel((d) => ({ ...d, liters: e.target.value }))
                      }
                      placeholder="Ex: 105"
                    />
                  </Field>

                  <Field label="Data do Abastecimento">
                    <input
                      type="date"
                      className={inputCls}
                      value={modalDiesel.date || form.startDate}
                      onChange={(e) =>
                        setModalDiesel((d) => ({ ...d, date: e.target.value }))
                      }
                    />
                  </Field>

                  <Field label="Odômetro no Painel (km)">
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      className={inputCls}
                      value={modalDiesel.odometer}
                      onChange={(e) =>
                        setModalDiesel((d) => ({ ...d, odometer: e.target.value }))
                      }
                      placeholder="KM atual"
                    />
                  </Field>

                  <Field label="Posto / Identificação" className="sm:col-span-2">
                    <input
                      className={inputCls}
                      value={modalDiesel.gasStationName}
                      onChange={(e) =>
                        setModalDiesel((d) => ({ ...d, gasStationName: e.target.value }))
                      }
                      placeholder="Ex: Posto Rodovia"
                    />
                  </Field>
                </div>

                {!dieselOnlyMode && (
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => setModalTab('frete')}
                      className="text-xs font-bold text-emerald-600 dark:text-emerald-400 underline"
                    >
                      ← Voltar para Dados do Frete
                    </button>
                    {hasModalDiesel && (
                      <button
                        type="button"
                        onClick={() =>
                          setModalDiesel((d) => ({ ...d, totalAmount: '', liters: '' }))
                        }
                        className="text-xs font-bold text-rose-500 hover:underline"
                      >
                        Limpar diesel preenchido
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
              <button
                type="button"
                className={secondaryBtn}
                onClick={() => {
                  setOpen(false);
                  setEditingTripId(null);
                  setDieselOnlyMode(false);
                }}
              >
                Cancelar
              </button>
              <button type="submit" disabled={savingModal} className={primaryBtn}>
                {savingModal && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {dieselOnlyMode
                    ? 'Salvar Diesel'
                    : editingTripId
                      ? hasModalDiesel
                        ? 'Salvar Correções + Diesel'
                        : 'Salvar Correções'
                      : hasModalDiesel
                        ? 'Salvar Frete + Diesel'
                        : 'Salvar Frete'}
                </span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal de Criação Rápida de Cliente */}
      {quickCustomerOpen && (
        <Modal
          title="Cadastro Rápido de Cliente"
          subtitle="Preencha apenas o essencial para emitir o frete imediatamente."
          onClose={() => setQuickCustomerOpen(false)}
        >
          <form onSubmit={handleSaveQuickCustomer} className="space-y-4">
            <Field label="Nome / Razão Social *">
              <input
                required
                autoFocus
                className={inputCls}
                value={quickCustomerName}
                onChange={(e) => setQuickCustomerName(e.target.value)}
                placeholder="Ex: Transportadora Santos & Cia"
              />
            </Field>
            <Field label="Telefone / WhatsApp *">
              <input
                required
                type="tel"
                className={inputCls}
                value={quickCustomerPhone}
                onChange={(e) => setQuickCustomerPhone(e.target.value)}
                placeholder="Ex: (11) 98765-4321"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={secondaryBtn}
                onClick={() => setQuickCustomerOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className={primaryBtn}>
                Salvar e Selecionar
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal de Criação Rápida de Veículo */}
      {quickTruckOpen && (
        <Modal
          title="Cadastro Rápido de Veículo"
          subtitle="Apenas a placa é necessária para dar continuidade ao frete."
          onClose={() => setQuickTruckOpen(false)}
        >
          <form onSubmit={handleSaveQuickTruck} className="space-y-4">
            <Field label="Placa do Veículo (Mercosul ou Antiga) *">
              <input
                required
                autoFocus
                className={inputCls}
                value={quickTruckPlate}
                onChange={(e) => setQuickTruckPlate(e.target.value)}
                placeholder="Ex: ABC1D23 ou ABC-1234"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={secondaryBtn}
                onClick={() => setQuickTruckOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className={primaryBtn}>
                Salvar e Selecionar
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal de Criação Rápida de Motorista */}
      {quickDriverOpen && (
        <Modal
          title="Cadastro Rápido de Motorista"
          subtitle="Apenas o nome e telefone para contato em viagem."
          onClose={() => setQuickDriverOpen(false)}
        >
          <form onSubmit={handleSaveQuickDriver} className="space-y-4">
            <Field label="Nome Completo do Motorista *">
              <input
                required
                autoFocus
                className={inputCls}
                value={quickDriverName}
                onChange={(e) => setQuickDriverName(e.target.value)}
                placeholder="Ex: João da Silva"
              />
            </Field>
            <Field label="Telefone / Celular *">
              <input
                required
                type="tel"
                className={inputCls}
                value={quickDriverPhone}
                onChange={(e) => setQuickDriverPhone(e.target.value)}
                placeholder="Ex: (19) 99876-5432"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={secondaryBtn}
                onClick={() => setQuickDriverOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className={primaryBtn}>
                Salvar e Selecionar
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
