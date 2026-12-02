import { NextResponse } from 'next/server';
import { loadFleet } from '@/lib/crud';
import { computeDashboardMetrics } from '@/mock-data';
import { FreightTrip } from '@/types';
import { requireAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const fleet = await loadFleet();
    const metrics = computeDashboardMetrics({
      trucks: fleet.trucks,
      fuelLogs: fleet.fuelLogs,
      maintenanceLogs: fleet.maintenanceLogs,
      trips: (fleet.trips as FreightTrip[]).filter((t) => t.status !== 'CANCELADO'),
      travelExpenses: fleet.travelExpenses,
    });
    return NextResponse.json(metrics);
  } catch (error) {
    console.error('Error fetching dashboard metrics:', error);
    return NextResponse.json({ error: 'Erro ao calcular métricas do dashboard' }, { status: 500 });
  }
}
