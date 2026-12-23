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
  SlidersHorizontal,
  ArrowDownToLine,
  DollarSign,
  X,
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
import { DESTINATION_STATES, splitDestination } from '@/lib/geo';
import { useDieselParams, calcLitersByAvgPrice } from '@/lib/dieselParams';
import { useCargoTypes } from '@/lib/cargoTypes';
import { useCityCatalog } from '@/lib/cityCatalog';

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
  loadingUnloadingCosts: '', // Campo de Descarga (R$)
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
  onAdd,
  onUpdate,
  onRemove,
  onAddFuelLog,
  onRemoveFuelLog,
  onAddCustomer,
  onAddDriver,
  onAddTruck,
}) => {
  const { params: dieselParams, updateParams: updateDieselParams } = useDieselParams();
  const existingCargos = useMemo(() => trips.map((t) => t.cargoDescription), [trips]);
  const { cargoOptions, addCargoItem } = useCargoTypes(existingCargos);
  const existingOrigins = useMemo(() => trips.map((t) => t.origin), [trips]);
  const existingDestCities = useMemo(
    () => trips.map((t) => t.destinationCity || splitDestination(t.destination)?.city || t.destination),
    [trips]
  );
  const { cityOptions, defaultOrigin, defaultDestination, addCity, rememberRoute } = useCityCatalog(
    existingOrigins,
    existingDestCities
  );
  const [quickCityTarget, setQuickCityTarget] = useState<'origin' | 'destinationCity' | null>(null);
  const [quickCityText, setQuickCityText] = useState('');

  const [viewTab, setViewTab] = useState<'fretes' | 'diesel'>('fretes');
  const [selectedTruck, setSelectedTruck] = useState<string>('ALL');
  const [open, setOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'frete' | 'diesel'>('frete');
  const [dieselOnlyMode, setDieselOnlyMode] = useState(false);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [modalDiesel, setModalDiesel] = useState(emptyDieselForm);
  const [savingModal, setSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Inclusão rápida de nova carga caso o usuário clique em "+ Incluir na hora" sem ter digitado na busca
  const [quickCargoOpen, setQuickCargoOpen] = useState(false);
  const [quickCargoText, setQuickCargoText] = useState('');

  // Estado da Aba Principal de Diesel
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

  const avgDieselPrice = dieselParams.avgPricePerLiter > 0 ? dieselParams.avgPricePerLiter : 6.1;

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

  const kpiSummary = useMemo(() => {
    const valid = filteredTrips.filter((t) => t.status !== 'CANCELADO');
    const grossTotal = valid.reduce((acc, t) => acc + (Number(t.grossFreightValue) || 0), 0);
    const unloadingTotal = valid.reduce(
      (acc, t) => acc + (Number(t.loadingUnloadingCosts) || 0),
      0
    );
    const dieselTotal = filteredFuelLogs.reduce(
      (acc, f) => acc + (Number(f.totalAmount) || 0),
      0
    );
    return {
      count: valid.length,
      grossTotal,
      unloadingTotal,
      dieselTotal,
    };
  }, [filteredTrips, filteredFuelLogs]);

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

  /** Atualiza o valor do diesel no modal e já divide automaticamente pela média do diesel (R$/L) para preencher os litros */
  const handleModalDieselAmountChange = (rawVal: string) => {
    const num = Number(rawVal);
    const autoLiters =
      rawVal.trim() !== '' && num > 0 ? String(calcLitersByAvgPrice(num, avgDieselPrice)) : '';
    setModalDiesel((d) => ({
      ...d,
      truckId: d.truckId || form.truckId,
      driverId: d.driverId || form.driverId,
      date: d.date || form.startDate,
      odometer: d.odometer || form.finalKm || form.initialKm,
      totalAmount: rawVal,
      liters: autoLiters,
    }));
  };

  /** Atualiza o valor do diesel na aba da página e divide automaticamente pela média do diesel (R$/L) */
  const handlePageDieselAmountChange = (rawVal: string) => {
    const num = Number(rawVal);
    const autoLiters =
      rawVal.trim() !== '' && num > 0 ? String(calcLitersByAvgPrice(num, avgDieselPrice)) : '';
    setPageDiesel((d) => ({
      ...d,
      totalAmount: rawVal,
      liters: autoLiters,
    }));
  };

  /** Quando o admin altera o parâmetro da Média do Diesel (R$/L), recalcula litros em aberto */
  const handleAvgDieselPriceChange = (rawPrice: string) => {
    const p = Number(rawPrice);
    if (p <= 0) return;
    updateDieselParams({ avgPricePerLiter: p });

    const modalAmt = Number(modalDiesel.totalAmount);
    if (modalAmt > 0) {
      setModalDiesel((d) => ({ ...d, liters: String(calcLitersByAvgPrice(modalAmt, p)) }));
    }
    const pageAmt = Number(pageDiesel.totalAmount);
    if (pageAmt > 0) {
      setPageDiesel((d) => ({ ...d, liters: String(calcLitersByAvgPrice(pageAmt, p)) }));
    }
  };

  const openModal = (initialTab: 'frete' | 'diesel' = 'frete') => {
    setEditingTripId(null);
    setDieselOnlyMode(false);
    setQuickCargoOpen(false);
    setQuickCityTarget(null);
    setModalError(null);
    setModalTab(initialTab);
    const defaultTruck =
      (selectedTruck !== 'ALL' ? trucks.find((t) => t.id === selectedTruck) : null) ?? trucks[0];
    const pairedDriver =
      (defaultTruck ? drivers.find((d) => d.truckId === defaultTruck.id) : null) ?? drivers[0];
    const todayIso = new Date().toISOString().slice(0, 10);
    setForm({
      ...emptyForm,
      truckId: defaultTruck?.id ?? '',
      driverId: pairedDriver?.id ?? '',
      customerId: customers[0]?.id ?? '',
      origin: defaultOrigin,
      destinationCity: defaultDestination,
      destinationState: 'RS',
      cargoDescription: cargoOptions[0]?.value ?? 'Cerveja',
      startDate: todayIso,
      initialKm: defaultTruck ? String(defaultTruck.currentOdometer) : '',
      paymentTerms: customers[0] ? `${customers[0].paymentTermsDays} dias` : '',
      status: 'PLANEJADO',
    });
    setModalDiesel({
      ...emptyDieselForm,
      truckId: defaultTruck?.id ?? '',
      driverId: pairedDriver?.id ?? '',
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
    setModalError(null);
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
    setQuickCargoOpen(false);
    setModalError(null);
    setModalTab('frete');
    const parsedDest = splitDestination(trip.destination);
    const rawState = (trip.destinationState || parsedDest?.state || 'RS').toUpperCase();
    const validState = (DESTINATION_STATES as readonly string[]).includes(rawState)
      ? rawState
      : 'RS';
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
      destinationState: validState,
      destination: trip.destination,
      distanceKm: trip.distanceKm ? String(trip.distanceKm) : '',
      cargoDescription: trip.cargoDescription || '',
      cargoWeightKg: trip.cargoWeightKg ? String(trip.cargoWeightKg) : '',
      grossFreightValue: String(trip.grossFreightValue || 0),
      loadingUnloadingCosts:
        trip.loadingUnloadingCosts && Number(trip.loadingUnloadingCosts) > 0
          ? String(trip.loadingUnloadingCosts)
          : '',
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
      state: 'RS',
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
      brand: 'Volvo',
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

    const resolvedTotal = amount > 0 ? amount : Number((rawLiters * avgDieselPrice).toFixed(2));
    const resolvedLiters =
      rawLiters > 0 ? rawLiters : calcLitersByAvgPrice(resolvedTotal, avgDieselPrice);
    const pricePerLiter =
      resolvedLiters > 0 ? Number((resolvedTotal / resolvedLiters).toFixed(3)) : avgDieselPrice;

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
      setModalError('Selecione o caminhão (placa) da viagem.');
      setModalTab('frete');
      return;
    }

    const city = form.destinationCity.trim();
    const state = form.destinationState.trim().toUpperCase();
    const grossVal = Number(form.grossFreightValue) || 0;
    const unloadingVal = Math.max(0, Number(form.loadingUnloadingCosts) || 0);
    if (!form.origin.trim() || !city || !state || !form.cargoDescription.trim()) {
      setModalError('Preencha origem, cidade/UF de destino e a carga transportada.');
      setModalTab('frete');
      return;
    }
    if (!editingTripId && grossVal <= 0) {
      setModalError('Informe o valor do frete (R$).');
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
    setModalError(null);
    try {
      addCargoItem(form.cargoDescription.trim());
      rememberRoute(form.origin.trim(), city);

      if (editingTripId) {
        const existingTrip = trips.find((t) => t.id === editingTripId);
        const preservedTolls = Number(existingTrip?.tollCosts) || 0;
        const preservedOther = Number(existingTrip?.otherExpenses) || 0;
        const netVal = Number((grossVal - preservedTolls - unloadingVal - preservedOther).toFixed(2));

        const updated = await onUpdate(editingTripId, {
          truckId: form.truckId,
          driverId: form.driverId,
          customerId: customer?.id ?? existingTrip?.customerId ?? null,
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
          tollCosts: preservedTolls,
          loadingUnloadingCosts: unloadingVal,
          otherExpenses: preservedOther,
          netFreightValue: netVal,
          paymentTerms: form.paymentTerms.trim(),
          driverCommission: commissionVal,
          notes: form.notes.trim(),
          status: form.status || 'EM_VIAGEM',
        });
        if (!updated) {
          setModalError('Não foi possível salvar as correções do frete. Confira os dados e tente novamente.');
          return;
        }
      } else {
        const netVal = Number((grossVal - unloadingVal).toFixed(2));
        const trip: FreightTrip = {
          id: newId(),
          truckId: form.truckId,
          driverId: form.driverId,
          customerId: customer?.id ?? null,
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
          loadingUnloadingCosts: unloadingVal,
          otherExpenses: 0,
          netFreightValue: netVal,
          paymentTerms: form.paymentTerms.trim(),
          driverCommission: commissionVal,
          notes: form.notes.trim(),
          status: form.status || 'PLANEJADO',
        };
        const created = await onAdd(trip);
        if (!created) {
          setModalError('Não foi possível salvar o frete. Confira os dados e tente novamente.');
          return;
        }
      }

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
        setDieselSuccess(
          `Diesel de ${formatBRL(fuelLog.totalAmount)} (${fuelLog.liters.toLocaleString('pt-BR')} L) registrado com sucesso!`
        );
        setTimeout(() => setDieselSuccess(null), 4500);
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
  const unloadingNum = Number(form.loadingUnloadingCosts) || 0;

  return (
    <div className="space-y-6">
      {/* ==================== FAIXA DE RESUMO DESKTOP + PARÂMETRO MÉDIA DO DIESEL ==================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111926] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block">
              Fretes Ativos / Concluídos
            </span>
            <strong className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 block">
              {kpiSummary.count} viagem(ns)
            </strong>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-500">
            <Navigation className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-[#111926] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block">
              Faturamento Bruto (Fretes)
            </span>
            <strong className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 block">
              {formatBRL(kpiSummary.grossTotal)}
            </strong>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-500">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-[#111926] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block">
              Total em Descargas
            </span>
            <strong className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1 block">
              {formatBRL(kpiSummary.unloadingTotal)}
            </strong>
          </div>
          <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-500">
            <ArrowDownToLine className="w-5 h-5" />
          </div>
        </div>

        {/* Card Editável: Parâmetro Média do Diesel (R$/L) */}
        <div className="bg-gradient-to-br from-[#0f1722] to-[#111926] p-4 sm:p-5 rounded-2xl border border-emerald-500/35 shadow-sm text-white flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Parâmetro: Média do Diesel (R$/L)
            </span>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              Divide automaticamente o valor (R$) p/ achar os litros
            </p>
            <div className="flex items-center gap-2 mt-2">
              <span className="text-xs font-bold text-slate-300">R$</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.1"
                aria-label="Parâmetro Média do Diesel por Litro"
                value={dieselParams.avgPricePerLiter}
                onChange={(e) => handleAvgDieselPriceChange(e.target.value)}
                className="w-24 px-2.5 py-1 rounded-lg bg-[#0b111a] border border-emerald-500/40 text-sm font-extrabold text-emerald-300 focus:border-emerald-400 focus:outline-none"
              />
              <span className="text-xs text-slate-400">/ litro</span>
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-400 shrink-0">
            <Fuel className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* ==================== BARRA DE CONTROLE: ABAS + FILTRO + BOTÃO NOVO FRETE ==================== */}
      <div className="bg-white dark:bg-[#111926] p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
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

        <div className="flex flex-col sm:flex-row w-full lg:w-auto items-stretch sm:items-center gap-3">
          <select
            aria-label="Filtrar por caminhão"
            value={selectedTruck}
            onChange={(e) => setSelectedTruck(e.target.value)}
            className="text-xs font-semibold px-3 py-2.5 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          >
            <option value="ALL">Todos os caminhões ({trucks.length})</option>
            {trucks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.plate} — {t.model}
              </option>
            ))}
          </select>

          <button type="button" onClick={() => openModal('frete')} className={primaryBtn}>
            <Plus className="w-4 h-4" />
            <span>Novo Frete</span>
          </button>
        </div>
      </div>

      {/* ================= ABA 1 DA PÁGINA: LISTA DE FRETES OTIMIZADA P/ DESKTOP ================= */}
      {viewTab === 'fretes' && (
        <>
          {filteredTrips.length === 0 && (
            <EmptyState text="Nenhum frete encontrado para este filtro." />
          )}

          <div className="space-y-3.5">
            {filteredTrips.map((trip) => {
              const kmDistance =
                trip.distanceKm ??
                (trip.finalKm && trip.initialKm ? trip.finalKm - trip.initialKm : 0);
              const status = trip.status ?? 'CONCLUIDO';
              const unloadCost = Number(trip.loadingUnloadingCosts) || 0;

              return (
                <div
                  key={trip.id}
                  className="bg-white dark:bg-[#111926] p-5 rounded-2xl shadow-sm border border-slate-200/90 dark:border-slate-800 hover:border-emerald-500/50 transition-all space-y-4"
                >
                  {/* Layout Horizontal Executivo no Desktop */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
                    {/* Coluna 1 (5 cols): Placa, Cliente, Rota e Produto */}
                    <div className="xl:col-span-5 space-y-1.5">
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

                      <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <span>{trip.origin}</span>
                        <ArrowRight className="w-4 h-4 text-emerald-500" />
                        <span>{trip.destination}</span>
                      </div>

                      {trip.cargoDescription && (
                        <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-emerald-500" />
                          <strong className="text-slate-800 dark:text-slate-200">
                            {trip.cargoDescription}
                          </strong>
                          {trip.cargoWeightKg
                            ? ` • ${trip.cargoWeightKg.toLocaleString('pt-BR')} kg`
                            : ''}
                        </div>
                      )}
                    </div>

                    {/* Coluna 2 (5 cols): Métricas Operacionais + Descarga + Comissão */}
                    <div className="xl:col-span-5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 dark:bg-[#0b111a] border border-slate-100 dark:border-slate-800/80 p-3.5 rounded-xl">
                      <div>
                        <span className="text-slate-400 block">Motorista</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                          {getDriverName(trip.driverId)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Distância / Data</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                          {kmDistance > 0 ? `${kmDistance.toLocaleString('pt-BR')} km` : '—'}
                        </span>
                        <span className="text-[11px] text-slate-500 block">
                          {formatDate(trip.startDate)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Descarga</span>
                        <span
                          className={`font-bold block ${
                            unloadCost > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-500'
                          }`}
                        >
                          {unloadCost > 0 ? formatBRL(unloadCost) : 'R$ 0,00'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Comissão</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 block">
                          {trip.driverCommission != null
                            ? formatBRL(Number(trip.driverCommission))
                            : '—'}
                        </span>
                      </div>
                    </div>

                    {/* Coluna 3 (2 cols): Valor do Frete em Destaque */}
                    <div className="xl:col-span-2 text-left xl:text-right bg-emerald-50/50 dark:bg-emerald-950/20 xl:bg-transparent p-3 xl:p-0 rounded-xl border border-emerald-200/50 dark:border-emerald-500/20 xl:border-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Valor do Frete
                      </span>
                      <span className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 block">
                        {formatBRL(trip.grossFreightValue)}
                      </span>
                      {kmDistance > 0 && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          {formatBRL(trip.grossFreightValue / kmDistance)} / km
                        </span>
                      )}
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

                  {/* Rodapé de Ações Rápidas */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                    <div className="text-slate-500 dark:text-slate-400">
                      {trip.paymentTerms ? (
                        <span>
                          Condição de pagamento: <strong className="text-slate-800 dark:text-slate-200">{trip.paymentTerms}</strong>
                        </span>
                      ) : (
                        <span>Sem condição de pagamento informada</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onAddFuelLog && (
                        <button
                          type="button"
                          onClick={() => openDieselForTrip(trip)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 font-bold text-xs transition"
                          title="Lançar diesel referente a esta viagem/caminhão"
                        >
                          <Fuel className="w-3.5 h-3.5" />
                          + Diesel
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(trip)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60 font-bold text-xs transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Corrigir / Editar
                      </button>

                      <select
                        aria-label="Alterar status do frete"
                        value={status}
                        onChange={(e) => onUpdate(trip.id, { status: e.target.value as TripStatus })}
                        className="text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 focus:outline-none font-semibold"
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
          <form
            onSubmit={handlePageDieselSubmit}
            className="bg-white dark:bg-[#111926] p-5 sm:p-6 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  <Fuel className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Lançar Diesel da Viagem / Caminhão
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ao preencher o valor (R$), os litros são divididos automaticamente por R${' '}
                    {avgDieselPrice.toFixed(2).replace('.', ',')}/L
                  </p>
                </div>
              </div>
            </div>

            {dieselSuccess && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{dieselSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                  onChange={(e) => handlePageDieselAmountChange(e.target.value)}
                  placeholder="Ex: 650,00"
                />
              </Field>

              <Field
                label="Litros (calculado pela média)"
                hint={`Dividido por R$ ${avgDieselPrice.toFixed(2).replace('.', ',')}/L (editável)`}
              >
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="0.01"
                  className={inputCls}
                  value={pageDiesel.liters}
                  onChange={(e) => setPageDiesel((d) => ({ ...d, liters: e.target.value }))}
                  placeholder="Calculado automaticamente"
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
                Total: {formatBRL(kpiSummary.dieselTotal)}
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

      {/* ================= MODAL DE LANÇAMENTO DE FRETE (DESIGN DESKTOP AMPLO) ================= */}
      {open && (
        <Modal
          size={dieselOnlyMode ? 'md' : 'xl'}
          title={
            dieselOnlyMode
              ? 'Lançar Diesel da Viagem'
              : editingTripId
                ? 'Corrigir / Editar Frete'
                : 'Novo Frete'
          }
          subtitle={
            dieselOnlyMode
              ? `Informe o valor gasto com diesel — litros calculados automaticamente por R$ ${avgDieselPrice.toFixed(2).replace('.', ',')}/L.`
              : 'Selecione a carga, destino (PR, SC ou RS), descarga e informe o diesel na mesma tela.'
          }
          onClose={() => {
            setOpen(false);
            setEditingTripId(null);
            setDieselOnlyMode(false);
          }}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Abas dentro do Lançamento do Frete */}
            {!dieselOnlyMode && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0b111a] border border-slate-200 dark:border-slate-800 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setModalTab('frete')}
                    className={`flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-xs font-extrabold transition ${
                      modalTab === 'frete'
                        ? 'bg-white dark:bg-[#111926] text-emerald-600 dark:text-emerald-400 shadow-sm border border-slate-200/80 dark:border-emerald-500/30'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                    <span>1. Lançamento do Frete</span>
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
                    className={`flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-xs font-extrabold transition ${
                      modalTab === 'diesel'
                        ? 'bg-white dark:bg-[#111926] text-emerald-600 dark:text-emerald-400 shadow-sm border border-slate-200/80 dark:border-emerald-500/30'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Fuel className="w-4 h-4" />
                    <span>2. Detalhes do Diesel</span>
                    {hasModalDiesel && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500 text-slate-950 font-extrabold">
                        {modalDieselLitersNum > 0 ? `${modalDieselLitersNum}L` : formatBRL(modalDieselAmountNum)}
                      </span>
                    )}
                  </button>
                </div>

                {/* Parâmetro Rápido da Média do Diesel dentro do Modal */}
                <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0b111a] border border-slate-200 dark:border-slate-800 px-3 py-1.5 rounded-xl text-xs">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">
                    Média Diesel (R$/L):
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.1"
                    value={dieselParams.avgPricePerLiter}
                    onChange={(e) => handleAvgDieselPriceChange(e.target.value)}
                    className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-[#111926] border border-slate-300 dark:border-slate-700 text-xs font-extrabold text-emerald-600 dark:text-emerald-400 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* CONTEÚDO ABA 1 DO MODAL: DADOS DO FRETE (AGRUPADOS EM BLOCOS DESKTOP) */}
            {modalTab === 'frete' && !dieselOnlyMode && (
              <div className="space-y-4">
                {/* Bloco 1: Cliente, Caminhão e Motorista */}
                <fieldset className="bg-slate-50/70 dark:bg-[#0b111a]/60 p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800/80">
                  <legend className="px-2 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    1. Cliente, Caminhão e Motorista
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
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
                          const fixedDrv = drivers.find((d) => d.truckId === v);
                          setForm((f) => ({
                            ...f,
                            truckId: v,
                            driverId: fixedDrv ? fixedDrv.id : f.driverId,
                            initialKm: trk ? String(trk.currentOdometer) : f.initialKm,
                          }));
                          setModalDiesel((d) => ({
                            ...d,
                            truckId: v,
                            driverId: fixedDrv ? fixedDrv.id : d.driverId,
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
                          const drv = drivers.find((d) => d.id === v);
                          const fixedTrk = drv?.truckId ? trucks.find((t) => t.id === drv.truckId) : null;
                          setForm((f) => ({
                            ...f,
                            driverId: v,
                            truckId: fixedTrk ? fixedTrk.id : f.truckId,
                            initialKm: fixedTrk ? String(fixedTrk.currentOdometer) : f.initialKm,
                          }));
                          setModalDiesel((d) => ({
                            ...d,
                            driverId: v,
                            truckId: fixedTrk ? fixedTrk.id : d.truckId,
                            odometer: fixedTrk ? String(fixedTrk.currentOdometer) : d.odometer,
                          }));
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
                  </div>
                </fieldset>

                {/* Bloco 2: Rota & Destino (Somente PR, SC e RS) */}
                <fieldset className="bg-slate-50/70 dark:bg-[#0b111a]/60 p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800/80">
                  <legend className="px-2 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    2. Rota &amp; Destino (Sul: PR, SC e RS)
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <Field label="Origem *">
                      <Combobox
                        options={cityOptions}
                        value={form.origin}
                        onChange={(val) => setForm((f) => ({ ...f, origin: val }))}
                        placeholder="Cidade de origem..."
                        searchPlaceholder="Buscar ou digitar nova cidade..."
                        createLabel="+ Incluir cidade na hora"
                        onCreate={(search) => {
                          if (search.trim()) {
                            const added = addCity(search);
                            if (added) setForm((f) => ({ ...f, origin: added }));
                          } else {
                            setQuickCityText('');
                            setQuickCityTarget('origin');
                          }
                        }}
                      />
                    </Field>

                    <Field label="Cidade de Destino *">
                      <Combobox
                        options={cityOptions}
                        value={form.destinationCity}
                        onChange={(val) => setForm((f) => ({ ...f, destinationCity: val }))}
                        placeholder="Cidade de destino..."
                        searchPlaceholder="Buscar ou digitar nova cidade..."
                        createLabel="+ Incluir cidade na hora"
                        onCreate={(search) => {
                          if (search.trim()) {
                            const added = addCity(search);
                            if (added) setForm((f) => ({ ...f, destinationCity: added }));
                          } else {
                            setQuickCityText('');
                            setQuickCityTarget('destinationCity');
                          }
                        }}
                      />
                    </Field>

                    {quickCityTarget && (
                      <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                        <input
                          autoFocus
                          className={`${inputCls} flex-1`}
                          value={quickCityText}
                          onChange={(e) => setQuickCityText(e.target.value)}
                          placeholder={`Digite o nome da nova cidade (${quickCityTarget === 'origin' ? 'Origem' : 'Destino'})`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const added = addCity(quickCityText);
                              if (added) {
                                setForm((f) => ({ ...f, [quickCityTarget]: added }));
                                setQuickCityTarget(null);
                              }
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const added = addCity(quickCityText);
                            if (added) {
                              setForm((f) => ({ ...f, [quickCityTarget]: added }));
                              setQuickCityTarget(null);
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold shrink-0"
                        >
                          Cadastrar Cidade
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickCityTarget(null)}
                          className="p-2 text-slate-400 hover:text-white"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <Field label="UF de Destino *">
                      <select
                        required
                        aria-label="UF de Destino"
                        className={inputCls}
                        value={form.destinationState}
                        onChange={set('destinationState')}
                      >
                        {DESTINATION_STATES.map((uf) => (
                          <option key={uf} value={uf}>
                            {uf}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Distância (km)">
                      <input
                        required={!editingTripId}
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

                    <Field label="Data Entrega / Descarga">
                      <input
                        type="date"
                        className={inputCls}
                        value={form.endDate}
                        onChange={set('endDate')}
                      />
                    </Field>

                    <Field label="KM Inicial / Final">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min="0"
                          className={inputCls}
                          value={form.initialKm}
                          onChange={set('initialKm')}
                          placeholder="Inicial"
                          title="KM Inicial"
                        />
                        <input
                          type="number"
                          min="0"
                          className={inputCls}
                          value={form.finalKm}
                          onChange={set('finalKm')}
                          placeholder="Final"
                          title="KM Final"
                        />
                      </div>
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
                  </div>
                </fieldset>

                {/* Bloco 3: Seletor de Carga (com inclusão na hora) + Peso */}
                <fieldset className="bg-slate-50/70 dark:bg-[#0b111a]/60 p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800/80">
                  <legend className="px-2 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    3. Carga Transportada
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <Field
                      label="Selecionar Carga *"
                      hint="Escolha da lista ou digite na busca e clique em '+ Incluir na hora'"
                      className="sm:col-span-2"
                    >
                      <Combobox
                        options={cargoOptions}
                        value={form.cargoDescription}
                        onChange={(val) => setForm((f) => ({ ...f, cargoDescription: val }))}
                        placeholder="Selecione o tipo de carga..."
                        searchPlaceholder="Buscar ou digitar nova carga..."
                        createLabel="+ Incluir na hora"
                        onCreate={(search) => {
                          if (search.trim()) {
                            const added = addCargoItem(search);
                            if (added) {
                              setForm((f) => ({ ...f, cargoDescription: added }));
                            }
                          } else {
                            setQuickCargoText('');
                            setQuickCargoOpen(true);
                          }
                        }}
                      />

                      {/* Mini-campo inline caso o usuário clique em "+ Incluir na hora" com busca em branco */}
                      {quickCargoOpen && (
                        <div className="mt-2 flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                          <input
                            autoFocus
                            className={`${inputCls} flex-1`}
                            value={quickCargoText}
                            onChange={(e) => setQuickCargoText(e.target.value)}
                            placeholder="Digite o nome da nova carga (ex: Fardo de Açúcar)"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const added = addCargoItem(quickCargoText);
                                if (added) {
                                  setForm((f) => ({ ...f, cargoDescription: added }));
                                  setQuickCargoOpen(false);
                                }
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const added = addCargoItem(quickCargoText);
                              if (added) {
                                setForm((f) => ({ ...f, cargoDescription: added }));
                                setQuickCargoOpen(false);
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold shrink-0"
                          >
                            Incluir
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickCargoOpen(false)}
                            className="p-2 text-slate-400 hover:text-white"
                            aria-label="Fechar inclusão de carga"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </Field>

                    <Field label="Peso da Carga (kg)">
                      <input
                        type="number"
                        min="0"
                        className={inputCls}
                        value={form.cargoWeightKg}
                        onChange={set('cargoWeightKg')}
                        placeholder="Opcional (em kg)"
                      />
                    </Field>
                  </div>
                </fieldset>

                {/* Bloco 4: Valores Financeiros (Frete, Descarga, Diesel c/ Litros automáticos, Comissão) */}
                <fieldset className="bg-slate-50/70 dark:bg-[#0b111a]/60 p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800/80">
                  <legend className="px-2 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    4. Valores Financeiros, Descarga &amp; Diesel (R$)
                  </legend>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <Field label="Valor do Frete (R$) *">
                      <input
                        required
                        type="number"
                        min={editingTripId ? '0' : '0.01'}
                        step="0.01"
                        className={inputCls}
                        value={form.grossFreightValue}
                        onChange={set('grossFreightValue')}
                        placeholder="0,00"
                      />
                    </Field>

                    <Field label="Descarga (R$)" hint="Taxa de descarga / chapa da carga">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        className={inputCls}
                        value={form.loadingUnloadingCosts}
                        onChange={set('loadingUnloadingCosts')}
                        placeholder="0,00"
                      />
                    </Field>

                    <Field
                      label="Diesel (R$)"
                      hint="Calcula os litros automaticamente ao preencher"
                    >
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        className={inputCls}
                        value={modalDiesel.totalAmount}
                        onChange={(e) => handleModalDieselAmountChange(e.target.value)}
                        placeholder="0,00"
                      />
                    </Field>

                    <Field
                      label="Litros de Diesel (L)"
                      hint={
                        modalDieselAmountNum > 0
                          ? `R$ ${modalDieselAmountNum.toFixed(2)} ÷ R$ ${avgDieselPrice.toFixed(2)}/L`
                          : `Auto: Valor ÷ R$ ${avgDieselPrice.toFixed(2).replace('.', ',')}/L`
                      }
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
                        placeholder="0,00 L"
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

                    <Field label="Condição de Pagamento">
                      <input
                        className={inputCls}
                        value={form.paymentTerms}
                        onChange={set('paymentTerms')}
                        placeholder="Ex: À vista, 15 dias, 30 dias"
                      />
                    </Field>

                    <Field label="Observações (Admin / Motorista)" className="sm:col-span-2">
                      <input
                        className={inputCls}
                        value={form.notes}
                        onChange={set('notes')}
                        placeholder="Observações da viagem, descarga ou entrega"
                      />
                    </Field>
                  </div>
                </fieldset>

                {/* Barra Resumo Executiva */}
                <div className="bg-slate-900 dark:bg-[#0b111a] border border-slate-800 text-white rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Valor do Frete</span>
                    <strong className="text-sm font-extrabold text-emerald-400">
                      {formatBRL(Number(form.grossFreightValue) || 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Descarga</span>
                    <strong className="text-sm font-bold text-amber-300">
                      {formatBRL(unloadingNum)}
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
                    <span className="text-slate-400 block">Diesel (R$ / Litros)</span>
                    <strong className="text-sm font-bold text-sky-300">
                      {hasModalDiesel
                        ? `${formatBRL(modalDieselAmountNum)} (${modalDieselLitersNum} L)`
                        : 'R$ 0,00'}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* CONTEÚDO ABA 2 DO MODAL: DETALHES DO DIESEL */}
            {(modalTab === 'diesel' || dieselOnlyMode) && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-slate-700 dark:text-slate-300">
                  Ao preencher o valor do diesel, a quantidade de litros é calculada dividindo pela
                  média configurada de{' '}
                  <strong>R$ {avgDieselPrice.toFixed(2).replace('.', ',')}/L</strong>.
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
                      onChange={(e) => handleModalDieselAmountChange(e.target.value)}
                      placeholder="Ex: 650,00"
                    />
                  </Field>

                  <Field
                    label="Litros Calculados (L)"
                    hint={`Dividido pela média de R$ ${avgDieselPrice.toFixed(2).replace('.', ',')}/L`}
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
                      placeholder="Calculado automaticamente"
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
                      ← Voltar para Lançamento do Frete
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

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-3.5 py-2.5 text-xs font-bold text-rose-800 dark:text-rose-200"
              >
                {modalError}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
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
          size="md"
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
                placeholder="Ex: (51) 99999-9999"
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
          size="md"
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
          size="md"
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
                placeholder="Ex: (51) 99876-5432"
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
