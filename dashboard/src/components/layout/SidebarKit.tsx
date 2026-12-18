import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { PanelLeft, X } from 'lucide-react';
import { TcsMark } from '@/components/brand/TcsMark';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

/*
 * Barra lateral V4 (web_kit.sidebar), comum ao console e ao portal:
 * 248 px, fundo translúcido de barra, itens de 32 px com raio 8, ícone 18 (TCS Symbols),
 * texto 14/18, grupos 12/16 semibold com margem 14/4, busca de 30 px cinza e sem borda,
 * rodapé com a pessoa e a engrenagem.
 */

export function SidebarFrame({ id, label, className, children }: { id?: string; label: string; className?: string; children: ReactNode }) {
  return (
    <aside
      id={id}
      aria-label={label}
      className={cn('flex h-full w-[248px] flex-col border-r-[0.5px] border-bar-line bg-bar text-foreground backdrop-blur-xl backdrop-saturate-[1.8]', className)}
    >
      {children}
    </aside>
  );
}

/**
 * Botão que esconde e mostra a barra lateral (a partir de 1024 px; abaixo disso ela é gaveta).
 * Fica no começo da barra do topo, o mesmo elemento nos dois estados: o foco não se perde.
 */
export function SidebarToggle({ collapsed, onCollapsedChange, controls }: { collapsed: boolean; onCollapsedChange: (collapsed: boolean) => void; controls: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="-ml-2 hidden shrink-0 text-muted-foreground lg:inline-flex"
      onClick={() => onCollapsedChange(!collapsed)}
      aria-label="Menu lateral"
      aria-expanded={!collapsed}
      aria-controls={controls}
      title={collapsed ? 'Mostrar menu' : 'Esconder menu'}
    >
      <PanelLeft aria-hidden="true" />
    </Button>
  );
}

export function SidebarBrand({ title, subtitle, label }: { title: string; subtitle: string; label?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 px-3.5 pb-2.5 pt-3.5" aria-label={label}>
      <TcsMark decorative size={30} className="overflow-hidden rounded-[8px]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold leading-[18px]">{title}</span>
        <span className="block truncate text-xs leading-4 text-muted-foreground">{subtitle}</span>
      </span>
    </div>
  );
}

export const SidebarSearch = forwardRef<HTMLInputElement, {
  value: string;
  onChange: (value: string) => void;
  label: string;
  shortcut?: boolean;
}>(({ value, onChange, label, shortcut = false }, ref) => {
  const keys = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  return (
    <div className="relative mx-3 mb-1.5 mt-0.5">
      <Sym.search className="pointer-events-none absolute left-[9px] top-1/2 !size-[15px] -translate-y-1/2 text-muted-foreground" strokeWidth={2} aria-hidden="true" />
      <Input
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Escape' && value) { event.stopPropagation(); onChange(''); } }}
        placeholder="Buscar"
        aria-label={label}
        aria-keyshortcuts={shortcut ? 'Meta+K Control+K' : undefined}
        className="h-[30px] rounded-[8px] border-0 bg-fill/[0.12] pl-[30px] pr-14 text-sm placeholder:text-muted-foreground focus-visible:bg-fill/[0.12] max-lg:h-11"
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onChange('')}
          className="absolute right-0.5 top-1/2 h-7 w-7 -translate-y-1/2 text-muted-foreground"
          aria-label="Limpar busca do menu"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      ) : shortcut && (
        <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-[4px] border-[0.5px] border-hairline px-1 font-mono text-[11px] text-muted-foreground max-lg:hidden" aria-hidden="true">{keys}</kbd>
      )}
    </div>
  );
});
SidebarSearch.displayName = 'SidebarSearch';

export function SidebarGroupLabel({ children }: { children: ReactNode }) {
  return <p className="mx-2.5 mb-1 mt-3.5 text-xs font-semibold leading-4 text-muted-foreground">{children}</p>;
}

type SidebarItemProps = {
  to: string;
  label: string;
  icon: IconComponent;
  end?: boolean;
  onNavigate?: () => void;
  trailing?: ReactNode;
} & Omit<ComponentPropsWithoutRef<typeof NavLink>, 'to' | 'end' | 'children' | 'className' | 'onClick'>;

export const SidebarItem = forwardRef<HTMLAnchorElement, SidebarItemProps>(({
  to,
  label,
  icon: Icon,
  end,
  onNavigate,
  trailing,
  ...rest
}, ref) => (
  <NavLink
    ref={ref}
    {...rest}
    to={to}
    end={end}
    onClick={onNavigate}
    className={({ isActive }) => cn(
      'flex h-8 items-center gap-2.5 rounded-[8px] px-2.5 text-sm leading-[18px] text-foreground outline-none transition-colors duration-150 hover:bg-fill/10 focus-visible:ring-2 focus-visible:ring-ring max-lg:h-11',
      isActive && 'bg-fill/[0.18] font-semibold hover:bg-fill/[0.18]',
    )}
  >
    {({ isActive }) => (
      <>
        <Icon active={isActive} className="!size-[18px] shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {trailing}
      </>
    )}
  </NavLink>
));
SidebarItem.displayName = 'SidebarItem';

/** Contador cinza do menu (Suporte, Vínculos). O vermelho de Mensagens vem do InboxUnreadCount. */
export function SidebarCount({ value, label }: { value: number; label: string }) {
  if (value <= 0) return null;
  return (
    <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-fill/20 px-[5px] text-[11px] font-semibold text-muted-foreground">
      <span aria-hidden="true">{value > 99 ? '99+' : value}</span>
      <span className="sr-only">{value} {label}</span>
    </span>
  );
}

export function SidebarInitials({ name, size = 30 }: { name: string; size?: number }) {
  const initials = name.replace(/@.*/, '').trim().split(/[\s._-]+/).filter(Boolean);
  const text = ((initials[0]?.[0] ?? '') + (initials.length > 1 ? initials[initials.length - 1][0] ?? '' : '')).toLocaleUpperCase('pt-BR') || 'TC';
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full bg-tile-indigo font-semibold text-white dark:text-[#00172F]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {text}
    </span>
  );
}

/** Rodapé: pessoa (link opcional) e engrenagem (menu de conta e preferências). */
export function SidebarFooter({ person, menu }: { person: ReactNode; menu: ReactNode }) {
  return (
    <div className="flex items-center gap-1 border-t-[0.5px] border-hairline px-3 py-2.5">
      <div className="min-w-0 flex-1">{person}</div>
      {menu}
    </div>
  );
}

export function SidebarPerson({ name, detail }: { name: string; detail: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <SidebarInitials name={name} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[13px] font-semibold leading-[17px]">{name}</span>
        <span className="block truncate text-xs leading-4 text-muted-foreground">{detail}</span>
      </span>
    </span>
  );
}

/**
 * Rodapé inteiro como um só botão (avatar, nome, papel e engrenagem) que abre o menu
 * da conta. Use como `asChild` de DropdownMenuTrigger.
 */
export const SidebarAccountButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'> & { name: string; detail: string }>(
  function SidebarAccountButton({ name, detail, className, ...props }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        aria-label="Conta e sair"
        className={cn(
          'flex min-h-11 w-full min-w-0 items-center gap-2 rounded-[8px] px-1.5 py-1 text-left outline-none transition-colors hover:bg-fill/[0.12] focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-fill/[0.14] motion-reduce:transition-none',
          className,
        )}
        {...props}
      >
        <span className="min-w-0 flex-1"><SidebarPerson name={name} detail={detail} /></span>
        <Sym.gear className="!size-[17px] shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    );
  },
);
