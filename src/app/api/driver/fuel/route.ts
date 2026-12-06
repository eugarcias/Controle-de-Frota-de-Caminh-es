import { NextResponse } from 'next/server';
import { z, ZodError } from 'zod';
import { prisma } from '@/lib/prisma';
import { serialize } from '@/lib/serialize';
import { requireDriver, allowedTruckIds } from '@/lib/auth';

const Body = z.object({
  id: z.string().uuid().optional(),
  truckId: z.string().uuid(),
  date: z.string().min(8),
  odometer: z.number().int().positive(),
  liters: z.number().positive().optional(),
  totalAmount: z.number().positive().optional(),
  pricePerLiter: z.number().positive().optional(),
  /** Rascunho: só foto do cupom + hodômetro; o Admin completa depois. */
  draft: z.boolean().default(false),
  gasStationName: z.string().trim().min(2).default('Posto Rodovia'),
  fuelType: z.enum(['DIESEL_S10', 'DIESEL_S500']).default('DIESEL_S10'),
  arlaLiters: z.number().nonnegative().default(0),
  arlaAmount: z.number().nonnegative().default(0),
  receiptPhotoUrl: z.string().optional().nullable(),
});

export async function POST(req: Request) {
  const guard = await requireDriver();
  if (!guard.ok) return guard.response;
  const { profile } = guard;

  try {
    const body = Body.parse(await req.json());
    if (!body.draft && !body.totalAmount)
      return NextResponse.json({ error: 'Informe o valor total do abastecimento.' }, { status: 400 });
    if (body.draft && !body.receiptPhotoUrl && !body.totalAmount)
      return NextResponse.json({ error: 'No rascunho, envie ao menos a foto do cupom.' }, { status: 400 });

    if (!(await allowedTruckIds(profile)).includes(body.truckId))
      return NextResponse.json({ error: 'Este caminhão não está liberado para você.' }, { status: 403 });

    // 1. Proteção contra duplicidade por ID (reenvio de fila offline ou clique duplo)
    if (body.id) {
      const existingById = await prisma.fuelLog.findUnique({ where: { id: body.id } });
      if (existingById) {
        return NextResponse.json(serialize({ ...existingById, deduplicated: true }), { status: 200 });
      }
    }

    // Trava de sanidade: hodômetro nunca pode ser menor que o último registrado
    const truckRow = await prisma.truck.findUnique({ where: { id: body.truckId }, select: { currentOdometer: true } });
    if (truckRow && truckRow.currentOdometer > 0 && body.odometer < truckRow.currentOdometer)
      return NextResponse.json(
        { error: `Hodômetro menor que o último registrado (${truckRow.currentOdometer.toLocaleString('pt-BR')} km).` },
        { status: 400 }
      );

    // 2. Proteção inteligente contra duplicidade de conteúdo
    const parsedDate = new Date(body.date);
    const windowStart = new Date(parsedDate.getTime() - 30 * 60 * 1000);
    const windowEnd = new Date(parsedDate.getTime() + 30 * 60 * 1000);

    const existingDuplicate = await prisma.fuelLog.findFirst({
      where: {
        truckId: body.truckId,
        isDraft: body.draft,
        OR: [
          { odometer: body.odometer },
          ...(body.totalAmount
            ? [{ totalAmount: body.totalAmount, date: { gte: windowStart, lte: windowEnd } }]
            : []),
        ],
      },
    });

    if (existingDuplicate) {
      return NextResponse.json(serialize({ ...existingDuplicate, deduplicated: true }), { status: 200 });
    }

    const totalAmount = body.totalAmount ?? 0;
    let liters = body.liters ?? 0;
    let pricePerLiter = body.pricePerLiter ?? 0;

    // Se o motorista informou apenas Valor Total + Hodômetro + Foto, calcula litros pela média do diesel
    if (!body.draft && totalAmount > 0 && liters <= 0) {
      if (pricePerLiter <= 0) {
        const lastLog = await prisma.fuelLog.findFirst({
          where: { isDraft: false, pricePerLiter: { gte: 3, lte: 15 } },
          orderBy: { date: 'desc' },
          select: { pricePerLiter: true },
        });
        pricePerLiter = lastLog?.pricePerLiter ? Number(lastLog.pricePerLiter) : 6.1;
      }
      liters = Number((totalAmount / pricePerLiter).toFixed(2));
    } else if (liters > 0 && pricePerLiter <= 0 && totalAmount > 0) {
      pricePerLiter = Number((totalAmount / liters).toFixed(3));
    }

    const row = await prisma.fuelLog.create({
      data: {
        ...(body.id ? { id: body.id } : {}),
        truckId: body.truckId,
        driverId: profile.driverId,
        date: parsedDate,
        odometer: body.odometer,
        fuelType: body.fuelType,
        liters,
        pricePerLiter: Number(pricePerLiter.toFixed(3)),
        totalAmount,
        isDraft: body.draft,
        arlaLiters: body.arlaLiters,
        arlaAmount: body.arlaAmount,
        gasStationName: body.gasStationName,
        receiptPhotoUrl: body.receiptPhotoUrl ?? null,
      },
    });

    // Atualiza o hodômetro do caminhão e memoriza como último caminhão usado pelo motorista
    await Promise.all([
      body.draft
        ? Promise.resolve()
        : prisma.truck.updateMany({
            where: { id: body.truckId, currentOdometer: { lt: body.odometer } },
            data: { currentOdometer: body.odometer },
          }),
      prisma.userProfile
        .update({
          where: { id: profile.id },
          data: { truckId: body.truckId },
        })
        .catch(() => {}),
    ]);

    return NextResponse.json(serialize(row), { status: 201 });
  } catch (e) {
    if (e instanceof ZodError)
      return NextResponse.json({ error: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: 'Erro ao registrar abastecimento.' }, { status: 500 });
  }
}
