import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { InstallmentPatchSchema, addMonths, parseDueDate } from '@/lib/fleetSets';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const b = InstallmentPatchSchema.parse(await req.json());
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    // Fluxo dedicado de Negociação / Prorrogação de boleto atrasado
    if (b.negotiate) {
      const existing = await prisma.vehicleInstallment.findUnique({ where: { id: params.id } });
      if (!existing) {
        return NextResponse.json({ error: 'Boleto não encontrado.' }, { status: 404 });
      }

      const neg = b.negotiate;
      const firstDue = parseDueDate(neg.firstDueDate);
      const count = neg.mode === 'SPLIT' ? Math.max(1, neg.installmentsCount) : 1;
      const totalAgreed = Number(neg.totalAmount);
      const baseDesc = existing.description.replace(/^\[Renegociado\]\s*/i, '').trim();
      const negDescription = `[Renegociado] ${baseDesc}`;

      const oldDueLabel = existing.dueDate.toISOString().slice(0, 10).split('-').reverse().join('/');
      const historyTag = `Renegociado (era R$ ${Number(existing.amount).toFixed(2)} venc. ${oldDueLabel})`;
      const mergedNotes = [neg.barcodeOrNotes?.trim(), historyTag, existing.barcodeOrNotes?.trim()]
        .filter(Boolean)
        .join(' • ');

      if (count === 1) {
        const isPaid = Boolean(neg.markFirstAsPaid);
        const nextStatus = isPaid ? 'PAGO' : firstDue < startOfToday ? 'ATRASADO' : 'PENDENTE';
        const row = await prisma.vehicleInstallment.update({
          where: { id: params.id },
          data: {
            description: negDescription,
            amount: totalAgreed,
            dueDate: firstDue,
            status: nextStatus,
            paidAt: isPaid ? new Date() : null,
            barcodeOrNotes: mergedNotes || null,
          },
        });
        return NextResponse.json(serialize(row));
      }

      // Reparcelamento em N parcelas: substitui o boleto atrasado pelas novas parcelas do acordo
      const perInst = Number((totalAgreed / count).toFixed(2));
      const firstDiff = Number((totalAgreed - perInst * count).toFixed(2));
      const newRows = [];
      for (let n = 1; n <= count; n++) {
        const dueDate = addMonths(firstDue, n - 1);
        const amt = n === 1 ? Number((perInst + firstDiff).toFixed(2)) : perInst;
        const isPaid = n === 1 && Boolean(neg.markFirstAsPaid);
        const status = isPaid
          ? ('PAGO' as const)
          : dueDate < startOfToday
            ? ('ATRASADO' as const)
            : ('PENDENTE' as const);
        newRows.push({
          category: existing.category,
          supplierName: existing.supplierName,
          assetType: existing.assetType,
          tractorId: existing.tractorId,
          trailerId: existing.trailerId,
          description: negDescription,
          installmentNumber: n,
          totalInstallments: count,
          amount: amt,
          dueDate,
          paidAt: isPaid ? new Date() : null,
          status,
          barcodeOrNotes: mergedNotes || null,
        });
      }

      await prisma.$transaction([
        prisma.vehicleInstallment.delete({ where: { id: params.id } }),
        prisma.vehicleInstallment.createMany({ data: newRows }),
      ]);

      return NextResponse.json({ negotiated: true, created: newRows.length });
    }

    const data: Record<string, unknown> = {};
    if (b.category !== undefined) data.category = b.category;
    if (b.supplierName !== undefined) data.supplierName = b.supplierName;
    if (b.description !== undefined) data.description = b.description;
    if (b.amount !== undefined) data.amount = b.amount;
    if (b.dueDate !== undefined) {
      const nextDue = parseDueDate(b.dueDate);
      data.dueDate = nextDue;
      if (b.paid === undefined) {
        const current = await prisma.vehicleInstallment.findUnique({
          where: { id: params.id },
          select: { status: true },
        });
        if (current && current.status !== 'PAGO') {
          data.status = nextDue < startOfToday ? 'ATRASADO' : 'PENDENTE';
        }
      }
    }
    if (b.barcodeOrNotes !== undefined) data.barcodeOrNotes = b.barcodeOrNotes;
    if (b.paid === true) {
      data.paidAt = new Date();
      data.status = 'PAGO';
    } else if (b.paid === false) {
      data.paidAt = null;
      const current = await prisma.vehicleInstallment.findUnique({
        where: { id: params.id },
        select: { dueDate: true },
      });
      const effectiveDue = (data.dueDate as Date | undefined) ?? current?.dueDate;
      data.status = effectiveDue && effectiveDue < startOfToday ? 'ATRASADO' : 'PENDENTE';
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
