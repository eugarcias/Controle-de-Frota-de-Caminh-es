import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { InstallmentCreateSchema, addMonths, parseDueDate } from '@/lib/fleetSets';

/** Gera a série de parcelas (mensais) de um financiamento/consórcio. */
export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const b = InstallmentCreateSchema.parse(await req.json());
    const first = parseDueDate(b.firstDueDate);
    const last = Math.min(b.startNumber + b.count - 1, b.totalInstallments);
    const rows = [];
    for (let n = b.startNumber; n <= last; n++) {
      rows.push({
        assetType: b.assetType,
        tractorId: b.assetType === 'TRACTOR' ? b.assetId : null,
        trailerId: b.assetType === 'TRAILER' ? b.assetId : null,
        description: b.description,
        installmentNumber: n,
        totalInstallments: b.totalInstallments,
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
