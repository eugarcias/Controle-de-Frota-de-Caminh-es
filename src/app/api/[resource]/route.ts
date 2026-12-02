import { NextResponse } from 'next/server';
import { clearAllTravelExpenses, createResource, listResource } from '@/lib/crud';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { resource: string } }) {
  return listResource(params.resource);
}

export async function POST(req: Request, { params }: { params: { resource: string } }) {
  return createResource(params.resource, req);
}

export async function DELETE(_req: Request, { params }: { params: { resource: string } }) {
  if (params.resource === 'travel-expenses') {
    return clearAllTravelExpenses();
  }
  return NextResponse.json({ error: 'Operação não permitida para este recurso.' }, { status: 405 });
}
