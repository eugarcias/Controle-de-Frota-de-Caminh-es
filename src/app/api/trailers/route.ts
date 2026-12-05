import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { TrailerSchema } from '@/lib/fleetSets';

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const data = TrailerSchema.parse(await req.json());
    const row = await prisma.trailer.create({ data });
    return NextResponse.json(serialize(row), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
