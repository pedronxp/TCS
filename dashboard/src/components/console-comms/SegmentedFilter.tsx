import { Segmented } from '@/components/ui/Segmented';

/**
 * Atalho das páginas de Comunicação (Mensagens, Avisos push, Comunicados) para o
 * controle segmentado do kit, aceitando opções como pares [valor, rótulo].
 */
export function SegmentedFilter<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <Segmented<T>
      label={label}
      value={value}
      options={options.map(([id, text]) => ({ value: id, label: text }))}
      onChange={onChange}
      className={className}
    />
  );
}
