import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { resolveGeminiApiKey } from '@/lib/aiConfig';

export const dynamic = 'force-dynamic';

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const gemini = await resolveGeminiApiKey();
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim().length > 10);

  return NextResponse.json({
    hasGeminiKey: Boolean(gemini.key),
    geminiSource: gemini.source,
    hasOpenAiKey: hasOpenAi,
    activeProvider: gemini.key ? 'gemini' : hasOpenAi ? 'openai' : 'local-ocr',
  });
}

const BodySchema = z.object({
  geminiApiKey: z.string().trim(),
});

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const { geminiApiKey } = BodySchema.parse(await req.json());
    if (!geminiApiKey) {
      await prisma.appSetting.deleteMany({ where: { key: 'GEMINI_API_KEY' } });
      return NextResponse.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
    }
    if (geminiApiKey.length < 20) {
      return NextResponse.json({ error: 'Chave de API inválida (muito curta).' }, { status: 400 });
    }
    await prisma.appSetting.upsert({
      where: { key: 'GEMINI_API_KEY' },
      create: { key: 'GEMINI_API_KEY', value: geminiApiKey },
      update: { value: geminiApiKey },
    });
    return NextResponse.json({ ok: true, hasGeminiKey: true, activeProvider: 'gemini' });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Erro ao salvar chave de IA.' }, { status: 400 });
  }
}
