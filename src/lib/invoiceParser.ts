export interface ParsedFuelInvoice {
  gasStationName: string;
  date: string;
  fuelType: 'DIESEL_S10' | 'DIESEL_S500';
  liters: number;
  pricePerLiter: number;
  totalFuelAmount: number;
  arlaLiters: number;
  arlaPricePerLiter: number;
  totalAmount: number;
  odometer: number | null;
  plate: string | null;
  confidence: number;
}

/** Converte número em formato brasileiro ("1.234,56" ou "5,989") ou internacional ("1234.56") para float */
export function parseBrNumber(raw?: string | number | null): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const cleaned = String(raw).trim().replace(/[^\d.,-]/g, '');
  if (!cleaned) return 0;

  // Caso tenha ponto e vírgula: ex "1.234,56" -> milhar com ponto, decimal com vírgula
  if (cleaned.includes('.') && cleaned.includes(',')) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return Number(cleaned.replace(/,/g, '')) || 0;
  }

  // Apenas vírgula: decimal brasileiro "520,45" ou "5,989"
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.')) || 0;
  }

  return Number(cleaned) || 0;
}

/** Extrai placa Mercosul ou antiga (ex.: MMO-0E20, LBQ2G04, ABC-1234) de um texto */
export function extractPlateFromText(text: string): string | null {
  const upper = text.toUpperCase();
  // Prioriza quando precedido da palavra PLACA / VEICULO
  const labeled = upper.match(/(?:PLACA|VE[IÍ]CULO|CAMINH[AÃ]O)\s*[:.-]?\s*([A-Z]{3}[-\s]?[0-9][A-Z0-9][0-9]{2})/);
  if (labeled?.[1]) {
    const raw = labeled[1].replace(/[\s-]/g, '');
    return `${raw.slice(0, 3)}-${raw.slice(3)}`;
  }
  const anyMatch = upper.match(/\b([A-Z]{3}-?[0-9][A-Z0-9][0-9]{2})\b/);
  if (anyMatch?.[1]) {
    const raw = anyMatch[1].replace('-', '');
    // Evita falsos positivos comuns como "NFE-0001" ou "DAN-0001"
    if (!['NFE', 'NFC', 'SAT', 'CPF', 'CEP', 'TEL', 'COD', 'QTD', 'UNN'].includes(raw.slice(0, 3))) {
      return `${raw.slice(0, 3)}-${raw.slice(3)}`;
    }
  }
  return null;
}

/** Extrai KM / Hodômetro de informações complementares ou corpo do cupom */
export function extractOdometerFromText(text: string): number | null {
  const upper = text.toUpperCase();
  const match = upper.match(/(?:HOD[OÔ]METRO|OD[OÔ]METRO|\bKM\b(?:\s*ATUAL)?)\s*[:.= -]?\s*(\d{2,3}(?:[.\s]\d{3})+|\d{4,7})\b/);
  if (match?.[1]) {
    const val = Number(match[1].replace(/[.\s]/g, ''));
    if (val >= 100 && val <= 3_000_000) return val;
  }
  return null;
}

function getTag(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  return re.exec(xml)?.[1]?.trim() ?? '';
}

function getAllTags(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push(m[1]);
  }
  return out;
}

/**
 * 1) Parser 100% exato para XML oficial de NF-e / NFC-e (SEFAZ)
 */
