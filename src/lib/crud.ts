import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z, ZodError } from 'zod';
import { prisma } from './prisma';
import { serialize } from './serialize';
import { requireAdmin } from './auth';
import {
  TruckSchema,
  DriverSchema,
  CustomerSchema,
  TireSupplierSchema,
  FuelLogSchema,
  MaintenanceLogSchema,
  FreightTripSchema,
  CargoScheduleSchema,
  TravelExpenseSchema,
} from './validations';
import { addMonths, parseDueDate } from './fleetSets';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface ResourceConfig {
  /** Nome do model no Prisma Client */
  model: string;
  /** Chave usada pelo front-end (FleetData) */
  clientKey: string;
  schema: z.ZodObject<any>;
  dateFields?: string[];
  orderBy: Record<string, 'asc' | 'desc'>;
  /** Filtro fixo aplicado nas listagens (ex.: ocultar rascunhos). */
  where?: Record<string, any>;
  beforeSave?: (data: any) => any;
  afterCreate?: (row: any) => Promise<void>;
}

export const resources: Record<string, ResourceConfig> = {
  trucks: { model: 'truck', clientKey: 'trucks', schema: TruckSchema, orderBy: { plate: 'asc' } },
  drivers: {
    model: 'driver',
    clientKey: 'drivers',
    schema: DriverSchema,
    orderBy: { name: 'asc' },
    afterCreate: async (row) => {
      await prisma.userProfile.updateMany({
        where: { driverId: row.id },
        data: { truckId: row.truckId ?? null, canChangeTruck: false },
      });
    },
  },
  customers: { model: 'customer', clientKey: 'customers', schema: CustomerSchema, orderBy: { name: 'asc' } },
  'tire-suppliers': {
    model: 'tireSupplier',
    clientKey: 'tireSuppliers',
    schema: TireSupplierSchema,
    orderBy: { name: 'asc' },
  },
  'fuel-logs': {
    model: 'fuelLog',
    clientKey: 'fuelLogs',
    schema: FuelLogSchema,
    where: { isDraft: false },
    dateFields: ['date'],
    orderBy: { date: 'desc' },
    beforeSave: (d) => {
      if (d.pricePerLiter === undefined && d.totalAmount !== undefined && d.liters > 0) {
        d.pricePerLiter = Number((d.totalAmount / d.liters).toFixed(3));
      }
      return d;
    },
    afterCreate: async (row) => {
      await prisma.truck.updateMany({
        where: { id: row.truckId, currentOdometer: { lt: row.odometer } },
        data: { currentOdometer: row.odometer },
      });
    },
  },
  'maintenance-logs': {
    model: 'maintenanceLog',
    clientKey: 'maintenanceLogs',
    schema: MaintenanceLogSchema,
    dateFields: ['date'],
    orderBy: { date: 'desc' },
    beforeSave: (d) => {
      if (d.totalCost === undefined || d.totalCost === 0) {
        const sum = (Number(d.partsCost) || 0) + (Number(d.laborCost) || 0);
        if (sum > 0) d.totalCost = sum;
      }
      return d;
    },
    afterCreate: async (row) => {
      if (row.odometerAtService > 0) {
        await prisma.truck.updateMany({
          where: { id: row.truckId, currentOdometer: { lt: row.odometerAtService } },
          data: { currentOdometer: row.odometerAtService },
        });
      }
    },
  },
  'freight-trips': {
    model: 'freightTrip',
    clientKey: 'trips',
    schema: FreightTripSchema,
    dateFields: ['startDate', 'endDate'],
    orderBy: { startDate: 'desc' },
    beforeSave: (d) => {
      if (d.netFreightValue === undefined && d.grossFreightValue !== undefined) {
        d.netFreightValue =
          d.grossFreightValue - (d.tollCosts ?? 0) - (d.loadingUnloadingCosts ?? 0) - (d.otherExpenses ?? 0);
      }
      return d;
    },
  },
  'cargo-schedules': {
    model: 'cargoSchedule',
    clientKey: 'schedules',
    schema: CargoScheduleSchema,
    dateFields: ['pickupDate', 'deliveryDate'],
    orderBy: { pickupDate: 'asc' },
  },
  'travel-expenses': {
    model: 'travelExpense',
    clientKey: 'travelExpenses',
    schema: TravelExpenseSchema,
    dateFields: ['date'],
    orderBy: { date: 'desc' },
  },
};

