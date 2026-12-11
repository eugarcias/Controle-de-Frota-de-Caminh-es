import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { resolveGeminiApiKey } from '@/lib/aiConfig';
import {
  ParsedFuelInvoice,
  extractTextFromPdfBuffer,
  parseBrazilianReceiptText,
  parseBrNumber,
  parseNfeXml,
} from '@/lib/invoiceParser';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface OcrResponse extends ParsedFuelInvoice {
  source: 'xml-nfe' | 'gemini' | 'openai' | 'pdf-parser' | 'ocr-local';
  needsLocalOcr?: boolean;
  message?: string;
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    gasStationName: {
      type: 'string',
      description: 'Nome fantasia ou razão social do posto de combustível emissor da nota.',
    },
    date: {
      type: 'string',
      description: 'Data e hora da emissão da nota no formato YYYY-MM-DDTHH:mm ou YYYY-MM-DD.',
    },
    fuelType: {
      type: 'string',
      enum: ['DIESEL_S10', 'DIESEL_S500'],
      description: 'Tipo de óleo diesel (DIESEL_S10 ou DIESEL_S500).',
    },
    liters: {
      type: 'number',
      description: 'Quantidade total de LITROS de óleo diesel abastecidos (não somar litros de Arla 32 aqui).',
    },
    pricePerLiter: {
      type: 'number',
      description: 'Preço unitário por litro do óleo diesel em R$ (ex: 6.09).',
    },
    totalFuelAmount: {
      type: 'number',
      description: 'Valor total em R$ referente ao óleo diesel.',
    },
    arlaLiters: {
      type: 'number',
      description: 'Litros de Arla 32, caso conste separadamente na nota (0 se não houver).',
    },
    arlaPricePerLiter: {
      type: 'number',
      description: 'Preço unitário do Arla 32, caso conste (0 se não houver).',
    },
    totalAmount: {
      type: 'number',
      description: 'Valor total do abastecimento de diesel em R$ (ou valor total a pagar da nota de diesel).',
    },
    odometer: {
      type: ['number', 'null'],
      description: 'Quilometragem / Hodômetro / KM do veículo se constar na nota ou informações complementares, senão null.',
    },
    plate: {
      type: ['string', 'null'],
      description: 'Placa do caminhão/veículo (ex: MMO-0E20 ou ABC-1234) se constar na nota ou informações complementares, senão null.',
    },
    confidence: {
      type: 'number',
      description: 'Grau de confiança da leitura de 0 a 1.',
    },
  },
  required: [
    'gasStationName',
    'date',
    'fuelType',
    'liters',
    'pricePerLiter',
    'totalFuelAmount',
    'totalAmount',
    'confidence',
  ],
};

const PROMPT_BR_FUEL = `Você é um especialista contábil em leitura de Notas Fiscais Eletrônicas brasileiras (DANFE, NF-e, NFC-e e Cupom Fiscal de Posto de Combustível).
Analise cuidadosamente a imagem/documento anexado e extraia os dados REAIS da nota:
1. Atenção à formatação numérica brasileira: ponto separa milhar e vírgula separa decimais (ex.: "1.524,80" = 1524.80; "250,000" = 250; "6,099" = 6.099).
2. Identifique os itens de ÓLEO DIESEL (Diesel B S10, Diesel S-10, Diesel S500, etc.). Some a quantidade em litros ("Qtde" / "Qtd") e o valor total do diesel. Se houver ARLA 32 na mesma nota, coloque o Arla nos campos arlaLiters/arlaPricePerLiter e mantenha liters/totalFuelAmount apenas para o Diesel.
3. Confira matematicamente: liters * pricePerLiter deve ser aproximadamente igual a totalFuelAmount.
4. Procure nas "Informações Complementares" / "Observações" / rodapé por PLACA do caminhão (formato ABC-1234 ou ABC1D23) e KM / HODÔMETRO / ODÔMETRO. Se não existir na nota, retorne null nesses dois campos.
5. Extraia a data real de emissão da nota (formato YYYY-MM-DDTHH:mm ou YYYY-MM-DD).`;

