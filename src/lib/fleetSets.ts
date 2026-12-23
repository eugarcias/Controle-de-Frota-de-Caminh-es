import { z } from 'zod';
import { prisma } from './prisma';

/**
 * Regras de negócio de Conjuntos (Cavalo Mecânico + Carroceria),
 * Contas a Pagar (Boletos de Pneus, Manutenção, Financiamentos, Outros) e Contas a Receber.
 * O model `Truck` representa o CAVALO MECÂNICO (unidade tratora).
 */

export const TRAILER_TYPES = ['BAU', 'SIDER', 'GRANELEIRO', 'CACAMBA', 'PRANCHA', 'PORTA_CONTAINER', 'OUTRO'] as const;

export const DEFAULT_PAYABLE_CATEGORIES = [
  'Financiamento / Consórcio',
  'Pneus / Recapagem',
  'Manutenção / Oficina',
  'Peças e Acessórios',
  'Seguro / IPVA / Licenciamento',
  'Rastreador / Pedágio Mensal',
  'Contabilidade / Impostos',
  'Outros Boletos',
] as const;

export const TrailerSchema = z.object({
  plate: z
    .string()
    .trim()
    .min(5)
    .transform((v) => v.toUpperCase().replace(/[^A-Z0-9-]/g, '')),
  type: z.enum(TRAILER_TYPES).default('BAU'),
  axles: z.number().int().min(1).max(9).default(3),
  brand: z.string().trim().default(''),
  year: z.number().int().min(0).max(2100).default(0),
  status: z.enum(['ATIVO', 'MANUTENCAO', 'PATIO']).default('ATIVO'),
});

export const CouplingSchema = z.object({
  tractorId: z.string().uuid(),
  /** `null` = apenas desengatar */
  trailerId: z.string().uuid().nullable(),
});

export const InstallmentCreateSchema = z.object({
  category: z.string().trim().min(1).default('Outros Boletos'),
  supplierName: z.string().trim().optional().nullable(),
  assetType: z.enum(['TRACTOR', 'TRAILER', 'GERAL']).default('GERAL'),
  assetId: z.string().uuid().optional().nullable(),
  description: z.string().trim().min(2),
  /** Valor de cada boleto / parcela */
  amount: z.number().positive(),
  /** Primeiro vencimento (YYYY-MM-DD) */
  firstDueDate: z.string().min(8),
  /** Quantas parcelas gerar a partir de `startNumber` */
  count: z.number().int().min(1).max(120).default(1),
  /** Número da primeira parcela gerada (ex.: 1 de 1 para boleto único, ou 14 de 48) */
  startNumber: z.number().int().min(1).default(1),
  totalInstallments: z.number().int().min(1).max(240).default(1),
  barcodeOrNotes: z.string().trim().optional().nullable(),
});

export const InstallmentPatchSchema = z.object({
  category: z.string().trim().min(1).optional(),
  supplierName: z.string().trim().nullable().optional(),
  description: z.string().trim().min(2).optional(),
  amount: z.number().positive().optional(),
  dueDate: z.string().min(8).optional(),
  barcodeOrNotes: z.string().trim().nullable().optional(),
  /** true = marcar como paga agora; false = reabrir */
  paid: z.boolean().optional(),
  /** Renegociação / acordo de boleto atrasado (prorrogação ou reparcelamento) */
  negotiate: z
    .object({
      mode: z.enum(['EXTEND', 'SPLIT']),
      firstDueDate: z.string().min(8),
      /** Valor total acordado (com juros/desconto). Em SPLIT é dividido pelas parcelas, ou usa installmentAmount se informado */
      totalAmount: z.number().positive(),
      installmentsCount: z.number().int().min(1).max(60).default(1),
      barcodeOrNotes: z.string().trim().nullable().optional(),
      markFirstAsPaid: z.boolean().optional(),
    })
    .optional(),
});

