import { KpiCard, type KpiTone } from '@/components/ui/KpiCard';
import type { IconComponent } from '@/components/icons/TcsSymbols';

// Atalho antigo: o indicador agora é um só (ui/KpiCard), igual ao da prancha.
export function MetricCard({
  label,
  value,
  icon,
  trend,
  hint,
  tone = 'blue',
  className,
}: {
  label: string;
  value: string | number;
  icon?: IconComponent;
  trend?: number;
  hint?: string;
  tone?: KpiTone;
  className?: string;
}) {
  const hasTrend = typeof trend === 'number';
  return (
    <KpiCard
      label={label}
      value={value}
      icon={icon}
      tone={tone}
      delta={hasTrend ? `${trend >= 0 ? '+' : '−'}${Math.abs(trend)}%` : undefined}
      deltaTone={hasTrend && trend < 0 ? 'red' : 'green'}
      foot={hint}
      className={className}
    />
  );
}
