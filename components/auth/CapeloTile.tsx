import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { tcTile } from '../../constants/tokens';

/**
 * Quadrado laranja com o capelo de formatura (Treinamento). O Feather não tem esse ícone,
 * então o desenho vem em SVG, com o mesmo raio e a mesma proporção do IconTile.
 */
export function CapeloTile({ size = 64, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const icone = Math.round(size * 0.53);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.23),
        backgroundColor: tcTile.orange,
        alignItems: 'center',
        justifyContent: 'center',
      }, style]}
    >
      <Svg width={icone} height={icone} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
        <Path d="M22 10v6" />
        <Path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
      </Svg>
    </View>
  );
}
