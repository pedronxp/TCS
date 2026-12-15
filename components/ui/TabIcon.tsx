// components/ui/TabIcon.tsx
// Ícones da barra de abas que o Feather não tem (documento com linhas, documento com lupa, mapa dobrado, grade 2×2).
// SVG de traço 1,8 em grade 24; a aba ativa ganha um leve preenchimento, como na prancha.
import React from 'react';
import Svg, { Path, Rect, Circle } from 'react-native-svg';

export type TabIconName = 'doc-lines' | 'doc-search' | 'map-fold' | 'grid-2x2';

export function isTabIconName(name: string): name is TabIconName {
  return name === 'doc-lines' || name === 'doc-search' || name === 'map-fold' || name === 'grid-2x2';
}

interface Props { name: TabIconName; size?: number; color: string; active?: boolean }

export function TabIcon({ name, size = 25, color, active = false }: Props) {
  const fill = active ? color : 'none';
  const fillOpacity = active ? 0.16 : 0;
  const common = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === 'doc-lines' && (
        <>
          <Rect x={5} y={3.5} width={14} height={17} rx={2.5} fill={fill} fillOpacity={fillOpacity} {...common} />
          <Path d="M8.5 9h7M8.5 12.5h7M8.5 16h4" {...common} />
        </>
      )}
      {name === 'doc-search' && (
        <>
          <Path d="M13 3.5H8A2.5 2.5 0 0 0 5.5 6v12A2.5 2.5 0 0 0 8 20.5h8a2.5 2.5 0 0 0 2.5-2.5V9z" fill={fill} fillOpacity={fillOpacity} {...common} />
          <Path d="M13 3.5V9h5.5" {...common} />
          <Circle cx={11.5} cy={14.5} r={2.4} {...common} />
          <Path d="M13.3 16.3l1.7 1.7" {...common} />
        </>
      )}
      {name === 'map-fold' && (
        <>
          <Path d="M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5l-5.5 2.5-6-2.5-5.5 2.5z" fill={fill} fillOpacity={fillOpacity} {...common} />
          <Path d="M9 4v13.5M15 6.5V20" {...common} />
        </>
      )}
      {name === 'grid-2x2' && (
        <>
          <Rect x={4} y={4} width={7} height={7} rx={1.8} fill={fill} fillOpacity={fillOpacity} {...common} />
          <Rect x={13} y={4} width={7} height={7} rx={1.8} fill={fill} fillOpacity={fillOpacity} {...common} />
          <Rect x={4} y={13} width={7} height={7} rx={1.8} fill={fill} fillOpacity={fillOpacity} {...common} />
          <Rect x={13} y={13} width={7} height={7} rx={1.8} fill={fill} fillOpacity={fillOpacity} {...common} />
        </>
      )}
    </Svg>
  );
}
