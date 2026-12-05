import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { CouplingSchema, setCoupling } from '@/lib/fleetSets';

/** Troca de engate / desengate rápido (Admin). */
export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const { tractorId, trailerId } = CouplingSchema.parse(await req.json());
    return NextResponse.json(await setCoupling(tractorId, trailerId));
  } catch (e) {
    return fail(e);
  }
}
