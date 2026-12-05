import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireAdmin } from '@/lib/auth';
import { fail } from '@/lib/apiError';
import { createSupabaseAdmin, RECEIPTS_BUCKET } from '@/lib/supabase/admin';

const Body = z.object({
  odometer: z.number().int().positive(),
  liters: z.number().positive(),
  totalAmount: z.number().positive(),
  gasStationName: z.string().trim().min(2).default('Posto Rodovia'),
});

/** Admin completa/valida um rascunho enviado pelo motorista (foto + hodômetro). */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const b = Body.parse(await req.json());
    const draft = await prisma.fuelLog.findUnique({ where: { id: params.id } });
    if (!draft || !draft.isDraft) return NextResponse.json({ error: 'Rascunho não encontrado.' }, { status: 404 });

    const row = await prisma.fuelLog.update({
      where: { id: params.id },
      data: {
        isDraft: false,
        odometer: b.odometer,
        liters: b.liters,
        totalAmount: b.totalAmount,
        pricePerLiter: Number((b.totalAmount / b.liters).toFixed(3)),
        gasStationName: b.gasStationName,
      },
    });
    await prisma.truck.updateMany({
      where: { id: row.truckId, currentOdometer: { lt: b.odometer } },
      data: { currentOdometer: b.odometer },
    });
    return NextResponse.json(serialize(row));
  } catch (e) {
    return fail(e);
  }
}

/** Descarta um rascunho inválido. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    await prisma.fuelLog.deleteMany({ where: { id: params.id, isDraft: true } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** URL assinada (5 min) da foto do cupom do rascunho, que fica em bucket privado. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const row = await prisma.fuelLog.findUnique({ where: { id: params.id }, select: { receiptPhotoUrl: true } });
    if (!row?.receiptPhotoUrl) return NextResponse.json({ url: null });
    const { data } = await createSupabaseAdmin().storage.from(RECEIPTS_BUCKET).createSignedUrl(row.receiptPhotoUrl, 300);
    return NextResponse.json({ url: data?.signedUrl ?? null });
  } catch (e) {
    return fail(e);
  }
}