export const ReceivableCreateSchema = z.object({
  description: z.string().trim().min(2),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().optional().nullable(),
  tripId: z.string().uuid().optional().nullable(),
  amount: z.number().positive(),
  firstDueDate: z.string().min(8),
  count: z.number().int().min(1).max(60).default(1),
  startNumber: z.number().int().min(1).default(1),
  totalInstallments: z.number().int().min(1).max(120).default(1),
  documentNumber: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export const ReceivablePatchSchema = z.object({
  description: z.string().trim().min(2).optional(),
  customerName: z.string().trim().nullable().optional(),
  amount: z.number().positive().optional(),
  dueDate: z.string().min(8).optional(),
  documentNumber: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  /** true = confirmar recebimento; false = reabrir */
  received: z.boolean().optional(),
});

/** Soma `months` meses preservando o dia (limitando ao último dia do mês-alvo). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** Vencimento sem hora (meio-dia UTC evita virar o dia por fuso). */
export function parseDueDate(v: string): Date {
  const iso = v.length <= 10 ? `${v}T12:00:00.000Z` : v;
  return new Date(iso);
}

/** Atualiza automaticamente o status de vencimento em Contas a Pagar e Contas a Receber. */
export async function refreshOverdueInstallments(): Promise<void> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  await Promise.all([
    prisma.vehicleInstallment.updateMany({
      where: { status: 'PENDENTE', dueDate: { lt: startOfToday } },
      data: { status: 'ATRASADO' },
    }),
    prisma.vehicleInstallment.updateMany({
      where: { status: 'ATRASADO', dueDate: { gte: startOfToday }, paidAt: null },
      data: { status: 'PENDENTE' },
    }),
    prisma.receivable.updateMany({
      where: { status: 'ABERTO', dueDate: { lt: startOfToday } },
      data: { status: 'VENCIDO' },
    }),
    prisma.receivable.updateMany({
      where: { status: 'VENCIDO', dueDate: { gte: startOfToday }, receivedDate: null },
      data: { status: 'ABERTO' },
    }),
  ]);
}

/**
 * Engata/desengata. Garante que a carroceria só esteja em UM cavalo por vez:
 * se estiver engatada em outro, ele é desengatado automaticamente (histórico fechado).
 */
export async function setCoupling(tractorId: string, trailerId: string | null) {
  return prisma.$transaction(async (tx) => {
    const tractor = await tx.truck.findUnique({ where: { id: tractorId } });
    if (!tractor) throw new Error('Cavalo mecânico não encontrado.');
    const now = new Date();

    const closeOpen = async (where: { tractorId?: string; trailerId?: string }) => {
      await tx.couplingHistory.updateMany({ where: { ...where, uncoupledAt: null }, data: { uncoupledAt: now } });
    };

    // 1) Desengata o que estiver atualmente neste cavalo
    if (tractor.currentTrailerId && tractor.currentTrailerId !== trailerId) {
      await closeOpen({ tractorId });
      await tx.truck.update({ where: { id: tractorId }, data: { currentTrailerId: null } });
    }
    if (!trailerId) return { tractorId, trailerId: null };

    const trailer = await tx.trailer.findUnique({ where: { id: trailerId } });
    if (!trailer) throw new Error('Carroceria não encontrada.');
    if (tractor.currentTrailerId === trailerId) return { tractorId, trailerId };

    // 2) Se a carroceria estava em outro cavalo, solta de lá
    const other = await tx.truck.findFirst({ where: { currentTrailerId: trailerId } });
    if (other) {
      await closeOpen({ tractorId: other.id });
      await tx.truck.update({ where: { id: other.id }, data: { currentTrailerId: null } });
    }

    // 3) Engata e registra histórico com o hodômetro do cavalo no momento
    await tx.truck.update({ where: { id: tractorId }, data: { currentTrailerId: trailerId } });
    await tx.couplingHistory.create({
      data: { tractorId, trailerId, coupledAt: now, odometerAtCoupling: tractor.currentOdometer },
    });
    return { tractorId, trailerId };
  });
}

/** Conjunto atual (cavalo + carroceria) do caminhão informado, para o app do motorista. */
export async function getCurrentSet(truckId: string) {
  const t = await prisma.truck.findUnique({
    where: { id: truckId },
    select: { id: true, plate: true, currentTrailer: { select: { id: true, plate: true, type: true, axles: true } } },
  });
  return t?.currentTrailer ?? null;
}
