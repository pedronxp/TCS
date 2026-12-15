/* eslint-disable react-refresh/only-export-components */
import { Bar, BarChart, Cell, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export type SeriesPoint = { mes: string; vistorias: number };

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthLabel = (value: string) => MONTHS[Number(value.split('-')[1]) - 1] ?? value;

/** Série de 6 meses do `get_owner_analytics`; devolve [] quando a resposta não tem o formato. */
export function parseInspectionSeries(value: unknown): SeriesPoint[] {
  const raw = (value as { series_6m?: unknown } | null | undefined)?.series_6m;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => item as { mes?: unknown; vistorias?: unknown })
    .filter((item): item is SeriesPoint => typeof item.mes === 'string' && typeof item.vistorias === 'number');
}

/** Só o último mês em azul; os anteriores em cinza (prancha Web-Console-Inicio). */
export function MonthlyInspectionsChart({ series }: { series: SeriesPoint[] }) {
  return (
    <div className="h-56" role="img" aria-label={`Vistorias por mês: ${series.map((point) => `${monthLabel(point.mes)} ${point.vistorias}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={series.map((point) => ({ mes: monthLabel(point.mes), vistorias: point.vistorias }))}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="mes" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
          <YAxis tickLine={false} axisLine={false} width={40} tick={{ fontSize: 12 }} />
          <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} />
          <Bar dataKey="vistorias" name="Vistorias" radius={[6, 6, 0, 0]}>
            {series.map((point, index) => <Cell key={point.mes} fill={index === series.length - 1 ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground) / 0.35)'} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
