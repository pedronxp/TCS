/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Sym } from '@/components/icons/TcsSymbols';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/utils';

/*
 * Casca da barra superior (prancha V4, itens G1 e G2 de FIDELIDADE-CONSOLE.md).
 *
 * Uso numa página do console ou do portal:
 *
 *   useToolbarCrumb(cliente?.name);          // G1: "Clientes › Prefeitura de Ubá" nos detalhes
 *   <ToolbarActions>                         // G2: busca e ação principal na barra de 52 px
 *     <ToolbarSearch value={q} onChange={setQ} label="Buscar plano" />
 *     <Button>Novo plano</Button>
 *   </ToolbarActions>
 *
 * Fora de um shell (testes de página isolada) e abaixo de 768 px as ações aparecem no próprio
 * lugar, no topo da página: a barra do celular não tem espaço para busca e botão com rótulo.
 * O shell monta <ToolbarActionsOutlet /> na barra e lê o nome com useToolbarCrumbValue().
 */

type ToolbarState = {
  outlet: HTMLElement | null;
  setOutlet: (element: HTMLElement | null) => void;
  crumb: string | null;
  setCrumb: (value: string | null) => void;
  /** Quantas buscas de página estão montadas; com alguma, a busca global sai da barra (⌘K continua). */
  searches: number;
  setSearches: (update: (count: number) => number) => void;
};

const ToolbarContext = createContext<ToolbarState | null>(null);

export function ToolbarProvider({ children }: { children: ReactNode }) {
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  const [crumb, setCrumb] = useState<string | null>(null);
  const [searches, setSearches] = useState(0);
  const value = useMemo(() => ({ outlet, setOutlet, crumb, setCrumb, searches, setSearches }), [outlet, crumb, searches]);
  return <ToolbarContext.Provider value={value}>{children}</ToolbarContext.Provider>;
}

/** Ponto da barra onde entram as ações da página. */
export function ToolbarActionsOutlet({ className }: { className?: string }) {
  const context = useContext(ToolbarContext);
  return <div ref={context?.setOutlet} className={cn('flex items-center gap-2.5 empty:hidden', className)} />;
}

const WIDE = '(min-width: 768px)';
function subscribeWide(callback: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const media = window.matchMedia(WIDE);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}
function wideSnapshot() {
  return typeof window === 'undefined' || !window.matchMedia ? true : window.matchMedia(WIDE).matches;
}

/** Ações e busca da página, levadas para a barra superior (no celular, ficam no topo da página). */
export function ToolbarActions({ children, inlineClassName }: { children: ReactNode; /** Classes só quando aparecem no lugar (celular). */ inlineClassName?: string }) {
  const context = useContext(ToolbarContext);
  const wide = useSyncExternalStore(subscribeWide, wideSnapshot, () => true);
  if (!context || !wide) return <div className={cn('flex flex-wrap items-center gap-2.5 [&>*:first-child:not(button)]:flex-1', inlineClassName)}>{children}</div>;
  return context.outlet ? createPortal(children, context.outlet) : null;
}

/** Nome do item aberto, mostrado como último elo da migalha (ex.: nome do cliente). */
export function useToolbarCrumb(label: string | null | undefined) {
  const setCrumb = useContext(ToolbarContext)?.setCrumb;
  useEffect(() => {
    if (!setCrumb) return undefined;
    setCrumb(label?.trim() ? label.trim() : null);
    return () => setCrumb(null);
  }, [label, setCrumb]);
}

export function useToolbarCrumbValue() {
  return useContext(ToolbarContext)?.crumb ?? null;
}

export function useToolbarHasPageSearch() {
  return (useContext(ToolbarContext)?.searches ?? 0) > 0;
}

/** Busca da página na barra (240 × 30, cinza, sem borda; web_kit.toolbar). */
/**
 * Tira a busca geral da barra enquanto a página está montada (Ctrl K continua abrindo a
 * paleta). `ToolbarSearch` já faz isso; use direto quando a página põe a própria ação na
 * barra sem ter busca, como Formulários.
 */
export function useHideGlobalSearch(hide = true) {
  const setSearches = useContext(ToolbarContext)?.setSearches;
  useEffect(() => {
    if (!setSearches || !hide) return undefined;
    setSearches((count) => count + 1);
    return () => setSearches((count) => count - 1);
  }, [setSearches, hide]);
}

export function ToolbarSearch({ value, onChange, label, placeholder }: { value: string; onChange: (value: string) => void; label: string; placeholder?: string }) {
  useHideGlobalSearch();
  return (
    <div className="relative w-full sm:w-[240px]">
      <Sym.search className="pointer-events-none absolute left-[9px] top-1/2 !size-[15px] -translate-y-1/2 text-muted-foreground" strokeWidth={2} aria-hidden="true" />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={placeholder ?? label}
        className="border-0 bg-fill/[0.12] pl-[30px]"
      />
    </div>
  );
}