function sanitizeExtracted(raw: Record<string, unknown>): ParsedFuelInvoice {
  let liters = parseBrNumber(raw.liters as string | number);
  let pricePerLiter = parseBrNumber(raw.pricePerLiter as string | number);
  const totalFuel = parseBrNumber(raw.totalFuelAmount as string | number);
  let totalAmount = totalFuel > 0 ? totalFuel : parseBrNumber(raw.totalAmount as string | number);

  if (totalAmount <= 0 && liters > 0 && pricePerLiter > 0) {
    totalAmount = Number((liters * pricePerLiter).toFixed(2));
  } else if (liters <= 0 && totalAmount > 0 && pricePerLiter > 0) {
    liters = Number((totalAmount / pricePerLiter).toFixed(2));
  } else if (pricePerLiter <= 0 && totalAmount > 0 && liters > 0) {
    pricePerLiter = Number((totalAmount / liters).toFixed(3));
  }

  const rawDate = String(raw.date || '').trim();
  let date = new Date().toISOString().slice(0, 16);
  if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
    date = rawDate.length >= 16 ? rawDate.slice(0, 16) : `${rawDate.slice(0, 10)}T12:00`;
  } else if (/^\d{2}\/\d{2}\/\d{4}/.test(rawDate)) {
    const [dd, mm, yyyy] = rawDate.slice(0, 10).split('/');
    date = `${yyyy}-${mm}-${dd}T12:00`;
  }

  const odoNum = raw.odometer !== null && raw.odometer !== undefined ? parseBrNumber(raw.odometer as string | number) : 0;
  const rawPlate = typeof raw.plate === 'string' ? raw.plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  const plate =
    rawPlate.length === 7 ? `${rawPlate.slice(0, 3)}-${rawPlate.slice(3)}` : null;

  return {
    gasStationName: String(raw.gasStationName || 'Posto de Combustível').trim() || 'Posto de Combustível',
    date,
    fuelType: raw.fuelType === 'DIESEL_S500' ? 'DIESEL_S500' : 'DIESEL_S10',
    liters: Number(liters.toFixed(2)),
    pricePerLiter: Number(pricePerLiter.toFixed(3)),
    totalFuelAmount: Number(totalAmount.toFixed(2)),
    arlaLiters: Number(parseBrNumber(raw.arlaLiters as string | number).toFixed(2)),
    arlaPricePerLiter: Number(parseBrNumber(raw.arlaPricePerLiter as string | number).toFixed(3)),
    totalAmount: Number(totalAmount.toFixed(2)),
    odometer: odoNum >= 100 ? Math.round(odoNum) : null,
    plate,
    confidence: Number(raw.confidence) > 0 ? Number(raw.confidence) : 0.95,
  };
}

