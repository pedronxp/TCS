import { Toaster as Sonner, type ToasterProps } from 'sonner';

export function Toaster(props: ToasterProps) {
  return <Sonner theme={document.documentElement.classList.contains('dark') ? 'dark' : 'light'} className="toaster group" toastOptions={{ classNames: { toast: 'group toast bg-background text-foreground border-border shadow-lg', description: 'text-muted-foreground', actionButton: 'bg-primary text-primary-foreground', cancelButton: 'bg-muted text-muted-foreground' } }} {...props} />;
}
