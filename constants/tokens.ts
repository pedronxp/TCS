/**
 * TCS · Design System 5.1.0 ("TCS Campo") — constantes geradas.
 *
 * NÃO EDITE ESTE ARQUIVO. Fonte: design-tokens/tokens.json
 * Gerado por: node design-tokens/build.mjs
 * Importado por constants/Colors.ts, constants/Spacing.ts e constants/Typography.ts.
 */

export const TOKENS_VERSION = "5.1.0";
export const TOKENS_SOURCE_SHA256 = "6a42eb370a8db975fd526475c7cfd71c336d12567840684556c4577798d4ace9";

export const tcLight = {
  "canvas": "#F2F2F7",
  "surface": "#FFFFFF",
  "sunken": "#E5E5EA",
  "field": "#F5F5F7",
  "border": "#D1D1D6",
  "borderStrong": "#8A8A8E",
  "divider": "#E5E5EA",
  "text": "#111114",
  "textSecondary": "#5E5E66",
  "textTertiary": "#6C6C72",
  "primary": "#0B5CD5",
  "primaryPressed": "#0848A8",
  "primarySubtle": "#E7EFFC",
  "primaryInk": "#0A53C0",
  "onPrimary": "#FFFFFF",
  "focus": "#0B5CD5",
  "success": "#1E7A4A",
  "successSubtle": "#E3F2E9",
  "successInk": "#1E6B42",
  "warning": "#E0A800",
  "warningSubtle": "#FFF3D6",
  "warningInk": "#875500",
  "danger": "#C62A21",
  "dangerPressed": "#A3221B",
  "dangerSubtle": "#FBE2E0",
  "dangerInk": "#B42318",
  "onDanger": "#FFFFFF",
  "overlay": "rgba(0,0,0,0.4)"
} as const;

export const tcDark = {
  "canvas": "#000000",
  "surface": "#1C1C1E",
  "sunken": "#2C2C2E",
  "field": "#2C2C2E",
  "border": "#38383A",
  "borderStrong": "#7C7C80",
  "divider": "#2C2C2E",
  "text": "#FFFFFF",
  "textSecondary": "#AEAEB2",
  "textTertiary": "#98989F",
  "primary": "#5AAEFF",
  "primaryPressed": "#3D97F0",
  "primarySubtle": "#0E2747",
  "primaryInk": "#7DBDFF",
  "onPrimary": "#06182F",
  "focus": "#5AAEFF",
  "success": "#3FA672",
  "successSubtle": "#12291D",
  "successInk": "#6FD39A",
  "warning": "#F2C230",
  "warningSubtle": "#2E2610",
  "warningInk": "#F5CF5A",
  "danger": "#D93A2F",
  "dangerPressed": "#B92E25",
  "dangerSubtle": "#3A1A18",
  "dangerInk": "#FF8A80",
  "onDanger": "#FFFFFF",
  "overlay": "rgba(0,0,0,0.6)"
} as const;

export const tcRisk = {
  "r1": {
    "label": "Risco baixo",
    "fill": "#1E7A4A",
    "onFill": "#FFFFFF",
    "outline": "#1E7A4A",
    "light": {
      "subtle": "#E3F2E9",
      "ink": "#145C37"
    },
    "dark": {
      "subtle": "#12291D",
      "ink": "#6FD39A"
    }
  },
  "r2": {
    "label": "Risco médio",
    "fill": "#F2C230",
    "onFill": "#2B2000",
    "outline": "#A67C00",
    "light": {
      "subtle": "#FCF1CC",
      "ink": "#6B4E00"
    },
    "dark": {
      "subtle": "#2E2610",
      "ink": "#F5CF5A"
    }
  },
  "r3": {
    "label": "Risco alto",
    "fill": "#DF6510",
    "onFill": "#1F0E00",
    "outline": "#DF6510",
    "light": {
      "subtle": "#FDE8D6",
      "ink": "#9A3F00"
    },
    "dark": {
      "subtle": "#33200F",
      "ink": "#FFA766"
    }
  },
  "r4": {
    "label": "Risco muito alto",
    "fill": "#C62A21",
    "onFill": "#FFFFFF",
    "outline": "#C62A21",
    "light": {
      "subtle": "#FBE2E0",
      "ink": "#9B1C14"
    },
    "dark": {
      "subtle": "#3A1A18",
      "ink": "#FF8A80"
    }
  }
} as const;

