'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  LayoutDashboard,
  Fuel,
  Wrench,
  Navigation,
  CalendarClock,
  Users,
  LogOut,
  Loader2,
  Smartphone,
  Award,
  Sun,
  Moon,
  User,
  SlidersHorizontal,
  Container,
  FileText,
  ArrowUpCircle,
  ArrowDownCircle,
} from 'lucide-react';
import { createSupabaseBrowser } from '@/lib/supabase/browser';
import { useTheme } from '@/components/ThemeProvider';
import { ProfileModal } from '@/components/ProfileModal';
import { useDieselParams } from '@/lib/dieselParams';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  alertCounts?: Record<string, number>;
}

export const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Dashboard Geral',
    short: 'Início',
    subtitle: 'Visão executiva de receitas, custos e indicadores em tempo real',
    icon: LayoutDashboard,
  },
  {
    id: 'trips',
    label: 'Fretes & Diesel',
    short: 'Fretes',
    subtitle: 'Lançamento de cargas, descargas, rotas (PR, SC e RS) e óleo diesel',
    icon: Navigation,
  },
  {
    id: 'schedule',
    label: 'Agenda de Cargas',
    short: 'Agenda',
    subtitle: 'Programação futura e notificações individuais por motorista',
    icon: CalendarClock,
  },
  {
    id: 'production',
    label: 'Comissões & Produção',
    short: 'Comissão',
    subtitle: 'Acompanhamento de viagens, produtividade e comissões por motorista',
    icon: Award,
  },
  {
    id: 'quick-entry',
    label: 'Abastecimento (IA)',
    short: 'Lançar',
    subtitle: 'Leitura inteligente de cupons fiscais e histórico de abastecimentos',
    icon: Fuel,
  },
  {
    id: 'maintenance',
    label: 'Oficina & Revisões',
    short: 'Oficina',
    subtitle: 'Controle preventivo, trocas de óleo, peças e alertas por KM',
    icon: Wrench,
  },
  {
    id: 'fleet-sets',
    label: 'Minha Frota & Engates',
    short: 'Frota',
    subtitle: 'Cadastro completo de cavalos mecânicos, carrocerias e conjuntos engatados',
    icon: Container,
  },
  {
    id: 'payables',
    label: 'Contas a Pagar',
    short: 'A Pagar',
    subtitle: 'Boletos de pneus, manutenções, financiamentos e alertas de vencimento',
    icon: ArrowUpCircle,
  },
  {
    id: 'receivables',
    label: 'Contas a Receber',
    short: 'A Receber',
    subtitle: 'Fretes faturados, cobranças de clientes e alertas de recebimento',
    icon: ArrowDownCircle,
  },
  {
    id: 'reports',
    label: 'Relatórios PDF',
    short: 'Relatório',
    subtitle: 'Baixe o desempenho da frota em PDF filtrando por período, caminhão e motorista',
    icon: FileText,
  },
  {
    id: 'registrations',
    label: 'Cadastros e Senhas',
    short: 'Cadastros',
    subtitle: 'Gestão de caminhões, motoristas, clientes e acessos do aplicativo',
    icon: Users,
  },
];

