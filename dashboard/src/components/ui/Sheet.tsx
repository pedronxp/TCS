import { forwardRef, type ComponentPropsWithoutRef, type ElementRef, type HTMLAttributes } from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;
const SheetPortal = SheetPrimitive.Portal;
const SheetOverlay = forwardRef<ElementRef<typeof SheetPrimitive.Overlay>, ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>>(({ className, ...props }, ref) => <SheetPrimitive.Overlay ref={ref} className={cn('fixed inset-0 z-50 bg-black/40 dark:bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150 [animation-timing-function:var(--motion-ease-out)] motion-reduce:animate-none', className)} {...props} />);
const sheetVariants = cva('fixed z-50 gap-4 bg-card p-6 shadow-[0_24px_64px_rgba(0,0,0,0.24)] data-[state=open]:animate-in data-[state=open]:duration-200 data-[state=closed]:animate-out data-[state=closed]:duration-150 [animation-timing-function:var(--motion-ease-drawer)] motion-reduce:animate-none', { variants: { side: { top: 'inset-x-0 top-0 border-b data-[state=open]:slide-in-from-top-full data-[state=closed]:slide-out-to-top-full', bottom: 'inset-x-0 bottom-0 border-t data-[state=open]:slide-in-from-bottom-full data-[state=closed]:slide-out-to-bottom-full', left: 'inset-y-0 left-0 h-full w-3/4 border-r data-[state=open]:slide-in-from-left-full data-[state=closed]:slide-out-to-left-full sm:max-w-sm', right: 'inset-y-0 right-0 h-full w-3/4 border-l data-[state=open]:slide-in-from-right-full data-[state=closed]:slide-out-to-right-full sm:max-w-sm' } }, defaultVariants: { side: 'right' } });
interface SheetContentProps extends ComponentPropsWithoutRef<typeof SheetPrimitive.Content>, VariantProps<typeof sheetVariants> {}
const SheetContent = forwardRef<ElementRef<typeof SheetPrimitive.Content>, SheetContentProps>(({ side = 'right', className, children, ...props }, ref) => <SheetPortal><SheetOverlay /><SheetPrimitive.Content ref={ref} className={cn(sheetVariants({ side }), className)} {...props}>{children}<SheetPrimitive.Close className="absolute right-4 top-4 rounded-md opacity-70 focus:outline-none focus:ring-2 focus:ring-ring"><X className="h-4 w-4" /><span className="sr-only">Fechar</span></SheetPrimitive.Close></SheetPrimitive.Content></SheetPortal>);
const SheetHeader = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => <div className={cn('flex flex-col space-y-2 text-left', className)} {...props} />;
const SheetFooter = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => <div className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)} {...props} />;
const SheetTitle = forwardRef<ElementRef<typeof SheetPrimitive.Title>, ComponentPropsWithoutRef<typeof SheetPrimitive.Title>>(({ className, ...props }, ref) => <SheetPrimitive.Title ref={ref} className={cn('text-[17px] font-semibold leading-[22px] text-foreground', className)} {...props} />);
const SheetDescription = forwardRef<ElementRef<typeof SheetPrimitive.Description>, ComponentPropsWithoutRef<typeof SheetPrimitive.Description>>(({ className, ...props }, ref) => <SheetPrimitive.Description ref={ref} className={cn('text-sm text-muted-foreground', className)} {...props} />);
export { Sheet, SheetPortal, SheetOverlay, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription };
