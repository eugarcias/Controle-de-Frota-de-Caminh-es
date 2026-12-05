import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

/** Resposta de erro padronizada para as rotas de conjuntos/financiamentos. */
export function fail(e: unknown) {
  if (e instanceof ZodError)
    return NextResponse.json({ error: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, { status: 400 });
  const msg = e instanceof Error ? e.message : 'Erro inesperado.';
  const code = (e as { code?: string })?.code;
  if (code === 'P2002') return NextResponse.json({ error: 'Já existe um registro com essa placa.' }, { status: 409 });
  console.error(e);
  return NextResponse.json({ error: msg }, { status: 500 });
}
