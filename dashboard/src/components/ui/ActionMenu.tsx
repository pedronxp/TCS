import type { LucideIcon } from 'lucide-react';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { cn } from '@/lib/utils';

export type ActionMenuItem =
  | { type: 'separator' }
  | { label: string; icon?: LucideIcon; onSelect: () => void; destructive?: boolean; disabled?: boolean };

/**
 * Menu "⋯" V4: botão de ícone com rótulo para leitor de tela e lista de ações.
 * Ações destrutivas ficam em vermelho e depois de um separador.
 */
export function ActionMenu({ label, items, className }: { label: string; items: ActionMenuItem[]; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className={cn('h-8 w-8', className)} aria-label={label}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {items.map((item, index) => {
          if ('type' in item) return <DropdownMenuSeparator key={`sep-${index}`} />;
          const Icon = item.icon;
          return (
            <DropdownMenuItem
              key={item.label}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className={cn(item.destructive && 'text-[hsl(var(--destructive-ink,var(--destructive)))] focus:text-[hsl(var(--destructive-ink,var(--destructive)))]')}
            >
              {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
              {item.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
