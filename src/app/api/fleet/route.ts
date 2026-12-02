import { NextResponse } from 'next/server';
import { loadFleet } from '@/lib/crud';
import { requireAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    return NextResponse.json(await loadFleet());
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Não foi possível conectar ao banco de dados.' }, { status: 503 });
  }
}
