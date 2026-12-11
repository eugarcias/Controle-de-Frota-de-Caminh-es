'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Fuel,
  CheckCircle,
  AlertTriangle,
  Check,
  Camera,
  UploadCloud,
  Loader2,
  Sparkles,
  FileText,
  X,
  Trash2,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { Truck, Driver, FuelLog, MonthlyFuelPerformance } from '@/types';
import { calculateMonthlyFuelPerformance } from '@/lib/calc';
import { formatBRL, formatDate, Modal, Field, inputCls, primaryBtn, secondaryBtn } from '@/components/ui';
import { useDieselParams, calcLitersByAvgPrice } from '@/lib/dieselParams';

interface QuickEntryViewProps {
  trucks: Truck[];
  drivers: Driver[];
  fuelLogs: FuelLog[];
  onSubmitLog: (newLog: FuelLog) => Promise<unknown>;
  onRemoveLog?: (id: string) => Promise<boolean>;
}

interface AiConfigStatus {
  hasGeminiKey: boolean;
  geminiSource: 'env' | 'database' | 'none';
  hasOpenAiKey: boolean;
  activeProvider: 'gemini' | 'openai' | 'local-ocr';
}

function nowLocalDateTime(): string {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

export const QuickEntryView: React.FC<QuickEntryViewProps> = ({
  trucks,
  drivers,
  fuelLogs,
  onSubmitLog,
  onRemoveLog,
}) => {
  const { params: dieselParams } = useDieselParams();
  const [truckId, setTruckId] = useState(trucks[0]?.id || '');
  const [driverId, setDriverId] = useState(() => {
    const firstTruck = trucks[0];
    const fixed = firstTruck ? drivers.find((d) => d.truckId === firstTruck.id) : null;
    return fixed?.id || drivers[0]?.id || '';
  });
  const [odometer, setOdometer] = useState<number>(trucks[0]?.currentOdometer || 0);
  const [liters, setLiters] = useState<number>(100);
  const [totalAmount, setTotalAmount] = useState<number>(610);
  const [gasStationName, setGasStationName] = useState<string>('Posto Rodovia');
  const [logDateTime, setLogDateTime] = useState<string>(nowLocalDateTime);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Status da IA & Modal de Chave Gemini
  const [aiStatus, setAiStatus] = useState<AiConfigStatus | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const loadAiStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/ai-config', { cache: 'no-store' });
      if (res.ok) setAiStatus(await res.json());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadAiStatus();
  }, [loadAiStatus]);

  useEffect(() => {
    if (!truckId && trucks[0]) {
      setTruckId(trucks[0].id);
      setOdometer(trucks[0].currentOdometer || 0);
      const fixed = drivers.find((d) => d.truckId === trucks[0].id);
      if (fixed) setDriverId(fixed.id);
    }
  }, [trucks, drivers, truckId]);

  useEffect(() => {
    if (!driverId && drivers[0]) {
      setDriverId(drivers[0].id);
    }
  }, [drivers, driverId]);

  // Estados do OCR com IA
  const [ocrLoading, setOcrLoading] = useState<boolean>(false);
  const [ocrStatusStep, setOcrStatusStep] = useState<string>('Analisando nota fiscal...');
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [ocrSuccessMsg, setOcrSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    monthlyPerf?: MonthlyFuelPerformance;
  } | null>(null);

  // Seleciona caminhão -> puxa hodômetro real e já seleciona o motorista fixo dele
  const handleTruckChange = (id: string) => {
    setTruckId(id);
    const selected = trucks.find((t) => t.id === id);
    if (selected) {
      setOdometer(selected.currentOdometer || 0);
    }
    const fixedDriver = drivers.find((d) => d.truckId === id);
    if (fixedDriver) {
      setDriverId(fixedDriver.id);
    }
  };

  // Seleciona motorista -> já seleciona o caminhão fixo dele
  const handleDriverChange = (id: string) => {
    setDriverId(id);
    const drv = drivers.find((d) => d.id === id);
    if (drv?.truckId) {
      const trk = trucks.find((t) => t.id === drv.truckId);
      if (trk) {
        setTruckId(trk.id);
        setOdometer(trk.currentOdometer || 0);
      }
    }
  };

  const pricePerLiter = liters > 0 ? Number((totalAmount / liters).toFixed(3)) : 0;

  const applyExtractedInvoice = (data: Record<string, any>) => {
    if (data.gasStationName) setGasStationName(String(data.gasStationName));

    // Se a nota fiscal trouxe a Placa do caminhão, já seleciona o caminhão e o motorista fixo!
    if (data.plate) {
      const norm = (s: string) => s.replace(/[^A-Z0-9]/gi, '').toUpperCase();
      const target = norm(String(data.plate));
      const matchedTruck = trucks.find((t) => norm(t.plate) === target);
      if (matchedTruck) {
        setTruckId(matchedTruck.id);
        setOdometer(matchedTruck.currentOdometer || 0);
        const fixedDrv = drivers.find((d) => d.truckId === matchedTruck.id);
        if (fixedDrv) setDriverId(fixedDrv.id);
      }
    }

    const parsedTotal = Number(data.totalAmount) || 0;
    const parsedLiters = Number(data.liters) || 0;
    const parsedPrice = Number(data.pricePerLiter) || 0;

    if (parsedTotal > 0) {
      setTotalAmount(Number(parsedTotal.toFixed(2)));
    } else if (parsedLiters > 0 && parsedPrice > 0) {
      setTotalAmount(Number((parsedLiters * parsedPrice).toFixed(2)));
    }

    if (parsedLiters > 0) {
      setLiters(Number(parsedLiters.toFixed(2)));
    } else if (parsedTotal > 0 && dieselParams.avgPricePerLiter > 0) {
      setLiters(calcLitersByAvgPrice(parsedTotal, dieselParams.avgPricePerLiter));
    }

    if (data.date) {
      const dStr = String(data.date);
      setLogDateTime(dStr.length >= 16 ? dStr.slice(0, 16) : `${dStr.slice(0, 10)}T12:00`);
    }

    if (data.odometer && Number(data.odometer) > 0) {
      setOdometer(Number(data.odometer));
    }

    const providerLabel =
      data.source === 'xml-nfe'
        ? 'XML NF-e'
        : data.source === 'gemini'
          ? 'Gemini Vision IA'
          : data.source === 'openai'
            ? 'OpenAI Vision'
            : data.source === 'pdf-parser'
              ? 'Leitor DANFE PDF'
              : 'OCR Local';

    setOcrSuccessMsg(
      data.message || `Nota fiscal processada via ${providerLabel}! Confira os campos preenchidos.`
    );
  };

  // Handler de upload e leitura real de Nota Fiscal (Foto, PDF DANFE ou XML NF-e)
  const handleFileUpload = async (file: File) => {
    if (!file) return;

    setOcrLoading(true);
    setOcrStatusStep('Lendo dados da nota fiscal...');
    setOcrSuccessMsg(null);
    setFeedback(null);
    setAttachedFileName(file.name);

    try {
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => {
          setReceiptImage(e.target?.result as string);
        };
        reader.readAsDataURL(file);
      } else {
        setReceiptImage(null);
      }

      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/ocr-fuel', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Falha ao processar a nota fiscal.');
      }

      let data = await res.json();

      // Se nenhuma chave de IA em nuvem estiver configurada e for uma foto, roda OCR real em Português no navegador!
      if (data.needsLocalOcr && file.type.startsWith('image/')) {
        setOcrStatusStep('Executando reconhecimento óptico (OCR em Português) na imagem...');
        const Tesseract = await import('tesseract.js');
        const ocrResult = await Tesseract.recognize(file, 'por');
        const extractedText = ocrResult?.data?.text || '';

        const parseRes = await fetch('/api/ocr-fuel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rawOcrText: extractedText }),
        });
        if (parseRes.ok) {
          data = await parseRes.json();
        }
      }

      if (!data.totalAmount && !data.liters) {
        setFeedback({
          type: 'error',
          message:
            'Não foi possível identificar os valores automaticamente nesta imagem. Dica: ative a chave gratuita Gemini Vision IA no botão "Configurar IA" acima ou envie o PDF/XML da nota!',
        });
      } else {
        applyExtractedInvoice(data);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Erro ao analisar o arquivo da nota fiscal.',
      });
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKey(true);
    try {
      const res = await fetch('/api/admin/ai-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: apiKeyInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Não foi possível salvar a chave.');
      setApiKeyInput('');
      setAiModalOpen(false);
      await loadAiStatus();
      setOcrSuccessMsg('Chave Gemini Vision IA ativada com sucesso! Agora basta anexar fotos ou PDFs de notas fiscais.');
    } catch (err: any) {
      alert(err.message || 'Erro ao salvar chave.');
    } finally {
      setSavingKey(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const isoDate = logDateTime
        ? new Date(logDateTime).toISOString()
        : new Date().toISOString();

      const safePhoto =
        receiptImage && receiptImage.length < 350_000 ? receiptImage : null;

      const payload = {
        truckId,
        driverId,
        date: isoDate,
        odometer: Number(odometer),
        fuelType: 'DIESEL_S10' as const,
        liters: Number(liters),
        pricePerLiter: pricePerLiter > 0 ? pricePerLiter : 1,
        totalAmount: Number(totalAmount),
        arlaLiters: 0,
        arlaAmount: 0,
        gasStationName: gasStationName.trim() || 'Posto Rodovia',
        receiptPhotoUrl: safePhoto,
      };

      const newLog: FuelLog = {
        id: crypto.randomUUID(),
        ...payload,
        createdAt: new Date().toISOString(),
      };

      const d = new Date(isoDate);
      const history = [...fuelLogs.filter((l) => l.truckId === truckId), newLog];
      const monthlyPerf = calculateMonthlyFuelPerformance(
        history,
        truckId,
        d.getUTCMonth() + 1,
        d.getUTCFullYear()
      );

      const saved = await onSubmitLog(newLog);
      if (!saved) {
        throw new Error(
          'Não foi possível salvar o abastecimento no banco. Veja o aviso no topo da página.'
        );
      }

      setFeedback({
        type: 'success',
        message: 'Abastecimento registrado com sucesso!',
        monthlyPerf,
      });
      setReceiptImage(null);
      setAttachedFileName(null);
      setOcrSuccessMsg(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Falha na comunicação com o servidor',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl text-white shadow-md ring-1 ring-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-500/20 text-emerald-400 rounded-xl">
              <Fuel className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Lançamento de Abastecimento (IA)</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Envie a Foto do Cupom Fiscal, o PDF (DANFE) ou o XML da NF-e para preenchimento automático real.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className={`self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-2 rounded-xl border transition ${
              aiStatus?.activeProvider === 'gemini' || aiStatus?.activeProvider === 'openai'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
            }`}
          >
            {aiStatus?.activeProvider === 'gemini' || aiStatus?.activeProvider === 'openai' ? (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>IA Vision Ativa ({aiStatus.activeProvider === 'gemini' ? 'Gemini' : 'OpenAI'})</span>
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4 text-amber-400" />
                <span>Ativar IA Gemini Vision</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Upload de Nota Fiscal / Cupom + Leitura Inteligente */}
      <div className="bg-white dark:bg-[#111926] p-5 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Leitura Automática de Nota Fiscal / Cupom
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Aceita Foto (JPG/PNG), PDF (DANFE) e XML (NF-e)
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,.pdf,text/xml,application/xml,.xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFileUpload(f);
            e.target.value = '';
          }}
        />

        {!receiptImage && !attachedFileName ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/60 dark:bg-[#0b111a]/60 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 p-6 rounded-2xl text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 group"
          >
            {ocrLoading ? (
              <div className="py-4 flex flex-col items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <Loader2 className="w-8 h-8 animate-spin" />
                <span className="text-sm font-semibold">{ocrStatusStep}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Extraindo posto, litros, valor total, data e placa/KM
                </span>
              </div>
            ) : (
              <>
                <div className="p-3 bg-white dark:bg-[#111926] rounded-full shadow-sm text-emerald-500 group-hover:scale-110 transition-transform">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  Clique para enviar Foto, PDF da Nota Fiscal ou XML
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                  Extrai automaticamente Posto, Data, Litros, Valor Total (R$), Placa do Caminhão e Hodômetro.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-3 bg-slate-50 dark:bg-[#0b111a] rounded-xl ring-1 ring-slate-200 dark:ring-slate-800">
            <div className="flex items-center gap-3 w-full sm:w-auto min-w-0">
              {receiptImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={receiptImage}
                  alt="Recibo"
                  className="w-16 h-16 object-cover rounded-lg ring-1 ring-slate-300 dark:ring-slate-700 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
                  <FileText className="w-6 h-6" />
                </div>
              )}
              <div className="text-xs space-y-0.5 min-w-0">
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                  {ocrLoading ? (
                    <Loader2 className="w-3.5 h-3.5 text-emerald-500 animate-spin shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  )}
                  <span className="truncate">{attachedFileName || 'Nota Fiscal Anexada'}</span>
                </span>
                <span className="text-slate-500 dark:text-slate-400 block">
                  {ocrLoading ? ocrStatusStep : 'Arquivo processado'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={ocrLoading}
                className="text-xs font-semibold px-3 py-2 bg-white dark:bg-[#111926] text-slate-800 dark:text-slate-200 ring-1 ring-slate-200 dark:ring-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                Trocar Arquivo
              </button>
              <button
                type="button"
                aria-label="Remover arquivo"
                onClick={() => {
                  setReceiptImage(null);
                  setAttachedFileName(null);
                  setOcrSuccessMsg(null);
                }}
                className="p-2 text-slate-400 hover:text-rose-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {ocrSuccessMsg && (
          <div className="flex items-start gap-2 p-3 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 rounded-xl text-xs font-semibold">
            <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>{ocrSuccessMsg}</span>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl ring-1 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 ring-emerald-200 dark:ring-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 ring-rose-200 dark:ring-rose-800 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            {feedback.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          {feedback.monthlyPerf && (
            <div className="mt-2 text-xs bg-white/80 dark:bg-[#0b111a] p-3 rounded-xl border border-emerald-100 dark:border-emerald-800/50 space-y-1">
              <span className="font-semibold block text-slate-700 dark:text-slate-300">
                Desempenho Acumulado ({feedback.monthlyPerf.periodLabel}):
              </span>
              <p>
                Média Mensal:{' '}
                <strong className="text-emerald-700 dark:text-emerald-400 text-sm">
                  {feedback.monthlyPerf.monthlyAvgKmL > 0
                    ? `${feedback.monthlyPerf.monthlyAvgKmL.toFixed(1).replace('.', ',')} km/L`
                    : '0,0 km/L (primeiro registro do mês)'}
                </strong>
                {' • '}
                Custo de Diesel por KM:{' '}
                <strong className="text-slate-900 dark:text-white text-sm">
                  R$ {feedback.monthlyPerf.fuelCpk.toFixed(2).replace('.', ',')}
                </strong>
              </p>
              {feedback.monthlyPerf.isAnomalous && feedback.monthlyPerf.anomalyMessage && (
                <p className="text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-2 rounded-lg font-semibold mt-1">
                  ⚠️ {feedback.monthlyPerf.anomalyMessage}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Formulário de Conferência e Confirmação */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#111926] p-6 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Caminhão (Placa)
            </label>
            <select
              value={truckId}
              onChange={(e) => handleTruckChange(e.target.value)}
              className="w-full text-sm font-semibold p-3 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            >
              {trucks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.plate} - {t.model} ({t.currentOdometer.toLocaleString('pt-BR')} km)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Motorista
            </label>
            <select
              value={driverId}
              onChange={(e) => handleDriverChange(e.target.value)}
              className="w-full text-sm font-semibold p-3 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Posto de Combustível
            </label>
            <input
              type="text"
              value={gasStationName}
              onChange={(e) => setGasStationName(e.target.value)}
              className="w-full text-sm font-semibold p-3 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              placeholder="Nome do posto"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Data / Hora da Nota
            </label>
            <input
              type="datetime-local"
              required
              value={logDateTime}
              onChange={(e) => setLogDateTime(e.target.value)}
              className="w-full text-sm p-3 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
            Odômetro Atual (km)
          </label>
          <input
            type="number"
            inputMode="numeric"
            required
            value={odometer}
            onChange={(e) => setOdometer(Number(e.target.value))}
            className="w-full text-xl font-bold p-3.5 bg-emerald-50/40 dark:bg-emerald-950/30 rounded-xl ring-1 ring-emerald-200 dark:ring-emerald-800/60 text-emerald-950 dark:text-emerald-200 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            placeholder="Ex: 228500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Valor Total do Diesel (R$)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={totalAmount}
              onChange={(e) => {
                const v = Number(e.target.value);
                setTotalAmount(v);
                if (v > 0 && dieselParams.avgPricePerLiter > 0) {
                  setLiters(calcLitersByAvgPrice(v, dieselParams.avgPricePerLiter));
                }
              }}
              className="w-full text-base font-bold p-3 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              placeholder="Ex: 610.00"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Litros (da nota ou dividido p/ R$ {dieselParams.avgPricePerLiter.toFixed(2).replace('.', ',')}/L)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.1"
              required
              value={liters}
              onChange={(e) => setLiters(Number(e.target.value))}
              className="w-full text-base font-bold p-3 bg-slate-50 dark:bg-[#0b111a] text-slate-900 dark:text-slate-100 rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              placeholder="Calculado automaticamente"
            />
          </div>
        </div>

        <div className="bg-slate-900 dark:bg-[#0b111a] border border-emerald-500/20 text-white p-4 rounded-xl flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400 block">Valor Total do Abastecimento</span>
            <span className="text-xs text-slate-400">
              Preço por litro: R$ {pricePerLiter.toFixed(3).replace('.', ',')} / L
            </span>
          </div>
          <span className="text-2xl font-bold text-emerald-400">{formatBRL(totalAmount)}</span>
        </div>

        <button
          type="submit"
          disabled={submitting || ocrLoading}
          className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-base p-4 rounded-xl shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 active:scale-98 disabled:opacity-50"
        >
          {submitting ? (
            <span>Salvando dados no banco...</span>
          ) : (
            <>
              <Check className="w-5 h-5" />
              <span>CONFIRMAR ABASTECIMENTO</span>
            </>
          )}
        </button>
      </form>

      {/* Histórico Recente de Abastecimentos */}
      {fuelLogs.length > 0 && (
        <div className="bg-white dark:bg-[#111926] p-5 rounded-2xl shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Últimos Abastecimentos Registrados ({fuelLogs.length})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {fuelLogs.slice(0, 15).map((log) => {
              const t = trucks.find((x) => x.id === log.truckId);
              const d = drivers.find((x) => x.id === log.driverId);
              return (
                <div
                  key={log.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                      <span className="bg-slate-900 dark:bg-emerald-500/20 text-white dark:text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded">
                        {t?.plate ?? 'Caminhão'}
                      </span>
                      <span>{log.liters.toLocaleString('pt-BR')} L</span>
                      <span>• {log.odometer.toLocaleString('pt-BR')} km</span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {formatDate(log.date)} • Motorista: {d?.name ?? '—'} • {log.gasStationName}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <strong className="text-sm text-emerald-700 dark:text-emerald-400">
                      {formatBRL(log.totalAmount)}
                    </strong>
                    {onRemoveLog && (
                      <button
                        type="button"
                        onClick={() =>
                          confirm('Excluir este lançamento de abastecimento?') &&
                          onRemoveLog(log.id)
                        }
                        className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg"
                        title="Excluir abastecimento"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal para Configurar Chave Gemini Vision IA diretamente pelo Painel */}
      {aiModalOpen && (
        <Modal
          size="md"
          title="Configurar Leitura por IA (Google Gemini Vision)"
          subtitle="Ative a leitura visual de altíssima precisão para fotos de cupons fiscais e DANFEs escaneados."
          onClose={() => setAiModalOpen(false)}
        >
          <form onSubmit={handleSaveGeminiKey} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
              <p className="font-extrabold text-emerald-700 dark:text-emerald-300">
                Status atual:{' '}
                {aiStatus?.hasGeminiKey
                  ? `Ativa (${aiStatus.geminiSource === 'env' ? 'Variável de Ambiente' : 'Salva no Banco'})`
                  : 'Usando OCR Local + Leitor XML/PDF'}
              </p>
              <p>
                Com uma chave gratuita do <strong>Google AI Studio (GEMINI_API_KEY)</strong>, a IA lê fotos amassadas, cupons térmicos e PDFs de qualquer posto automaticamente.
              </p>
            </div>

            <Field
              label="Chave da API Google Gemini (AIza...)"
              hint="Fica salva com segurança somente no banco de dados do servidor."
            >
              <input
                type="password"
                className={inputCls}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={aiStatus?.hasGeminiKey ? 'Digite nova chave para substituir (ou deixe vazio p/ remover)' : 'Cole aqui sua chave AIzaSy...'}
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAiModalOpen(false)} className={secondaryBtn}>
                Cancelar
              </button>
              <button type="submit" disabled={savingKey} className={primaryBtn}>
                {savingKey && <Loader2 className="w-4 h-4 animate-spin" />}
                Salvar Configuração
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
