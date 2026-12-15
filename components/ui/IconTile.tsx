// components/ui/IconTile.tsx
// Quadrado colorido com ícone branco, como nas listas dos Ajustes do iOS. Cores: tcTile (tokens.json).
import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { tcTile, TcTileColor } from '../../constants/tokens';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

export interface IconTileProps {
  icon: FeatherName;
  color?: TcTileColor;
  /** 30 pt nas listas (padrão), 44 nas apresentações, 64 no topo de formulários. */
  size?: number;
  style?: ViewStyle;
}

export const IconTile = React.memo(function IconTile({ icon, color = 'blue', size = 30, style }: IconTileProps) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: Math.round(size * 0.23), backgroundColor: tcTile[color] },
        style,
      ]}
    >
      <Feather name={icon} size={Math.round(size * 0.53)} color="#FFFFFF" />
    </View>
  );
});

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
