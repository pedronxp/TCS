/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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
 * Fora de um shell (testes de página isolada) as ações aparecem no próprio lugar, sem portal.
 * O shell monta <ToolbarActionsOutlet /> na barra e lê o nome com useToolbarCrumbValue().
 */

type ToolbarState = {
  outlet: HTMLElement | null;
  setOutlet: (element: HTMLElement | null) => void;
  crumb: string | null;
  setCrumb: (value: string | null) => void;
};

const ToolbarContext = createContext<ToolbarState | null>(null);

export function ToolbarProvider({ children }: { children: ReactNode }) {
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  const [crumb, setCrumb] = useState<string | null>(null);
  const value = useMemo(() => ({ outlet, setOutlet, crumb, setCrumb }), [outlet, crumb]);
  return <ToolbarContext.Provider value={value}>{children}</ToolbarContext.Provider>;
}

/** Ponto da barra onde entram as ações da página. */
export function ToolbarActionsOutlet({ className }: { className?: string }) {
  const context = useContext(ToolbarContext);
  return <div ref={context?.setOutlet} className={cn('flex items-center gap-2.5 empty:hidden', className)} />;
}

/** Ações e busca da página, levadas para a barra superior. */
export function ToolbarActions({ children }: { children: ReactNode }) {
  const context = useContext(ToolbarContext);
  if (!context) return <div className="flex flex-wrap items-center gap-2.5">{children}</div>;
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

/** Busca da página na barra (240 × 30, cinza, sem borda; web_kit.toolbar). */
export function ToolbarSearch({ value, onChange, label, placeholder }: { value: string; onChange: (value: string) => void; label: string; placeholder?: string }) {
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
