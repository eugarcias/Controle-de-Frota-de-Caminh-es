import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { refreshOverdueInstallments } from '@/lib/fleetSets';

export const dynamic = 'force-dynamic';

/** Resumo de alertas de vencimento (Contas a Pagar, Contas a Receber e CNH) para a barra e o painel. */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    await refreshOverdueInstallments();
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const in7Days = new Date(now.getTime() + 7 * 86400000);
    const in30Days = new Date(now.getTime() + 30 * 86400000);

    const [payables, receivables, drivers] = await Promise.all([
      prisma.vehicleInstallment.findMany({
        where: { status: { in: ['PENDENTE', 'ATRASADO'] }, dueDate: { lte: in7Days } },
        orderBy: { dueDate: 'asc' },
        include: { tractor: { select: { plate: true } }, trailer: { select: { plate: true } } },
      }),
      prisma.receivable.findMany({
        where: { status: { in: ['ABERTO', 'VENCIDO', 'PARCIAL'] }, dueDate: { lte: in7Days } },
        orderBy: { dueDate: 'asc' },
        include: { customer: { select: { name: true } } },
      }),
      prisma.driver.findMany({
        where: { status: 'ATIVO', cnhExpiry: { not: null, lte: in30Days } },
        select: { id: true, name: true, cnhExpiry: true },
      }),
    ]);

    const dayOf = (d: Date) => d.toISOString().slice(0, 10);
    const payablesOverdue = payables.filter((p) => dayOf(p.dueDate) < todayIso);
    const payablesDueToday = payables.filter((p) => dayOf(p.dueDate) === todayIso);
    const payablesDueSoon = payables.filter((p) => dayOf(p.dueDate) > todayIso);

    const receivablesOverdue = receivables.filter((r) => dayOf(r.dueDate) < todayIso);
    const receivablesDueToday = receivables.filter((r) => dayOf(r.dueDate) === todayIso);
    const receivablesDueSoon = receivables.filter((r) => dayOf(r.dueDate) > todayIso);

    return NextResponse.json(
      serialize({
        todayIso,
        payables: {
          overdueCount: payablesOverdue.length,
          overdueTotal: payablesOverdue.reduce((a, x) => a + Number(x.amount), 0),
          dueTodayCount: payablesDueToday.length,
          dueTodayTotal: payablesDueToday.reduce((a, x) => a + Number(x.amount), 0),
          dueSoonCount: payablesDueSoon.length,
          dueSoonTotal: payablesDueSoon.reduce((a, x) => a + Number(x.amount), 0),
          urgentItems: payables.slice(0, 8),
        },
        receivables: {
          overdueCount: receivablesOverdue.length,
          overdueTotal: receivablesOverdue.reduce((a, x) => a + Number(x.amount), 0),
          dueTodayCount: receivablesDueToday.length,
          dueSoonCount: receivablesDueSoon.length,
          urgentItems: receivables.slice(0, 8),
        },
        cnhAlerts: drivers,
      })
    );
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Falha ao carregar alertas.' }, { status: 500 });
  }
}