/** Ajusta os totais da viagem (FreightTrip) quando o Admin cria, edita ou exclui uma despesa vinculada. */
async function applyTripExpenseDelta(
  tripId: string | null | undefined,
  category: string,
  deltaAmount: number
) {
  if (!tripId || !deltaAmount) return;
  const trip = await prisma.freightTrip.findUnique({ where: { id: tripId } });
  if (!trip) return;

  const gross = Number(trip.grossFreightValue) || 0;
  let tolls = Number(trip.tollCosts) || 0;
  let loading = Number(trip.loadingUnloadingCosts) || 0;
  let other = Number(trip.otherExpenses) || 0;

  if (category === 'PEDAGIO') {
    tolls = Math.max(0, Number((tolls + deltaAmount).toFixed(2)));
  } else if (category === 'CHAPA') {
    loading = Math.max(0, Number((loading + deltaAmount).toFixed(2)));
  } else {
    other = Math.max(0, Number((other + deltaAmount).toFixed(2)));
  }

  const net = Number((gross - tolls - loading - other).toFixed(2));
  await prisma.freightTrip
    .update({
      where: { id: trip.id },
      data: {
        tollCosts: tolls,
        loadingUnloadingCosts: loading,
        otherExpenses: other,
        netFreightValue: net,
      },
    })
    .catch(() => {});
}

const delegate = (cfg: ResourceConfig) => (prisma as unknown as Record<string, any>)[cfg.model];

function toDates(cfg: ResourceConfig, data: any) {
  for (const f of cfg.dateFields ?? []) {
    if (typeof data[f] === 'string') data[f] = new Date(data[f]);
  }
  return data;
}

function fail(error: unknown) {
  if (error instanceof ZodError) {
    const msg = error.issues.map((i) => `${i.path.join('.') || 'dados'}: ${i.message}`).join('; ');
    return NextResponse.json({ error: `Dados inválidos — ${msg}` }, { status: 400 });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002')
      return NextResponse.json({ error: 'Já existe um registro com esse valor único (placa, CNH ou CNPJ).' }, { status: 409 });
    if (error.code === 'P2003')
      return NextResponse.json(
        { error: 'Registro vinculado a outros lançamentos. Remova os vínculos primeiro ou desative o cadastro.' },
        { status: 409 }
      );
    if (error.code === 'P2025') return NextResponse.json({ error: 'Registro não encontrado.' }, { status: 404 });
  }
  console.error(error);
  return NextResponse.json({ error: 'Erro interno ou banco de dados indisponível.' }, { status: 500 });
}

const notFound = () => NextResponse.json({ error: 'Recurso não encontrado.' }, { status: 404 });

export async function listResource(slug: string) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const cfg = resources[slug];
  if (!cfg) return notFound();
  try {
    const rows = await delegate(cfg).findMany({ where: cfg.where, orderBy: cfg.orderBy });
    return NextResponse.json(serialize(rows));
  } catch (e) {
    return fail(e);
  }
}

const PAYMENT_METHOD_LABEL: Record<string, string> = {
  BOLETO: 'Boleto',
  PIX: 'Pix',
  CARTAO_CREDITO: 'Cartão de Crédito',
};

interface MaintenancePaymentMeta {
  paymentMethod?: 'BOLETO' | 'PIX' | 'CARTAO_CREDITO';
  includeInPayables?: boolean;
  firstDueDate?: string;
  installmentsCount?: number;
  alreadyPaid?: boolean;
  barcodeOrNotes?: string | null;
}

function extractMaintenancePaymentMeta(data: Record<string, any>): MaintenancePaymentMeta {
  const meta: MaintenancePaymentMeta = {
    paymentMethod: data.paymentMethod,
    includeInPayables: data.includeInPayables,
    firstDueDate: data.firstDueDate,
    installmentsCount: data.installmentsCount,
    alreadyPaid: data.alreadyPaid,
    barcodeOrNotes: data.barcodeOrNotes,
  };
  delete data.paymentMethod;
  delete data.includeInPayables;
  delete data.firstDueDate;
  delete data.installmentsCount;
  delete data.alreadyPaid;
  delete data.barcodeOrNotes;

  if (meta.paymentMethod && typeof data.description === 'string') {
    const cleanDesc = data.description
      .replace(/^\[(Boleto|Pix|Cartão de Crédito)\]\s*/i, '')
      .trim();
    const label = PAYMENT_METHOD_LABEL[meta.paymentMethod] ?? meta.paymentMethod;
    data.description = `[${label}] ${cleanDesc}`;
  }

  return meta;
}

