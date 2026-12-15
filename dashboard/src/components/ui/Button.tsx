/* eslint-disable react-refresh/only-export-components */
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-normal rounded-[8px] text-center text-sm font-semibold transition-[background-color,border-color,color,box-shadow,opacity,transform] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:border-ring disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        // Botões V4 (web_kit.wbtn): preenchido azul, tinted azul, cinza Apple, plain e destrutivo tinted.
        default: 'bg-primary text-primary-foreground hover:brightness-110',
        destructive: 'bg-destructive-soft text-destructive-ink hover:brightness-95',
        // Secundário: cinza rgba(120,120,128,.14), sem borda (substitui o antigo branco com borda).
        outline: 'bg-fill/[0.14] text-foreground hover:bg-fill/20',
        secondary: 'bg-fill/[0.14] text-foreground hover:bg-fill/20',
        tinted: 'bg-accent text-accent-foreground hover:brightness-95',
        ghost: 'text-foreground hover:bg-fill/10',
        info: 'bg-info text-info-foreground hover:bg-info/90',
        link: 'h-auto text-accent-foreground underline-offset-4 hover:underline px-0 min-h-0',
      },
      size: {
        // 32 padrão, 28 sm, 40 lg; no celular a área de toque continua em 44.
        default: 'min-h-8 px-3 py-1 max-lg:min-h-11',
        sm: 'min-h-7 px-2.5 py-0.5 text-[13px] max-lg:min-h-11',
        lg: 'min-h-10 rounded-[10px] px-4 py-2 text-[15px]',
        icon: 'h-8 w-8 max-lg:h-11 max-lg:w-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  }
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };
