import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { ReceivablePatchSchema, parseDueDate } from '@/lib/fleetSets';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const b = ReceivablePatchSchema.parse(await req.json());
    const data: Record<string, unknown> = {};
    if (b.description !== undefined) data.description = b.description;
    if (b.customerName !== undefined) data.customerName = b.customerName;
    if (b.amount !== undefined) data.amount = b.amount;
    if (b.dueDate !== undefined) data.dueDate = parseDueDate(b.dueDate);
    if (b.documentNumber !== undefined) data.documentNumber = b.documentNumber;
    if (b.notes !== undefined) data.notes = b.notes;
    if (b.received === true) {
      const current = await prisma.receivable.findUnique({ where: { id: params.id }, select: { amount: true } });
      data.receivedDate = new Date();
      data.receivedAmount = b.amount ?? current?.amount ?? 0;
      data.status = 'PAGO';
    } else if (b.received === false) {
      data.receivedDate = null;
      data.receivedAmount = 0;
      data.status = 'ABERTO';
    }
    const row = await prisma.receivable.update({ where: { id: params.id }, data });
    return NextResponse.json(serialize(row));
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    await prisma.receivable.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
