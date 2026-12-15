import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';

const ITEMS = [
  { to: '/app/ia', label: 'Visão geral', end: true },
  { to: '/app/ia/chaves', label: 'Chaves de API', end: false },
  { to: '/app/ia/agente', label: 'Agente WhatsApp', end: false },
  { to: '/app/ia/rollout', label: 'Liberação', end: false },
  { to: '/app/ia/acessos', label: 'Acessos', end: false },
  { to: '/app/ia/logs', label: 'Uso e sessões', end: false },
];

export function IaNav() {
  return (
    <nav aria-label="Módulo IA" className="flex flex-wrap gap-1 rounded-lg bg-foreground/[0.06] p-0.5">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cn(
              'h-8 rounded-md px-3 py-1.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
              isActive
                ? 'bg-card font-semibold text-foreground shadow-sm'
                : 'font-medium text-foreground/80 hover:text-foreground',
            )}
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