export async function POST(req: Request) {
  try {
    let base64Data = '';
    let mimeType = 'image/jpeg';
    let fileName = '';
    let rawBuffer: Buffer | null = null;
    let rawOcrText = '';

    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 });
      }
      fileName = (file.name || '').toLowerCase();
      mimeType = file.type || (fileName.endsWith('.pdf') ? 'application/pdf' : fileName.endsWith('.xml') ? 'application/xml' : 'image/jpeg');
      const arrayBuffer = await file.arrayBuffer();
      rawBuffer = Buffer.from(arrayBuffer);
      base64Data = rawBuffer.toString('base64');
    } else {
      const json = await req.json();
      if (json.rawOcrText && typeof json.rawOcrText === 'string') {
        rawOcrText = json.rawOcrText;
      }
      base64Data = json.imageBase64 || '';
      mimeType = json.mimeType || 'image/jpeg';
      if (base64Data) {
        rawBuffer = Buffer.from(base64Data, 'base64');
      }
    }

    // Caso o navegador tenha enviado o texto extraído pelo OCR local (Tesseract WebAssembly)
    if (rawOcrText.trim().length > 5) {
      const parsed = parseBrazilianReceiptText(rawOcrText);
      const out: OcrResponse = {
        ...parsed,
        source: 'ocr-local',
        message:
          parsed.totalAmount > 0
            ? 'Dados extraídos do recibo via OCR local. Confira os campos abaixo antes de confirmar.'
            : 'Leitura parcial via OCR local — para leitura automática com IA Vision em fotos difíceis, ative a chave Gemini no botão acima.',
      };
      return NextResponse.json(out);
    }

    if (!base64Data || !rawBuffer) {
      return NextResponse.json({ error: 'Arquivo da nota fiscal não fornecido.' }, { status: 400 });
    }

    // 1. Se for XML de NF-e / NFC-e: extração 100% determinística e exata!
    const isXml =
      mimeType.includes('xml') ||
      fileName.endsWith('.xml') ||
      rawBuffer.slice(0, 120).toString('utf8').includes('<?xml') ||
      rawBuffer.slice(0, 200).toString('utf8').includes('<nfeProc');

    if (isXml) {
      const xmlParsed = parseNfeXml(rawBuffer.toString('utf8'));
      if (xmlParsed) {
        const out: OcrResponse = {
          ...xmlParsed,
          source: 'xml-nfe',
          message: 'XML da NF-e lido com 100% de precisão!',
        };
        return NextResponse.json(out);
      }
    }

    const isPdf = mimeType === 'application/pdf' || fileName.endsWith('.pdf');

    // 2. Google Gemini Vision / Document AI via Interactions API oficial (@google/genai)
    // Prioriza gemini-3.5-flash-lite (alta cota no plano gratuito e resposta rápida) com fallback automático.
    const geminiKeyInfo = await resolveGeminiApiKey();
    if (geminiKeyInfo.key) {
      const ai = new GoogleGenAI({ apiKey: geminiKeyInfo.key });
      const mediaBlock = isPdf
        ? ({ type: 'document', data: base64Data, mime_type: 'application/pdf' } as const)
        : ({
            type: 'image',
            data: base64Data,
            mime_type: (mimeType.startsWith('image/') ? mimeType : 'image/jpeg') as
              | 'image/jpeg'
              | 'image/png'
              | 'image/webp',
          } as const);

      const candidateModels = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-argon'];
      for (const model of candidateModels) {
        try {
          const interaction = await ai.interactions.create({
            model,
            store: false,
            input: [{ type: 'text', text: PROMPT_BR_FUEL }, mediaBlock],
            response_format: EXTRACTION_SCHEMA,
          });

          const outputText = interaction.output_text;
          if (outputText) {
            const jsonText = outputText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
            const parsedRaw = JSON.parse(jsonText) as Record<string, unknown>;
            const clean = sanitizeExtracted(parsedRaw);
            if (clean.totalAmount > 0 || clean.liters > 0) {
              const out: OcrResponse = {
                ...clean,
                source: 'gemini',
                message: `Nota fiscal lida com sucesso via Gemini Vision IA (${clean.liters.toLocaleString('pt-BR')} L • R$ ${clean.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})!`,
              };
              return NextResponse.json(out);
            }
          }
        } catch (geminiErr) {
          console.error(`Erro na leitura Gemini (${model}), tentando próximo modelo:`, geminiErr);
        }
      }
    }

    // 3. OpenAI GPT-4o-mini Vision (caso OPENAI_API_KEY esteja configurada e não seja PDF)
    const openAiApiKey = process.env.OPENAI_API_KEY;
    if (openAiApiKey && !isPdf) {
      try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openAiApiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'system',
                content: `${PROMPT_BR_FUEL}\nRetorne JSON estrito com: gasStationName, date, fuelType ("DIESEL_S10" ou "DIESEL_S500"), liters, pricePerLiter, totalFuelAmount, arlaLiters, arlaPricePerLiter, totalAmount, odometer (number ou null), plate (string ou null), confidence.`,
              },
              {
                role: 'user',
                content: [
                  { type: 'text', text: 'Extraia os dados reais desta nota fiscal de abastecimento.' },
                  {
                    type: 'image_url',
                    image_url: { url: `data:${mimeType};base64,${base64Data}` },
                  },
                ],
              },
            ],
          }),
        });

        if (response.ok) {
          const resData = await response.json();
          const content = resData.choices?.[0]?.message?.content;
          if (content) {
            const clean = sanitizeExtracted(JSON.parse(content));
            const out: OcrResponse = {
              ...clean,
              source: 'openai',
              message: 'Nota fiscal lida com sucesso via OpenAI Vision!',
            };
            return NextResponse.json(out);
          }
        }
      } catch (openAiErr) {
        console.error('Erro OpenAI Vision:', openAiErr);
      }
    }

    // 4. Se for PDF e não houver chave de IA configurada: extrai o texto interno do DANFE
    if (isPdf) {
      const pdfText = extractTextFromPdfBuffer(rawBuffer);
      const parsed = parseBrazilianReceiptText(pdfText);
      const out: OcrResponse = {
        ...parsed,
        source: 'pdf-parser',
        message:
          parsed.totalAmount > 0
            ? 'Dados extraídos diretamente do PDF da Nota Fiscal!'
            : 'PDF anexado — configure a chave gratuita Gemini IA no botão acima para leitura visual completa de PDFs escaneados.',
      };
      return NextResponse.json(out);
    }

    // 5. Imagem sem chave de IA na nuvem -> sinaliza ao navegador para executar OCR local real (nunca retorna valores falsos!)
    return NextResponse.json({
      needsLocalOcr: true,
      source: 'ocr-local',
    });
  } catch (error: any) {
    console.error('Erro na rota /api/ocr-fuel:', error);
    return NextResponse.json(
      { error: error?.message || 'Falha ao processar nota fiscal.' },
      { status: 500 }
    );
  }
}
