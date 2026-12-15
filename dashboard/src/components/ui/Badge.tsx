/* eslint-disable react-refresh/only-export-components */
import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

// Etiqueta de situação V4 (ios_kit2.status): 22 px, raio 6, 13 semibold, fundo suave e texto AA, sem ponto.
const badgeVariants = cva(
  'inline-flex min-h-[22px] min-w-0 items-center whitespace-nowrap rounded-[6px] px-2 py-0.5 text-[13px] font-semibold leading-4 transition-colors focus:outline-none focus:ring-2 focus:ring-ring/30',
  {
    variants: {
      variant: {
        default: 'bg-fill/[0.12] text-muted-foreground',
        secondary: 'bg-fill/[0.12] text-muted-foreground',
        destructive: 'bg-destructive-soft text-destructive-ink',
        success: 'bg-success-soft text-success-foreground',
        warning: 'bg-warning-soft text-warning-foreground',
        info: 'bg-accent text-accent-foreground',
        outline: 'bg-fill/[0.12] text-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  }
);

export interface BadgeProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}
export function Badge({ className, variant, children, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props}>
      {children}
    </div>
  );
}
export { badgeVariants };
