import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { TrailerSchema } from '@/lib/fleetSets';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const data = TrailerSchema.partial().parse(await req.json());
    const row = await prisma.trailer.update({ where: { id: params.id }, data });
    return NextResponse.json(serialize(row));
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const attached = await prisma.truck.findFirst({ where: { currentTrailerId: params.id } });
    if (attached)
      return NextResponse.json({ error: `Desengate a carroceria do cavalo ${attached.plate} antes de excluir.` }, { status: 409 });
    await prisma.trailer.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