export function parseNfeXml(xmlText: string): ParsedFuelInvoice | null {
  if (!xmlText.includes('<infNFe') && !xmlText.includes('<NFe')) return null;

  const emitBlock = getTag(xmlText, 'emit');
  const gasStationName =
    getTag(emitBlock, 'xFant') || getTag(emitBlock, 'xNome') || 'Posto de Combustível';

  const ideBlock = getTag(xmlText, 'ide');
  const rawDate = getTag(ideBlock, 'dhEmi') || getTag(ideBlock, 'dEmi');
  const date = rawDate ? rawDate.slice(0, 16) : new Date().toISOString().slice(0, 16);

  const detBlocks = getAllTags(xmlText, 'det');
  let liters = 0;
  let totalFuelAmount = 0;
  let pricePerLiter = 0;
  let arlaLiters = 0;
  let arlaAmount = 0;
  let fuelType: 'DIESEL_S10' | 'DIESEL_S500' = 'DIESEL_S10';

  for (const det of detBlocks) {
    const prod = getTag(det, 'prod');
    const name = getTag(prod, 'xProd').toUpperCase();
    const cProdAnp = getTag(prod, 'cProdANP');
    const qCom = Number(getTag(prod, 'qCom')) || 0;
    const vUnCom = Number(getTag(prod, 'vUnCom')) || 0;
    const vProd = Number(getTag(prod, 'vProd')) || 0;

    if (name.includes('ARLA')) {
      arlaLiters += qCom;
      arlaAmount += vProd;
    } else if (
      name.includes('DIESEL') ||
      name.includes('S10') ||
      name.includes('S-10') ||
      name.includes('S500') ||
      name.includes('S-500') ||
      cProdAnp.startsWith('8201') ||
      detBlocks.length === 1
    ) {
      liters += qCom;
      totalFuelAmount += vProd;
      if (vUnCom > 0) pricePerLiter = vUnCom;
      if (name.includes('500')) fuelType = 'DIESEL_S500';
    }
  }

  const icmsTot = getTag(xmlText, 'ICMSTot');
  const vNF = Number(getTag(icmsTot, 'vNF')) || 0;
  const totalAmount = totalFuelAmount > 0 ? totalFuelAmount : vNF;
  if (liters > 0 && pricePerLiter <= 0 && totalAmount > 0) {
    pricePerLiter = Number((totalAmount / liters).toFixed(3));
  }

  const infCpl = getTag(xmlText, 'infCpl') + ' ' + getTag(xmlText, 'infAdFisco');
  const odometer = extractOdometerFromText(infCpl);
  const plate = extractPlateFromText(infCpl);

  return {
    gasStationName,
    date,
    fuelType,
    liters: Number(liters.toFixed(2)),
    pricePerLiter: Number(pricePerLiter.toFixed(3)),
    totalFuelAmount: Number(totalFuelAmount.toFixed(2)),
    arlaLiters: Number(arlaLiters.toFixed(2)),
    arlaPricePerLiter: arlaLiters > 0 ? Number((arlaAmount / arlaLiters).toFixed(3)) : 0,
    totalAmount: Number(totalAmount.toFixed(2)),
    odometer,
    plate,
    confidence: 0.99,
  };
}

/**
 * 2) Parser especializado em texto de NFC-e / Cupom Fiscal / DANFE brasileiro (via OCR ou PDF)
 */
