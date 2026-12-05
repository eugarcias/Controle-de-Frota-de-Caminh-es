'use client';

import React, { useMemo, useState } from 'react';
import { FileDown, Filter } from 'lucide-react';
import { Badge, EmptyState, Field, cardCls, formatBRL, inputCls, primaryBtn, secondaryBtn } from '@/components/ui';
import type { Driver, FreightTrip, FuelLog, MaintenanceLog, TravelExpenseRecord, Truck } from '@/types';

interface Props {
  trucks: Truck[];
  drivers: Driver[];
  trips: FreightTrip[];
  fuelLogs: FuelLog[];
  maintenanceLogs: MaintenanceLog[];
  travelExpenses: TravelExpenseRecord[];
}

interface Row {
  truck: Truck;
  loads: number;
  km: number;
  gross: number;
  commission: number;
  tripCosts: number;
  diesel: number;
  liters: number;
  maintenance: number;
  expenses: number;
  profit: number;
  kmPerL: number | null;
}

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1)).toISOString().slice(0, 10);
};
const todayStr = () => new Date().toISOString().slice(0, 10);
const day = (iso: string) => iso.slice(0, 10);
const brDate = (iso: string) => day(iso).split('-').reverse().join('/');
const num = (v: unknown) => Number(v) || 0;

