/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  blocklist: ['[-:–—·\\s]'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          DEFAULT: '#09090B',
          950: '#09090B',
          surface: 'rgba(9, 9, 11, 0.88)',
          border: 'rgba(255, 255, 255, 0.08)',
        },
        shikai: {
          DEFAULT: '#00D2FF',
          400: '#33DBFF',
          500: '#00D2FF',
          600: '#00A8CC',
          glow: 'rgba(0, 210, 255, 0.28)',
          subtle: 'rgba(0, 210, 255, 0.12)',
        },
        bankai: {
          DEFAULT: '#E11D48',
          flash: '#FF003C',
          500: '#E11D48',
          600: '#BE123C',
          glow: 'rgba(225, 29, 72, 0.34)',
          subtle: 'rgba(225, 29, 72, 0.14)',
        },
        reiatsu: {
          primary: '#F8FAFC',
          secondary: '#94A3B8',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '"Segoe UI Variable Text"',
          '"Segoe UI"',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
        mono: [
          '"JetBrains Mono"',
          '"Cascadia Code"',
          'ui-monospace',
          'SFMono-Regular',
          'Consolas',
          'monospace',
        ],
      },
      boxShadow: {
        island: '0 14px 36px -8px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08)',
        'aura-shikai': '0 0 22px -4px rgba(0, 210, 255, 0.28), 0 14px 36px -8px rgba(0, 0, 0, 0.72)',
        'aura-bankai': '0 0 26px -4px rgba(225, 29, 72, 0.36), 0 14px 36px -8px rgba(0, 0, 0, 0.78)',
      },
      keyframes: {
        'bankai-breath': {
          '0%, 100%': { opacity: '0.45' },
          '50%': { opacity: '0.92' },
        },
      },
      animation: {
        'bankai-breath': 'bankai-breath 4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
