/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: { '2xl': '1400px' },
    },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
          hover: 'hsl(var(--primary-hover))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          soft: 'hsl(var(--destructive-soft))',
          ink: 'hsl(var(--destructive-ink))',
        },
        /* Alias deprecated: danger-* mapeia para destructive-*.
           Mantido para compatibilidade com páginas ainda não migradas. */
        danger: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          soft: 'hsl(var(--danger-soft))',
          'soft-foreground': 'hsl(var(--destructive))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
          soft: 'hsl(var(--success-soft))',
          'soft-foreground': 'hsl(var(--success-soft-foreground))',
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
          soft: 'hsl(var(--warning-soft))',
          'soft-foreground': 'hsl(var(--warning-soft-foreground))',
        },
        info: {
          DEFAULT: 'hsl(var(--info))',
          foreground: 'hsl(var(--info-foreground))',
          soft: 'hsl(var(--info-soft))',
          'soft-foreground': 'hsl(var(--info-soft-foreground))',
          /* alias deprecated: mapeia para --info (mesmo tom) */
          strong: 'hsl(var(--info-strong))',
          'strong-foreground': 'hsl(var(--info-foreground))',
        },
        /* Status backgrounds — mantidos para compatibilidade com Tailwind */
        status: {
          success: 'hsl(var(--success-soft))',
          warning: 'hsl(var(--warning-soft))',
          danger: 'hsl(var(--destructive-soft))',
        },
        /* === Aliases deprecated (compatibilidade) ===
           Mapeiam nomes antigos para os novos tokens em index.css.
           Não usar em código novo; remover conforme migração das páginas. */
        warm: {
          DEFAULT: 'hsl(var(--warm))',
          foreground: 'hsl(var(--warm-foreground))',
          soft: 'hsl(var(--warm-soft))',
        },
        ink: {
          DEFAULT: 'hsl(var(--ink))',
          panel: 'hsl(var(--ink-panel))',
          border: 'hsl(var(--ink-border))',
        },
        commercial: {
          section: 'hsl(var(--commercial-section))',
        },
        // Cinza de preenchimento Apple (rgba(120,120,128,a)): botão secundário, busca, segmentado.
        fill: 'rgb(120 120 128 / <alpha-value>)',
        bar: 'hsl(var(--bar))',
        'bar-line': 'hsl(var(--bar-line))',
        hairline: 'hsl(var(--hairline))',
        tile: {
          blue: 'var(--tile-blue)', indigo: 'var(--tile-indigo)', purple: 'var(--tile-purple)', teal: 'var(--tile-teal)',
          green: 'var(--tile-green)', orange: 'var(--tile-orange)', red: 'var(--tile-red)', pink: 'var(--tile-pink)', gray: 'var(--tile-gray)',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
        risk: {
          r1: 'hsl(var(--risk-r1))',
          r2: 'hsl(var(--risk-r2))',
          r3: 'hsl(var(--risk-r3))',
          r4: 'hsl(var(--risk-r4))',
        },
        chart: {
          1: 'hsl(var(--chart-1))',
          2: 'hsl(var(--chart-2))',
          3: 'hsl(var(--chart-3))',
          4: 'hsl(var(--chart-4))',
          5: 'hsl(var(--chart-5))',
        },
      },
      borderRadius: {
        sm: '0.375rem',
        md: '0.625rem',
        lg: '0.75rem',
        xl: '1rem',
        '2xl': '1.25rem',
      },
      fontFamily: {
        // Design V4: fonte do sistema (SF no Apple, Segoe UI no Windows). Números grandes em ROUNDED; códigos em MONO.
        sans: ['-apple-system', '"SF Pro Text"', '"SF Pro Display"', 'system-ui', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['-apple-system', '"SF Pro Display"', '"SF Pro Text"', 'system-ui', '"Segoe UI"', 'Roboto', 'sans-serif'],
        rounded: ['ui-rounded', '"SF Pro Rounded"', '-apple-system', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        preview: 'var(--shadow-preview)',
      },
      keyframes: {
        'accordion-down': { from: { height: '0' }, to: { height: 'var(--radix-accordion-content-height)' } },
        'accordion-up': { from: { height: 'var(--radix-accordion-content-height)' }, to: { height: '0' } },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
