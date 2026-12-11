import { prisma } from '@/lib/prisma';

export async function resolveGeminiApiKey(): Promise<{ key: string | null; source: 'env' | 'database' | 'none' }> {
  const envKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (envKey && envKey.trim().length > 10) {
    return { key: envKey.trim(), source: 'env' };
  }
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: 'GEMINI_API_KEY' } });
    if (row?.value && row.value.trim().length > 10) {
      return { key: row.value.trim(), source: 'database' };
    }
  } catch {
    /* ignore */
  }
  return { key: null, source: 'none' };
}
