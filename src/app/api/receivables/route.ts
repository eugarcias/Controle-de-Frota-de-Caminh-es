import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { ReceivableCreateSchema, addMonths, parseDueDate, refreshOverdueInstallments } from '@/lib/fleetSets';

export const dynamic = 'force-dynamic';

/** Lista todas as Contas a Receber + clientes + fretes sem cobrança gerada. */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    await refreshOverdueInstallments();
    const [items, customers, recentTrips] = await Promise.all([
      prisma.receivable.findMany({
        orderBy: { dueDate: 'asc' },
        include: {
          customer: { select: { id: true, name: true, paymentTermsDays: true } },
          trip: {
            select: {
              id: true,
              origin: true,
              destination: true,
              startDate: true,
              cargoDescription: true,
              truck: { select: { plate: true } },
            },
          },
        },
      }),
      prisma.customer.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, paymentTermsDays: true },
      }),
      prisma.freightTrip.findMany({
        where: { status: { not: 'CANCELADO' } },
        orderBy: { startDate: 'desc' },
        take: 100,
        select: {
          id: true,
          customerId: true,
          customerName: true,
          origin: true,
          destination: true,
          startDate: true,
          cargoDescription: true,
          grossFreightValue: true,
          paymentTerms: true,
          truck: { select: { plate: true } },
        },
      }),
    ]);

    const billedTripIds = new Set(items.map((r) => r.tripId).filter(Boolean));
    const unbilledTrips = recentTrips.filter(
      (t) => !billedTripIds.has(t.id) && Number(t.grossFreightValue) > 0
    );

    return NextResponse.json(serialize({ items, customers, unbilledTrips }));
  } catch (e) {
    return fail(e);
  }
}

/** Cadastra título/fatura única ou parcelada em Contas a Receber. */
export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const b = ReceivableCreateSchema.parse(await req.json());
    const first = parseDueDate(b.firstDueDate);
    const totalInst = Math.max(b.totalInstallments, b.startNumber + b.count - 1);
    const last = Math.min(b.startNumber + b.count - 1, totalInst);

    let resolvedCustomerName = b.customerName?.trim() || null;
    if (!resolvedCustomerName && b.customerId) {
      const c = await prisma.customer.findUnique({ where: { id: b.customerId }, select: { name: true } });
      resolvedCustomerName = c?.name ?? null;
    }

    const rows = [];
    for (let n = b.startNumber; n <= last; n++) {
      rows.push({
        description: b.description,
        customerId: b.customerId || null,
        customerName: resolvedCustomerName,
        tripId: n === b.startNumber ? b.tripId || null : null,
        amount: b.amount,
        dueDate: addMonths(first, n - b.startNumber),
        installment: n,
        totalInstallments: totalInst,
        documentNumber: b.documentNumber?.trim() || null,
        notes: b.notes?.trim() || null,
      });
    }
    await prisma.receivable.createMany({ data: rows });
    return NextResponse.json({ created: rows.length }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
