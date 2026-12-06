import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { InstallmentPatchSchema, parseDueDate } from '@/lib/fleetSets';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const b = InstallmentPatchSchema.parse(await req.json());
    const data: Record<string, unknown> = {};
    if (b.category !== undefined) data.category = b.category;
    if (b.supplierName !== undefined) data.supplierName = b.supplierName;
    if (b.description !== undefined) data.description = b.description;
    if (b.amount !== undefined) data.amount = b.amount;
    if (b.dueDate !== undefined) data.dueDate = parseDueDate(b.dueDate);
    if (b.barcodeOrNotes !== undefined) data.barcodeOrNotes = b.barcodeOrNotes;
    if (b.paid === true) {
      data.paidAt = new Date();
      data.status = 'PAGO';
    } else if (b.paid === false) {
      data.paidAt = null;
      data.status = 'PENDENTE';
    }
    const row = await prisma.vehicleInstallment.update({ where: { id: params.id }, data });
    return NextResponse.json(serialize(row));
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    await prisma.vehicleInstallment.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
