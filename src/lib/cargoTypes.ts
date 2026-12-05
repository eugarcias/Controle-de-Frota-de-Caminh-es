'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'vsm.cargo.catalog.v1';
const EVENT_NAME = 'vsm-cargo-catalog-change';

export const DEFAULT_CARGO_ITEMS = [
  'Cerveja',
  'Arroz',
  'Bebidas',
  'Retorno de Vasilhames / Paletes',
  'Soja em Grãos',
  'Milho',
  'Trigo',
  'Fertilizante / Adubo',
  'Açúcar / Alimentos',
  'Madeira / Celulose',
  'Carga Geral',
];

function readCustomCargo(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x.trim()) : [];
  } catch {
    return [];
  }
}

export function useCargoTypes(existingDescriptions: (string | null | undefined)[] = []) {
  const [customItems, setCustomItems] = useState<string[]>([]);

  useEffect(() => {
    setCustomItems(readCustomCargo());
    const onSync = () => setCustomItems(readCustomCargo());
    window.addEventListener(EVENT_NAME, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(EVENT_NAME, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const addCargoItem = useCallback((rawName: string): string | null => {
    const cleaned = rawName.trim().replace(/\s+/g, ' ');
    if (!cleaned) return null;
    const curr = readCustomCargo();
    const exists = [...DEFAULT_CARGO_ITEMS, ...curr].some(
      (item) => item.toLowerCase() === cleaned.toLowerCase()
    );
    if (!exists) {
      const next = [cleaned, ...curr];
      setCustomItems(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event(EVENT_NAME));
      } catch {
        /* ignore */
      }
    }
    return cleaned;
  }, []);

  const cargoOptions = useMemo(() => {
    const seen = new Set<string>();
    const result: { value: string; label: string }[] = [];

    const pushUnique = (val?: string | null) => {
      const trimmed = val?.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      result.push({ value: trimmed, label: trimmed });
    };

    customItems.forEach(pushUnique);
    DEFAULT_CARGO_ITEMS.forEach(pushUnique);
    existingDescriptions.forEach(pushUnique);

    return result;
  }, [customItems, existingDescriptions]);

  return { cargoOptions, addCargoItem };
}
