/* eslint-disable react-refresh/only-export-components */
import { Bar, BarChart, Cell, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis } from 'recharts';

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
    <div className="h-60" role="img" aria-label={`Vistorias por mês: ${series.map((point) => `${monthLabel(point.mes)} ${point.vistorias}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={series.map((point, index) => ({ mes: monthLabel(point.mes), vistorias: point.vistorias, rotulo: index === 0 || index === series.length - 1 ? point.vistorias.toLocaleString('pt-BR') : '' }))} margin={{ top: 22, right: 0, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="hsl(var(--hairline))" />
          <XAxis dataKey="mes" tickLine={false} axisLine={{ stroke: 'hsl(var(--hairline))' }} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
          <Tooltip cursor={{ fill: 'rgb(120 120 128 / 0.08)' }} contentStyle={{ borderRadius: 10, border: 0, boxShadow: '0 12px 40px rgba(0,0,0,0.18), 0 0 0 0.5px rgba(0,0,0,0.08)', background: 'hsl(var(--popover))', color: 'hsl(var(--popover-foreground))' }} />
          <Bar dataKey="vistorias" name="Vistorias" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {series.map((point, index) => <Cell key={point.mes} fill={index === series.length - 1 ? 'hsl(var(--primary))' : 'rgb(120 120 128 / 0.2)'} />)}
            <LabelList dataKey="rotulo" position="top" offset={6} style={{ fontSize: 11, fontWeight: 600, fill: 'hsl(var(--foreground))' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
