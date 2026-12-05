'use client';

import { useCallback, useEffect, useState } from 'react';

export interface DieselParams {
  /** Preço médio de referência do litro do diesel (R$/L) para converter R$ em Litros */
  avgPricePerLiter: number;
  /** Média de consumo de referência do caminhão/frota (km/L) */
  avgKmPerLiter: number;
}

const STORAGE_KEY = 'vsm.diesel.params.v1';
const EVENT_NAME = 'vsm-diesel-params-change';

const DEFAULT_PARAMS: DieselParams = {
  avgPricePerLiter: 6.1,
  avgKmPerLiter: 2.3,
};

export function readDieselParams(): DieselParams {
  if (typeof window === 'undefined') return DEFAULT_PARAMS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PARAMS;
    const parsed = JSON.parse(raw) as Partial<DieselParams>;
    const price = Number(parsed.avgPricePerLiter);
    const kml = Number(parsed.avgKmPerLiter);
    return {
      avgPricePerLiter: price > 0 ? price : DEFAULT_PARAMS.avgPricePerLiter,
      avgKmPerLiter: kml > 0 ? kml : DEFAULT_PARAMS.avgKmPerLiter,
    };
  } catch {
    return DEFAULT_PARAMS;
  }
}

export function writeDieselParams(next: DieselParams) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    /* ignore */
  }
}

/** Calcula automaticamente a quantidade de litros dividindo o valor total (R$) pela média do diesel (R$/L). */
export function calcLitersByAvgPrice(totalAmount: number, avgPricePerLiter: number): number {
  if (!totalAmount || totalAmount <= 0 || !avgPricePerLiter || avgPricePerLiter <= 0) return 0;
  return Number((totalAmount / avgPricePerLiter).toFixed(2));
}

export function useDieselParams() {
  const [params, setParams] = useState<DieselParams>(DEFAULT_PARAMS);

  useEffect(() => {
    setParams(readDieselParams());
    const onSync = () => setParams(readDieselParams());
    window.addEventListener(EVENT_NAME, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(EVENT_NAME, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const updateParams = useCallback((patch: Partial<DieselParams>) => {
    const curr = readDieselParams();
    const next: DieselParams = {
      avgPricePerLiter:
        patch.avgPricePerLiter !== undefined && patch.avgPricePerLiter > 0
          ? Number(patch.avgPricePerLiter)
          : curr.avgPricePerLiter,
      avgKmPerLiter:
        patch.avgKmPerLiter !== undefined && patch.avgKmPerLiter > 0
          ? Number(patch.avgKmPerLiter)
          : curr.avgKmPerLiter,
    };
    setParams(next);
    writeDieselParams(next);
  }, []);

  return { params, updateParams };
}