async function createPayablesFromMaintenance(row: any, meta: MaintenancePaymentMeta) {
  if (!meta.includeInPayables) return;
  const totalCost = Number(row.totalCost) || 0;
  if (totalCost <= 0) return;

  const count = Math.max(1, Math.min(60, Number(meta.installmentsCount) || 1));
  const methodLabel = meta.paymentMethod
    ? PAYMENT_METHOD_LABEL[meta.paymentMethod] ?? meta.paymentMethod
    : 'Boleto';
  const baseDesc = String(row.description || 'Serviço de Oficina')
    .replace(/^\[(Boleto|Pix|Cartão de Crédito)\]\s*/i, '')
    .trim();

  const dueStr =
    meta.firstDueDate ||
    (row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10));
  const firstDue = parseDueDate(dueStr);
  const perInstallment = Number((totalCost / count).toFixed(2));
  const firstInstallmentExtra = Number((totalCost - perInstallment * count).toFixed(2));

  const isPaidNow =
    meta.alreadyPaid !== undefined ? Boolean(meta.alreadyPaid) : meta.paymentMethod === 'PIX';

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const notesParts = [`Forma de pagamento: ${methodLabel}`, `Ref. Manutenção #${String(row.id).slice(0, 8)}`];
  if (meta.barcodeOrNotes?.trim()) {
    notesParts.unshift(meta.barcodeOrNotes.trim());
  }
  const combinedNotes = notesParts.join(' • ');

  const rows = [];
  for (let n = 1; n <= count; n++) {
    const dueDate = addMonths(firstDue, n - 1);
    const amount = n === 1 ? Number((perInstallment + firstInstallmentExtra).toFixed(2)) : perInstallment;
    const status = isPaidNow
      ? ('PAGO' as const)
      : dueDate < startOfToday
        ? ('ATRASADO' as const)
        : ('PENDENTE' as const);
    rows.push({
      category: 'Manutenção / Oficina',
      supplierName: row.supplierName || 'Oficina',
      assetType: 'TRACTOR' as const,
      tractorId: row.truckId ?? null,
      trailerId: null,
      description: `[${methodLabel}] ${baseDesc}`,
      installmentNumber: n,
      totalInstallments: count,
      amount,
      dueDate,
      paidAt: isPaidNow ? new Date() : null,
      status,
      barcodeOrNotes: combinedNotes,
    });
  }

  await prisma.vehicleInstallment.createMany({ data: rows });
}

