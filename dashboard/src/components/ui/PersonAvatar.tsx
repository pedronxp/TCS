import { cn } from '@/lib/utils';

const TILES = ['bg-tile-blue', 'bg-tile-indigo', 'bg-tile-purple', 'bg-tile-teal', 'bg-tile-green', 'bg-tile-orange', 'bg-tile-red', 'bg-tile-pink'];

function personInitials(name: string) {
  const parts = name.replace(/@.*/, '').trim().split(/[\s._-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toLocaleUpperCase('pt-BR') || '?';
}

/**
 * Avatar com iniciais (web_kit: círculo de 30 px na tabela). A cor vem do nome, sempre a
 * mesma para a mesma pessoa; só decora, o nome fica escrito ao lado.
 */
export function PersonAvatar({ name, size = 30, className }: { name: string; size?: number; className?: string }) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className={cn('grid shrink-0 place-items-center rounded-full font-semibold text-white dark:text-black', TILES[hash % TILES.length], className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {personInitials(name)}
    </span>
  );
}