export function ReportsView({ trucks, drivers, trips, fuelLogs, maintenanceLogs, travelExpenses }: Props) {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayStr());
  const [selected, setSelected] = useState<string[]>([]); // vazio = todos
  const [driverId, setDriverId] = useState('');
  const [onlyDone, setOnlyDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const truckIds = selected.length ? selected : trucks.map((t) => t.id);
  const inRange = (iso: string) => day(iso) >= from && day(iso) <= to;

  const filteredTrips = useMemo(
    () =>
      trips.filter(
        (t) =>
          t.status !== 'CANCELADO' &&
          (!onlyDone || t.status === 'CONCLUIDO') &&
          truckIds.includes(t.truckId) &&
          (!driverId || t.driverId === driverId) &&
          inRange(t.startDate)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trips, selected, driverId, onlyDone, from, to, trucks]
  );

  const rows: Row[] = useMemo(() => {
    return trucks
      .filter((t) => truckIds.includes(t.id))
      .map((truck) => {
        const tTrips = filteredTrips.filter((x) => x.truckId === truck.id);
        const fuel = fuelLogs.filter(
          (f) => f.truckId === truck.id && inRange(f.date) && (!driverId || f.driverId === driverId)
        );
        const maint = maintenanceLogs.filter((m) => m.truckId === truck.id && inRange(m.date));
        const exp = travelExpenses.filter(
          (e) => e.truckId === truck.id && inRange(e.date) && (!driverId || e.driverId === driverId)
        );
        const km = tTrips.reduce(
          (a, x) => a + (num(x.distanceKm) || (x.finalKm ? Math.max(0, x.finalKm - x.initialKm) : 0)),
          0
        );
        const gross = tTrips.reduce((a, x) => a + num(x.grossFreightValue), 0);
        const commission = tTrips.reduce((a, x) => a + num(x.driverCommission), 0);
        const tripCosts = tTrips.reduce((a, x) => a + num(x.tollCosts) + num(x.loadingUnloadingCosts) + num(x.otherExpenses), 0);
        const diesel = fuel.reduce((a, f) => a + num(f.totalAmount), 0);
        const liters = fuel.reduce((a, f) => a + num(f.liters), 0);
        const maintenance = maint.reduce((a, m) => a + num(m.totalCost), 0);
        const expenses = exp.reduce((a, e) => a + num(e.amount), 0);
        return {
          truck,
          loads: tTrips.length,
          km,
          gross,
          commission,
          tripCosts,
          diesel,
          liters,
          maintenance,
          expenses,
          profit: gross - commission - tripCosts - diesel - maintenance - expenses,
          kmPerL: liters > 0 && km > 0 ? km / liters : null,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trucks, filteredTrips, fuelLogs, maintenanceLogs, travelExpenses, selected, driverId, from, to]);

  const totals = rows.reduce(
    (a, r) => ({
      loads: a.loads + r.loads,
      km: a.km + r.km,
      gross: a.gross + r.gross,
      commission: a.commission + r.commission,
      tripCosts: a.tripCosts + r.tripCosts,
      diesel: a.diesel + r.diesel,
      liters: a.liters + r.liters,
      maintenance: a.maintenance + r.maintenance,
      expenses: a.expenses + r.expenses,
      profit: a.profit + r.profit,
    }),
    { loads: 0, km: 0, gross: 0, commission: 0, tripCosts: 0, diesel: 0, liters: 0, maintenance: 0, expenses: 0, profit: 0 }
  );

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const driverName = (id: string) => drivers.find((d) => d.id === id)?.name ?? '—';
  const plateOf = (id: string) => trucks.find((t) => t.id === id)?.plate ?? '—';
  const fmtKmL = (v: number | null) => (v ? `${v.toFixed(2).replace('.', ',')} km/L` : '—');

  const downloadPdf = async () => {
    setBusy(true);
    try {
      const [{ jsPDF }, autoTableMod] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      const autoTable = autoTableMod.default;
      const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      const W = doc.internal.pageSize.getWidth();

      // Cabeçalho
      doc.setFillColor(11, 17, 26);
      doc.rect(0, 0, W, 64, 'F');
      doc.setTextColor(52, 211, 153);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('VSM Garcia - Controle de Frota', 32, 30);
      doc.setTextColor(226, 232, 240);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(`Relatório de desempenho por caminhão  |  Período: ${brDate(from)} a ${brDate(to)}`, 32, 48);
      doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')}`, W - 32, 48, { align: 'right' });

      doc.setTextColor(40, 40, 40);
      const scope = selected.length ? rows.map((r) => r.truck.plate).join(', ') : 'Todos os caminhões';
      doc.setFontSize(9);
      doc.text(
        `Caminhões: ${scope}${driverId ? `  |  Motorista: ${driverName(driverId)}` : ''}${onlyDone ? '  |  Somente concluídas' : ''}`,
        32,
        82,
        { maxWidth: W - 64 }
      );

      autoTable(doc, {
        startY: 96,
        head: [['Caminhão', 'Cargas', 'KM', 'Frete bruto', 'Comissões', 'Diesel (R$)', 'Litros', 'Média', 'Manutenção', 'Despesas', 'Lucro']],
        body: [
          ...rows.map((r) => [
            r.truck.plate,
            String(r.loads),
            r.km.toLocaleString('pt-BR'),
            formatBRL(r.gross),
            formatBRL(r.commission),
            formatBRL(r.diesel),
            r.liters.toLocaleString('pt-BR', { maximumFractionDigits: 0 }),
            fmtKmL(r.kmPerL),
            formatBRL(r.maintenance),
            formatBRL(r.expenses + r.tripCosts),
            formatBRL(r.profit),
          ]),
        ],
        foot: [
          [
            'TOTAL',
            String(totals.loads),
            totals.km.toLocaleString('pt-BR'),
            formatBRL(totals.gross),
            formatBRL(totals.commission),
            formatBRL(totals.diesel),
            totals.liters.toLocaleString('pt-BR', { maximumFractionDigits: 0 }),
            fmtKmL(totals.liters > 0 && totals.km > 0 ? totals.km / totals.liters : null),
            formatBRL(totals.maintenance),
            formatBRL(totals.expenses + totals.tripCosts),
            formatBRL(totals.profit),
          ],
        ],
        styles: { fontSize: 8.5, cellPadding: 5 },
        headStyles: { fillColor: [16, 185, 129], textColor: 15 },
        footStyles: { fillColor: [11, 17, 26], textColor: [52, 211, 153] },
        alternateRowStyles: { fillColor: [244, 247, 250] },
        columnStyles: { 10: { fontStyle: 'bold' } },
      });

      // Detalhe das cargas
      const lastY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('Cargas realizadas no período', 32, lastY + 28);
      autoTable(doc, {
        startY: lastY + 36,
        head: [['Data', 'Caminhão', 'Motorista', 'Cliente', 'Rota', 'Carga', 'KM', 'Frete', 'Comissão']],
        body: [...filteredTrips]
          .sort((a, b) => a.startDate.localeCompare(b.startDate))
          .map((t) => [
            brDate(t.startDate),
            plateOf(t.truckId),
            driverName(t.driverId),
            t.customerName,
            `${t.origin} > ${t.destination}`,
            t.cargoDescription || '-',
            String(num(t.distanceKm) || (t.finalKm ? t.finalKm - t.initialKm : 0)),
            formatBRL(num(t.grossFreightValue)),
            formatBRL(num(t.driverCommission)),
          ]),
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [30, 41, 59], textColor: 255 },
        alternateRowStyles: { fillColor: [244, 247, 250] },
      });

      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(`Página ${i} de ${pages}`, W - 32, doc.internal.pageSize.getHeight() - 16, { align: 'right' });
      }
      doc.save(`relatorio-frota_${from}_a_${to}.pdf`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Relatórios em PDF</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Filtre por período, caminhões e motorista e baixe o desempenho consolidado da frota.
          </p>
        </div>
        <button onClick={downloadPdf} disabled={busy || rows.length === 0} className={primaryBtn}>
          <FileDown className="w-4 h-4" /> {busy ? 'Gerando…' : 'Baixar PDF'}
        </button>
      </header>

      <section className={`${cardCls} p-4 space-y-4`}>
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          <Filter className="w-4 h-4" /> Filtros
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="De">
            <input type="date" className={inputCls} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Até">
            <input type="date" className={inputCls} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="Motorista">
            <select className={inputCls} value={driverId} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">Todos</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex items-end gap-2 pb-2 text-sm font-semibold">
            <input type="checkbox" checked={onlyDone} onChange={(e) => setOnlyDone(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
            Somente cargas concluídas
          </label>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase text-slate-500">
            Caminhões {selected.length === 0 && <Badge tone="green">Todos</Badge>}
          </p>
          <div className="flex flex-wrap gap-2">
            {trucks.map((t) => {
              const on = selected.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggle(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition ${
                    on
                      ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.plate}
                </button>
              );
            })}
            {selected.length > 0 && (
              <button type="button" onClick={() => setSelected([])} className={`${secondaryBtn} !min-h-8 !text-xs`}>
                Limpar seleção
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
        {[
          ['Cargas', String(totals.loads)],
          ['KM rodados', totals.km.toLocaleString('pt-BR')],
          ['Frete bruto', formatBRL(totals.gross)],
          ['Diesel', formatBRL(totals.diesel)],
          ['Lucro estimado', formatBRL(totals.profit)],
        ].map(([l, v]) => (
          <div key={l} className={`${cardCls} p-4`}>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">{l}</p>
            <p className="mt-1 text-xl font-black">{v}</p>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState text="Nenhum caminhão para os filtros selecionados." />
      ) : (
        <div className={`${cardCls} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                {['Caminhão', 'Cargas', 'KM', 'Frete bruto', 'Comissões', 'Diesel', 'Média', 'Manutenção', 'Despesas', 'Lucro'].map((h) => (
                  <th key={h} className="px-4 py-2.5 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.truck.id}>
                  <td className="px-4 py-2 font-extrabold">{r.truck.plate}</td>
                  <td className="px-4 py-2">{r.loads}</td>
                  <td className="px-4 py-2">{r.km.toLocaleString('pt-BR')}</td>
                  <td className="px-4 py-2">{formatBRL(r.gross)}</td>
                  <td className="px-4 py-2">{formatBRL(r.commission)}</td>
                  <td className="px-4 py-2">{formatBRL(r.diesel)}</td>
                  <td className="px-4 py-2">{fmtKmL(r.kmPerL)}</td>
                  <td className="px-4 py-2">{formatBRL(r.maintenance)}</td>
                  <td className="px-4 py-2">{formatBRL(r.expenses + r.tripCosts)}</td>
                  <td className={`px-4 py-2 font-extrabold ${r.profit < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {formatBRL(r.profit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
