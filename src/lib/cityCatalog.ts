'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

const CITY_CATALOG_KEY = 'vsm.cities.catalog.v1';
const LAST_ROUTE_KEY = 'vsm.cities.lastUsed.v1';
const EVENT_NAME = 'vsm-cities-catalog-change';

/** Cidades padrão da operação (RS, SC e PR) */
export const DEFAULT_CITIES: string[] = [
  'Cachoeirinha',
  'Porto Alegre',
  'Gravataí',
  'Canoas',
  'Camaquã',
  'Guaíba',
  'Lajeado',
  'Esteio',
  'Sapucaia do Sul',
  'São Leopoldo',
  'Novo Hamburgo',
  'Caxias do Sul',
  'Pelotas',
  'Rio Grande',
  'Passo Fundo',
  'Santa Cruz do Sul',
  'Santa Maria',
  'Florianópolis',
  'Joinville',
  'Itajaí',
  'Chapecó',
  'Criciúma',
  'Curitiba',
  'Paranaguá',
  'Ponta Grossa',
  'Londrina',
  'Maringá',
];

function cleanCityName(raw?: string | null): string {
  if (!raw) return '';
  // Remove sufixo " - UF" caso venha de destination completo
  const withoutUf = raw.replace(/\s*-\s*[A-Za-z]{2}\s*$/, '');
  return withoutUf.trim().replace(/\s+/g, ' ');
}

function normalizeKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function readStoredCities(): string[] {
  if (typeof window === 'undefined') return DEFAULT_CITIES;
  try {
    const raw = localStorage.getItem(CITY_CATALOG_KEY);
    const custom: string[] = raw ? JSON.parse(raw) : [];
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const item of [...custom, ...DEFAULT_CITIES]) {
      const clean = cleanCityName(item);
      const key = normalizeKey(clean);
      if (clean.length >= 2 && !seen.has(key)) {
        seen.add(key);
        merged.push(clean);
      }
    }
    return merged;
  } catch {
    return DEFAULT_CITIES;
  }
}

export function readLastUsedRoute(): { origin: string; destinationCity: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_ROUTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.origin || parsed?.destinationCity) {
      return {
        origin: cleanCityName(parsed.origin),
        destinationCity: cleanCityName(parsed.destinationCity),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCityToCatalog(newCity: string): string {
  const clean = cleanCityName(newCity);
  if (!clean || clean.length < 2) return '';
  if (typeof window !== 'undefined') {
    const current = readStoredCities();
    const targetKey = normalizeKey(clean);
    const existing = current.find((c) => normalizeKey(c) === targetKey);
    const finalName = existing ?? clean;
    const next = [finalName, ...current.filter((c) => normalizeKey(c) !== targetKey)];
    try {
      localStorage.setItem(CITY_CATALOG_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
    return finalName;
  }
  return clean;
}

export function saveLastUsedRoute(origin: string, destinationCity: string): void {
  const o = saveCityToCatalog(origin);
  const d = saveCityToCatalog(destinationCity);
  if (typeof window !== 'undefined' && (o || d)) {
    try {
      localStorage.setItem(
        LAST_ROUTE_KEY,
        JSON.stringify({ origin: o || 'Cachoeirinha', destinationCity: d || 'Porto Alegre' })
      );
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
}

/**
 * Hook reativo de catálogo de cidades (Origem e Cidade de Destino):
 * - Já entrega `defaultOrigin` e `defaultDestination` sempre pré-selecionados
 * - Aprende automaticamente todas as cidades já lançadas no banco + novas cidades incluídas na hora
 */
export function useCityCatalog(
  existingOrigins: Array<string | undefined | null> = [],
  existingDestinations: Array<string | undefined | null> = []
) {
  const [stored, setStored] = useState<string[]>(DEFAULT_CITIES);
  const [lastRoute, setLastRoute] = useState<{ origin: string; destinationCity: string } | null>(null);

  useEffect(() => {
    const refresh = () => {
      setStored(readStoredCities());
      setLastRoute(readLastUsedRoute());
    };
    refresh();
    window.addEventListener(EVENT_NAME, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(EVENT_NAME, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const cities = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    // Prioriza cidades já usadas em viagens reais + catálogo salvo + cidades padrão
    for (const item of [...existingOrigins, ...existingDestinations, ...stored]) {
      const clean = cleanCityName(item);
      if (clean.length < 2) continue;
      const key = normalizeKey(clean);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out;
  }, [stored, existingOrigins, existingDestinations]);

  const defaultOrigin = useMemo(() => {
    if (lastRoute?.origin) return lastRoute.origin;
    const latestFromDb = existingOrigins.map(cleanCityName).find((c) => c.length >= 2);
    return latestFromDb || cities[0] || 'Cachoeirinha';
  }, [lastRoute, existingOrigins, cities]);

  const defaultDestination = useMemo(() => {
    if (lastRoute?.destinationCity) return lastRoute.destinationCity;
    const latestFromDb = existingDestinations.map(cleanCityName).find((c) => c.length >= 2);
    if (latestFromDb) return latestFromDb;
    const distinct = cities.find((c) => normalizeKey(c) !== normalizeKey(defaultOrigin));
    return distinct || 'Porto Alegre';
  }, [lastRoute, existingDestinations, cities, defaultOrigin]);

  const cityOptions = useMemo(
    () => cities.map((c) => ({ value: c, label: c })),
    [cities]
  );

  const addCity = useCallback((name: string) => saveCityToCatalog(name), []);
  const rememberRoute = useCallback(
    (origin: string, destinationCity: string) => saveLastUsedRoute(origin, destinationCity),
    []
  );

  return {
    cities,
    cityOptions,
    defaultOrigin,
    defaultDestination,
    addCity,
    rememberRoute,
  };
}
