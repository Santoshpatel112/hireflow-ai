import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          crimson: '#D32A43',
          crimsonHover: '#B82037',
          plum: '#280B27',
          plumLight: '#491032',
          lavender: '#F9F5FA',
          surfaceSubtle: '#F3ECF5',
        },
        border: 'var(--border-hairline)',
        background: 'var(--bg-canvas)',
        foreground: 'var(--text-primary)',
        card: {
          DEFAULT: 'var(--bg-surface)',
          foreground: 'var(--text-primary)',
        },
        muted: {
          DEFAULT: 'var(--bg-surface-subtle)',
          foreground: 'var(--text-muted)',
        },
        primary: {
          DEFAULT: 'var(--brand-primary)',
          foreground: '#FFFFFF',
        },
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1rem',
      },
    },
  },
  plugins: [],
};

export default config;