export async function createResource(slug: string, req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const cfg = resources[slug];
  if (!cfg) return notFound();
  try {
    let data: any = cfg.schema.parse(await req.json());
    if (cfg.beforeSave) data = cfg.beforeSave(data);

    const maintPayMeta =
      slug === 'maintenance-logs' ? extractMaintenancePaymentMeta(data) : null;

    // Evita duplicidade apenas em clique duplo imediato (últimos 2 min com mesmos dados)
    if (slug === 'fuel-logs') {
      const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000);
      const existing = await prisma.fuelLog.findFirst({
        where: {
          truckId: data.truckId,
          odometer: data.odometer,
          liters: data.liters,
          totalAmount: data.totalAmount,
          createdAt: { gte: twoMinAgo },
        },
      });
      if (existing) {
        return NextResponse.json(serialize(existing), { status: 200 });
      }
    }

    const row = await delegate(cfg).create({ data: toDates(cfg, data) });
    if (slug === 'travel-expenses' && row.tripId) {
      await applyTripExpenseDelta(row.tripId, row.category, Number(row.amount) || 0);
    }
    if (slug === 'maintenance-logs' && maintPayMeta) {
      await createPayablesFromMaintenance(row, maintPayMeta);
    }
    if (cfg.afterCreate) await cfg.afterCreate(row);
    return NextResponse.json(serialize(row), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export async function updateResource(slug: string, id: string, req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const cfg = resources[slug];
  if (!cfg) return notFound();
  try {
    const oldRow =
      slug === 'travel-expenses'
        ? await prisma.travelExpense.findUnique({ where: { id } })
        : null;

    let data: any = cfg.schema.partial().parse(await req.json());
    if (cfg.beforeSave) data = cfg.beforeSave(data);

    const maintPayMeta =
      slug === 'maintenance-logs' ? extractMaintenancePaymentMeta(data) : null;

    const row = await delegate(cfg).update({ where: { id }, data: toDates(cfg, data) });

    if (slug === 'travel-expenses') {
      if (oldRow?.tripId) {
        await applyTripExpenseDelta(oldRow.tripId, oldRow.category, -(Number(oldRow.amount) || 0));
      }
      if (row?.tripId) {
        await applyTripExpenseDelta(row.tripId, row.category, Number(row.amount) || 0);
      }
    }
    if (slug === 'maintenance-logs' && maintPayMeta?.includeInPayables) {
      await createPayablesFromMaintenance(row, maintPayMeta);
    }

    if (cfg.afterCreate) await cfg.afterCreate(row);
    return NextResponse.json(serialize(row));
  } catch (e) {
    return fail(e);
  }
}

export async function deleteResource(slug: string, id: string) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const cfg = resources[slug];
  if (!cfg) return notFound();
  try {
    // Limpeza segura em cascata para caminhões, motoristas e clientes quando excluídos pelo Admin
    if (slug === 'trucks') {
      await prisma.$transaction([
        prisma.driver.updateMany({ where: { truckId: id }, data: { truckId: null } }),
        prisma.userProfile.updateMany({ where: { truckId: id }, data: { truckId: null } }),
        prisma.cargoSchedule.updateMany({ where: { truckId: id }, data: { truckId: null } }),
        prisma.travelExpense.deleteMany({ where: { truckId: id } }),
        prisma.fuelLog.deleteMany({ where: { truckId: id } }),
        prisma.maintenanceLog.deleteMany({ where: { truckId: id } }),
        prisma.maintenancePlan.deleteMany({ where: { truckId: id } }),
        prisma.freightTrip.deleteMany({ where: { truckId: id } }),
        prisma.truck.delete({ where: { id } }),
      ]);
      return NextResponse.json({ ok: true });
    }
    if (slug === 'drivers') {
      await prisma.$transaction([
        prisma.userProfile.updateMany({ where: { driverId: id }, data: { driverId: null } }),
        prisma.cargoSchedule.updateMany({ where: { driverId: id }, data: { driverId: null } }),
        prisma.travelExpense.deleteMany({ where: { driverId: id } }),
        prisma.problemReport.deleteMany({ where: { driverId: id } }),
        prisma.fuelLog.deleteMany({ where: { driverId: id } }),
        prisma.freightTrip.deleteMany({ where: { driverId: id } }),
        prisma.driver.delete({ where: { id } }),
      ]);
      return NextResponse.json({ ok: true });
    }
    if (slug === 'customers') {
      await prisma.$transaction([
        prisma.freightTrip.updateMany({ where: { customerId: id }, data: { customerId: null } }),
        prisma.cargoSchedule.deleteMany({ where: { customerId: id } }),
        prisma.customer.delete({ where: { id } }),
      ]);
      return NextResponse.json({ ok: true });
    }
    if (slug === 'travel-expenses') {
      const existing = await prisma.travelExpense.findUnique({ where: { id } });
      await prisma.travelExpense.delete({ where: { id } });
      if (existing?.tripId) {
        await applyTripExpenseDelta(existing.tripId, existing.category, -(Number(existing.amount) || 0));
      }
      return NextResponse.json({ ok: true });
    }

    await delegate(cfg).delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** Zera todas as diárias / despesas de viagem registradas (exclusivo Admin). */
export async function clearAllTravelExpenses() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const allExpenses = await prisma.travelExpense.findMany({
      where: { tripId: { not: null } },
    });
    await prisma.travelExpense.deleteMany({});
    for (const exp of allExpenses) {
      await applyTripExpenseDelta(exp.tripId, exp.category, -(Number(exp.amount) || 0));
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** Carrega todas as coleções, no formato esperado pelo front-end (FleetData). */
export async function loadFleet(): Promise<Record<string, any[]>> {
  const entries = await Promise.all(
    Object.values(resources).map(async (cfg) => [
      cfg.clientKey,
      serialize(await delegate(cfg).findMany({ where: cfg.where, orderBy: cfg.orderBy })),
    ])
  );
  return Object.fromEntries(entries) as Record<string, any[]>;
}
