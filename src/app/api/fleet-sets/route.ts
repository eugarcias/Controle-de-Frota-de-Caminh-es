import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { refreshOverdueInstallments } from '@/lib/fleetSets';

export const dynamic = 'force-dynamic';

/** Painel de Frota (Cavalos + Carrocerias + Engates) + rascunhos de abastecimento (somente Admin). */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    await refreshOverdueInstallments();
    const [tractors, trailers, history, installments, drafts, drivers] = await Promise.all([
      prisma.truck.findMany({
        orderBy: { plate: 'asc' },
        select: {
          id: true,
          plate: true,
          brand: true,
          model: true,
          year: true,
          tankCapacityLiters: true,
          initialOdometer: true,
          currentOdometer: true,
          renavam: true,
          chassis: true,
          status: true,
          createdAt: true,
          currentTrailerId: true,
          currentTrailer: true,
        },
      }),
      prisma.trailer.findMany({ orderBy: { plate: 'asc' } }),
      prisma.couplingHistory.findMany({
        orderBy: { coupledAt: 'desc' },
        take: 40,
        include: { tractor: { select: { plate: true } }, trailer: { select: { plate: true } } },
      }),
      prisma.vehicleInstallment.findMany({
        orderBy: { dueDate: 'asc' },
        include: { tractor: { select: { plate: true } }, trailer: { select: { plate: true } } },
      }),
      prisma.fuelLog.findMany({
        where: { isDraft: true },
        orderBy: { date: 'desc' },
        include: { truck: { select: { plate: true, currentOdometer: true } }, driver: { select: { name: true } } },
      }),
      prisma.driver.findMany({ select: { id: true, name: true } }),
    ]);
    return NextResponse.json(serialize({ tractors, trailers, history, installments, drafts, drivers }));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Não foi possível carregar a frota.' }, { status: 503 });
  }
}
