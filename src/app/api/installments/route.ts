import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { InstallmentCreateSchema, addMonths, parseDueDate, refreshOverdueInstallments } from '@/lib/fleetSets';

export const dynamic = 'force-dynamic';

/** Lista todas as Contas a Pagar + veículos para filtro/vínculo. */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    await refreshOverdueInstallments();
    const [items, tractors, trailers] = await Promise.all([
      prisma.vehicleInstallment.findMany({
        orderBy: { dueDate: 'asc' },
        include: {
          tractor: { select: { id: true, plate: true, model: true } },
          trailer: { select: { id: true, plate: true, type: true } },
        },
      }),
      prisma.truck.findMany({ orderBy: { plate: 'asc' }, select: { id: true, plate: true, model: true } }),
      prisma.trailer.findMany({ orderBy: { plate: 'asc' }, select: { id: true, plate: true, type: true } }),
    ]);
    return NextResponse.json(serialize({ items, tractors, trailers }));
  } catch (e) {
    return fail(e);
  }
}

/** Cadastra boleto único ou série de parcelas em Contas a Pagar (Pneus, Manutenção, Financiamentos, Outros). */
export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const b = InstallmentCreateSchema.parse(await req.json());
    if ((b.assetType === 'TRACTOR' || b.assetType === 'TRAILER') && !b.assetId) {
      return NextResponse.json({ error: 'Selecione a placa do veículo ou escolha Geral da Frota.' }, { status: 400 });
    }
    const first = parseDueDate(b.firstDueDate);
    const totalInst = Math.max(b.totalInstallments, b.startNumber + b.count - 1);
    const last = Math.min(b.startNumber + b.count - 1, totalInst);
    const rows = [];
    for (let n = b.startNumber; n <= last; n++) {
      rows.push({
        category: b.category,
        supplierName: b.supplierName?.trim() || null,
        assetType: b.assetType,
        tractorId: b.assetType === 'TRACTOR' ? b.assetId ?? null : null,
        trailerId: b.assetType === 'TRAILER' ? b.assetId ?? null : null,
        description: b.description,
        installmentNumber: n,
        totalInstallments: totalInst,
        amount: b.amount,
        dueDate: addMonths(first, n - b.startNumber),
        barcodeOrNotes: b.barcodeOrNotes ?? null,
      });
    }
    await prisma.vehicleInstallment.createMany({ data: rows });
    return NextResponse.json({ created: rows.length }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
