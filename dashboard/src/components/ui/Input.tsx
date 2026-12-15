import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        'flex h-[30px] w-full rounded-[7px] border-[0.5px] border-input bg-card px-2.5 py-1 text-sm transition-colors duration-150 max-lg:h-11',
        'file:border-0 file:bg-transparent file:text-sm file:font-medium',
        'placeholder:text-muted-foreground/70',
        'focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25 focus-visible:bg-card',
        'disabled:cursor-not-allowed disabled:bg-secondary/60 disabled:text-muted-foreground disabled:opacity-75',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';