export const tcTile = {
  "blue": "#0B5CD5",
  "indigo": "#4B48C8",
  "purple": "#7A3FC2",
  "teal": "#0F766E",
  "green": "#1E7A4A",
  "orange": "#C2410C",
  "red": "#C62A21",
  "pink": "#B8326A",
  "gray": "#5E5E66",
  "graphite": "#3A3A40",
  "brown": "#7A5A3A"
} as const;

export type TcTileColor = keyof typeof tcTile;

export const tcFont = {
  "sans": "system",
  "mono": {
    "ios": "Menlo",
    "android": "monospace",
    "default": "monospace"
  }
} as const;

export const tcFontSize = {
  "xs": 11,
  "sm": 12,
  "base": 15,
  "md": 17,
  "lg": 18,
  "xl": 20,
  "2xl": 24,
  "3xl": 28,
  "4xl": 32
} as const;

export const tcType = {
  "largeTitle": {
    "size": 34,
    "weight": "700",
    "lineHeight": 41,
    "tracking": 0.37
  },
  "title1": {
    "size": 28,
    "weight": "700",
    "lineHeight": 34,
    "tracking": 0.36
  },
  "title2": {
    "size": 22,
    "weight": "700",
    "lineHeight": 28,
    "tracking": 0.35
  },
  "title3": {
    "size": 20,
    "weight": "600",
    "lineHeight": 25,
    "tracking": 0.38
  },
  "headline": {
    "size": 17,
    "weight": "600",
    "lineHeight": 22,
    "tracking": -0.41
  },
  "body": {
    "size": 17,
    "weight": "400",
    "lineHeight": 22,
    "tracking": -0.41
  },
  "callout": {
    "size": 16,
    "weight": "400",
    "lineHeight": 21,
    "tracking": -0.32
  },
  "subhead": {
    "size": 15,
    "weight": "400",
    "lineHeight": 20,
    "tracking": -0.24
  },
  "footnote": {
    "size": 13,
    "weight": "400",
    "lineHeight": 18,
    "tracking": -0.08
  },
  "label": {
    "size": 13,
    "weight": "400",
    "lineHeight": 18,
    "tracking": -0.08
  },
  "caption": {
    "size": 12,
    "weight": "400",
    "lineHeight": 16,
    "tracking": 0
  },
  "caption2": {
    "size": 11,
    "weight": "400",
    "lineHeight": 13,
    "tracking": 0.07
  },
  "data": {
    "size": 28,
    "weight": "700",
    "lineHeight": 34,
    "tracking": 0.36
  }
} as const;

export const tcSpace = {
  "0": 0,
  "1": 4,
  "2": 8,
  "3": 12,
  "4": 16,
  "5": 20,
  "6": 24,
  "8": 32,
  "10": 40,
  "12": 48,
  "16": 64
} as const;

export const tcRadius = {
  "xs": 4,
  "sm": 6,
  "md": 10,
  "lg": 12,
  "xl": 16,
  "full": 999
} as const;

export const tcSize = {
  "touchMin": 44,
  "touch": 48,
  "touchField": 50,
  "wizardOption": 64,
  "input": 52,
  "iconSm": 16,
  "iconMd": 20,
  "iconLg": 24,
  "hitSlop": 12,
  "riskBlock": 36,
  "sectionGap": 8
} as const;

export const tcElevation = {
  "none": 0,
  "sheet": 16
} as const;

export const tcMotion = {
  "press": 120,
  "select": 180,
  "step": 320,
  "sheet": 380,
  "banner": 350,
  "progress": 450,
  "pressScale": 0.98,
  "push": 420,
  "menu": 220
} as const;

export const tcFontScale = {
  "control": 1.3,
  "fixedCta": 1.2
} as const;

export type TcRiskLevel = keyof typeof tcRisk;