export function parseBrazilianReceiptText(rawText: string): ParsedFuelInvoice {
  const cleanText = rawText.replace(/\r/g, '\n');
  const lines = cleanText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const upper = cleanText.toUpperCase();

  // 1. Nome do Posto
  let gasStationName = '';
  const stationLine = lines.find((l) =>
    /\b(AUTO\s*POSTO|POSTO|COMBUST[IÍ]VEIS|PETR[OÓ]LEO|REDE\s+|RODOIL|IPIRANGA|PETROBRAS|SHELL|BUFFON|SIM\s+REDE|GRAAL)\b/i.test(
      l
    )
  );
  if (stationLine) {
    gasStationName = stationLine.replace(/CNPJ.*$/i, '').trim().slice(0, 70);
  } else if (lines[0]) {
    gasStationName = lines[0].slice(0, 60);
  }

  // 2. Data de Emissão (DD/MM/YYYY + hora opcional)
  let date = new Date().toISOString().slice(0, 16);
  const dateRegex = /(\d{2})\/(\d{2})\/(20\d{2})(?:\s+(?:[ÀA]S\s+)?(\d{2}):(\d{2}))?/g;
  let dm: RegExpExecArray | null;
  while ((dm = dateRegex.exec(cleanText)) !== null) {
    const [, dd, mm, yyyy, hh, min] = dm;
    const mNum = Number(mm);
    const dNum = Number(dd);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      date = `${yyyy}-${mm}-${dd}T${hh ?? '12'}:${min ?? '00'}`;
      break;
    }
  }

  // 3. Tipo de Diesel
  const fuelType: 'DIESEL_S10' | 'DIESEL_S500' =
    /S[-\s]?500|BS[-\s]?500|DIESEL\s+COMUM/i.test(upper) ? 'DIESEL_S500' : 'DIESEL_S10';

  let liters = 0;
  let pricePerLiter = 0;
  let totalAmount = 0;

  // 4A. Padrão explícito de linha de item NFC-e: "250,450 L X 6,090 1.525,24" ou "Qtde.: 250,45 ... Vl. Unit.: 6,09 ... Vl. Total: 1.525,24"
  const itemMultiplyRe =
    /(\d{1,4}[.,]\d{1,4})\s*(?:L|LT|LTS|LITROS|UN)?\s*[xX*]\s*(?:R\$\s*)?(\d{1,2}[.,]\d{2,4})(?:\s*=?\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2}))?/;
  const mulMatch = cleanText.match(itemMultiplyRe);
  if (mulMatch) {
    const q = parseBrNumber(mulMatch[1]);
    const u = parseBrNumber(mulMatch[2]);
    const tot = mulMatch[3] ? parseBrNumber(mulMatch[3]) : Number((q * u).toFixed(2));
    if (q >= 2 && q <= 3000 && u >= 3 && u <= 15) {
      liters = Number(q.toFixed(2));
      pricePerLiter = Number(u.toFixed(3));
      totalAmount = Number(tot.toFixed(2));
    }
  }

  // 4B. Padrão rotulado NFC-e SEFAZ ("Qtde.: 150,000" / "Vl. Unit.: 6,150" / "Vl. Total 922,50")
  if (liters <= 0 || totalAmount <= 0) {
    const qtdMatch = upper.match(/QTD(?:E)?\.?\s*[:.]?\s*(\d{1,4}[.,]\d{1,4})/);
    const unitMatch = upper.match(/(?:VL?\.?\s*UNIT|PRE[CÇ]O\s*UNIT|UNIT[AÁ]RIO)\.?\s*[:.]?\s*(?:R\$\s*)?(\d{1,2}[.,]\d{2,4})/);
    if (qtdMatch && unitMatch) {
      const q = parseBrNumber(qtdMatch[1]);
      const u = parseBrNumber(unitMatch[1]);
      if (q >= 2 && q <= 3000 && u >= 3 && u <= 15) {
        liters = Number(q.toFixed(2));
        pricePerLiter = Number(u.toFixed(3));
        totalAmount = Number((q * u).toFixed(2));
      }
    }
  }

  // 4C. Busca Valor Total explícito no rodapé ("VALOR A PAGAR R$ 1.234,56" / "VALOR TOTAL R$ 1.234,56")
  const totalLabelRe =
    /(?:VALOR\s+A\s+PAGAR|VALOR\s+TOTAL(?:\s+DA\s+NOTA)?|TOTAL\s+DA\s+NOTA|TOTAL\s+R\$|VLR\.?\s*TOTAL)\s*[:.]?\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+,\d{2}|\d{2,5}[.,]\d{2})/gi;
  const candidateTotals: number[] = [];
  let tm: RegExpExecArray | null;
  while ((tm = totalLabelRe.exec(upper)) !== null) {
    const val = parseBrNumber(tm[1]);
    if (val >= 20 && val <= 30000) candidateTotals.push(val);
  }
  if (totalAmount <= 0 && candidateTotals.length > 0) {
    totalAmount = Math.max(...candidateTotals);
  }

  // 4D. Validação cruzada matemática: varre todos os números decimais do texto procurando (Litros × Preço/L ≈ Total)
  if (liters <= 0 || pricePerLiter <= 0 || totalAmount <= 0) {
    const allNums = Array.from(
      cleanText.matchAll(/\b(\d{1,3}(?:\.\d{3})+,\d{2,4}|\d{1,5}[.,]\d{2,4})\b/g)
    )
      .map((m) => parseBrNumber(m[1]))
      .filter((n) => n > 0);

    const prices = allNums.filter((n) => n >= 4.0 && n <= 11.5);
    const quantities = allNums.filter((n) => n >= 5 && n <= 2500);
    const totals = totalAmount > 0 ? [totalAmount] : allNums.filter((n) => n >= 30 && n <= 25000);

    let bestDiff = Infinity;
    for (const t of totals) {
      for (const p of prices) {
        for (const q of quantities) {
          if (Math.abs(q - t) < 0.01 || Math.abs(p - t) < 0.01) continue;
          const diff = Math.abs(q * p - t);
          if (diff <= 1.75 && diff < bestDiff) {
            bestDiff = diff;
            liters = Number(q.toFixed(2));
            pricePerLiter = Number(p.toFixed(3));
            totalAmount = Number(t.toFixed(2));
          }
        }
      }
    }
  }

  const odometer = extractOdometerFromText(cleanText);
  const plate = extractPlateFromText(cleanText);

  const foundCount =
    (totalAmount > 0 ? 1 : 0) + (liters > 0 ? 1 : 0) + (gasStationName ? 1 : 0);

  return {
    gasStationName: gasStationName || 'Posto Rodovia',
    date,
    fuelType,
    liters,
    pricePerLiter,
    totalFuelAmount: totalAmount,
    arlaLiters: 0,
    arlaPricePerLiter: 0,
    totalAmount,
    odometer,
    plate,
    confidence: foundCount >= 3 ? 0.88 : foundCount === 2 ? 0.72 : 0.4,
  };
}

/** Extrai texto legível de fluxos básicos de um PDF DANFE sem depender de binários nativos */
export function extractTextFromPdfBuffer(buf: Buffer): string {
  const latin = buf.toString('latin1');
  const chunks: string[] = [];
  // Texto entre parênteses em operadores Tj / TJ de PDFs DANFE gerados por sistemas de NF-e
  const tjMatches = latin.matchAll(/\(([^()\\]{2,200})\)/g);
  for (const m of tjMatches) {
    const s = m[1].replace(/[^\x20-\x7EÀ-ÿ]/g, ' ').trim();
    if (s.length >= 2) chunks.push(s);
  }
  return chunks.join(' ');
}