export const Navbar: React.FC<NavbarProps> = ({ activeTab, setActiveTab, alertCounts }) => {
  const [leaving, setLeaving] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [myProfile, setMyProfile] = useState<any>(null);
  const { theme, toggleTheme } = useTheme();
  const { params: dieselParams, updateParams: updateDieselParams } = useDieselParams();

  React.useEffect(() => {
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setMyProfile(data);
      })
      .catch(() => null);
  }, []);

  const go = (id: string) => {
    setActiveTab(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const logout = async () => {
    if (!confirm('Deseja sair do sistema?')) return;
    setLeaving(true);
    try {
      await createSupabaseBrowser().auth.signOut();
    } finally {
      window.location.assign('/login');
    }
  };

  const currentItem = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <>
      {/* ==================== SIDEBAR FIXA PARA DESKTOP (lg+) ==================== */}
      <aside
        className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 xl:w-72 z-40 bg-[#0b111a] text-white border-r border-emerald-500/20 shadow-2xl select-none"
        aria-label="Menu lateral"
      >
        {/* Identidade VSM Garcia */}
        <div className="px-5 py-5 border-b border-slate-800/90">
          <button
            type="button"
            onClick={() => go('dashboard')}
            className="flex items-center gap-3.5 w-full text-left group"
          >
            <div className="relative h-12 w-12 rounded-2xl overflow-hidden border border-emerald-500/40 shadow-lg shadow-emerald-500/15 bg-[#111926] shrink-0">
              <Image
                src="/logo.png"
                alt="VSM Garcia"
                width={512}
                height={512}
                priority
                className="h-full w-full object-cover group-hover:scale-105 transition-transform"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-base font-black tracking-tight bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-200 bg-clip-text text-transparent leading-none">
                VSM GARCIA
              </span>
              <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1.5">
                Controle de Frota
              </span>
            </div>
          </button>
        </div>

        {/* Links de Navegação Vertical */}
        <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1">
          <span className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-slate-500 block mb-2">
            Painel Administrativo
          </span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badge = alertCounts?.[item.id] ?? 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow-lg shadow-emerald-500/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-slate-950' : 'text-emerald-400/80'}`} />
                <span className="truncate flex-1 text-left">{item.label}</span>
                {badge > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black flex items-center justify-center ${
                      isActive ? 'bg-slate-950 text-amber-300' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* Parâmetro Rápido: Média do Diesel (R$/L) */}
          <div className="pt-4 mt-4 border-t border-slate-800/80">
            <div className="rounded-2xl bg-[#111926] border border-emerald-500/25 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Parâmetro do Diesel</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Usado para calcular os litros automaticamente ao digitar o valor (R$) do diesel.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Média R$/L
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.1"
                    value={dieselParams.avgPricePerLiter}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (v > 0) updateDieselParams({ avgPricePerLiter: v });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0b111a] border border-slate-700 text-xs font-extrabold text-emerald-300 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Ref. km/L
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0.1"
                    value={dieselParams.avgKmPerLiter}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (v > 0) updateDieselParams({ avgKmPerLiter: v });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0b111a] border border-slate-700 text-xs font-extrabold text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </nav>

        {/* Rodapé da Sidebar Desktop */}
        <div className="p-3.5 border-t border-slate-800/90 space-y-2">
          <Link
            href="/app/driver"
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold transition"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Abrir Modo Motorista</span>
          </Link>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="flex-1 flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-200 min-w-0 transition"
            >
              <div className="w-6 h-6 rounded-full overflow-hidden bg-slate-800 flex items-center justify-center shrink-0 border border-emerald-400/60">
                {myProfile?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={myProfile.avatarUrl}
                    alt={myProfile.name || 'Perfil'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-3.5 h-3.5 text-emerald-300" />
                )}
              </div>
              <span className="truncate">{myProfile?.name?.split(' ')[0] || 'Perfil'}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Ativar Modo Claro' : 'Ativar Modo Escuro'}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-emerald-400" />
              )}
            </button>

            <button
              type="button"
              onClick={logout}
              disabled={leaving}
              title="Sair do sistema"
              className="p-2 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-800 text-slate-300 hover:text-rose-300 transition"
            >
              {leaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* ==================== BARRA SUPERIOR DESKTOP (lg+) ==================== */}
      <header className="hidden lg:block sticky top-0 z-30 lg:pl-64 xl:pl-72 bg-white/90 dark:bg-[#0b111a]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/90 transition-colors">
        <div className="max-w-[1600px] mx-auto px-8 py-4 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              {currentItem.label}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{currentItem.subtitle}</p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#111926] border border-slate-200 dark:border-emerald-500/25 text-xs">
              <Fuel className="w-3.5 h-3.5 text-emerald-500" />
              <span className="text-slate-500 dark:text-slate-400 font-semibold">
                Média Diesel:
              </span>
              <strong className="text-slate-900 dark:text-emerald-300 font-extrabold">
                R$ {dieselParams.avgPricePerLiter.toFixed(2).replace('.', ',')}/L
              </strong>
            </div>

            {activeTab !== 'trips' && (
              <button
                type="button"
                onClick={() => go('trips')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-extrabold text-xs shadow-md shadow-emerald-500/20 transition"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Lançar Frete / Diesel</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ==================== HEADER MOBILE (< lg) ==================== */}
      <header className="lg:hidden sticky top-0 z-50 bg-[#0b111a]/95 backdrop-blur-md text-white shadow-lg shadow-black/40 border-b border-emerald-500/20 pt-[env(safe-area-inset-top)]">
        <div className="px-3 sm:px-6">
          <div className="flex items-center justify-between h-16 gap-3">
            <button
              type="button"
              onClick={() => go('dashboard')}
              aria-label="VSM Garcia - Ir para início"
              className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 hover:bg-slate-800/60 transition shrink-0"
            >
              <div className="relative h-10 w-10 rounded-xl overflow-hidden border border-emerald-500/40 bg-[#0f1722]">
                <Image
                  src="/logo.png"
                  alt="VSM Garcia"
                  width={512}
                  height={512}
                  priority
                  className="h-full w-full object-cover"
                />
              </div>
            </button>

            <span className="flex-1 truncate text-sm font-bold text-slate-200">
              {currentItem.label}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Alternar tema"
                className="p-2 rounded-xl text-slate-300 hover:text-emerald-400 border border-slate-700/80"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-emerald-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className="p-1.5 rounded-xl bg-slate-900 border border-emerald-500/30 text-white"
              >
                <User className="w-4 h-4 text-emerald-300" />
              </button>

              <Link
                href="/app/driver"
                title="Abrir App do Motorista"
                className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300"
              >
                <Smartphone className="w-4 h-4" />
              </Link>

              <button
                type="button"
                onClick={logout}
                disabled={leaving}
                aria-label="Sair"
                className="p-2 rounded-xl text-slate-300 hover:text-white"
              >
                {leaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ==================== MENU INFERIOR MOBILE (< lg) ==================== */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-[#0b111a]/95 backdrop-blur-md border-t border-emerald-500/20 pb-[env(safe-area-inset-bottom)]"
        aria-label="Menu móvel"
      >
        <div className="flex overflow-x-auto max-w-2xl mx-auto [scrollbar-width:none]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => go(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                className={`flex flex-col items-center justify-center gap-1 min-h-[56px] px-0.5 min-w-[4.25rem] flex-1 text-[10px] font-bold transition-colors ${
                  isActive ? 'text-emerald-400' : 'text-slate-400 active:text-white'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-10 h-6 rounded-full transition-colors ${
                    isActive
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="truncate max-w-full">{item.short}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal de Perfil */}
      <ProfileModal
        isOpen={profileOpen}
        onClose={() => setProfileOpen(false)}
        initialProfile={myProfile}
        onProfileUpdated={(updated) => setMyProfile(updated)}
      />
    </>
  );
};
