import type { Config } from 'tailwindcss';
import twColors from 'tailwindcss/colors';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Premium Color System
        // ── Workspace token retune (UI/UX Pro Max, Swiss minimal + brand cyan) ──
        // One neutral family: every `gray-*` class now renders the `slate` scale.
        gray: twColors.slate,
        // Calm corporate indigo instead of AI purple/pink; still a distinct category hue.
        purple: twColors.indigo,
        violet: twColors.indigo,
        fuchsia: twColors.indigo,
        pink: twColors.rose,
        // Legacy brand neutrals retuned to the ink-slate used on the website.
        brand: {
          50: '#F4F7F9',
          100: '#E5ECF0',
          200: '#CBD8DF',
          300: '#A9BCC6',
          400: '#7F97A3',
          500: '#5C7480',
          600: '#435A66',
          700: '#30444F',
          800: '#1D2F38',
          900: '#0B1F29',
        },
        // Legacy accent palettes mapped onto the brand cyan.
        sapphire: twColors.cyan,
        ai: twColors.cyan,
        background: '#FAFBFC',
        ink: { 950: '#05070B', 900: '#0A0E14', 800: '#111722', 700: '#1A2230' },
        // UI/UX Pro Max healthcare palette: calm cyan + health green
        pm: {
          primary: '#0891B2', 'primary-600': '#0E7490', secondary: '#22D3EE', accent: '#059669',
          fg: '#0F2A36', muted: '#475569', surface: '#F8FAFC', line: '#E2E8F0', 'line-dark': 'rgba(255,255,255,0.09)',
        },
        surface: '#FFFFFF',
        border: '#E4E9F0',
      },
      borderRadius: {
        'premium': '12px',
        'premium-lg': '16px',
        'premium-xl': '20px',
      },
      boxShadow: {
        'elevation-1': '0 1px 3px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.04)',
        'elevation-2': '0 4px 12px rgba(15, 23, 42, 0.10), 0 2px 6px rgba(15, 23, 42, 0.06)',
        'elevation-3': '0 8px 16px rgba(15, 23, 42, 0.12), 0 4px 8px rgba(15, 23, 42, 0.08)',
        'elevation-4': '0 12px 24px rgba(15, 23, 42, 0.12), 0 6px 12px rgba(15, 23, 42, 0.08)',
        'elevation-5': '0 16px 32px rgba(15, 23, 42, 0.14), 0 8px 16px rgba(15, 23, 42, 0.10)',
        'glow-sm': '0 0 10px rgba(56, 190, 201, 0.15)',
        'glow-md': '0 0 20px rgba(56, 190, 201, 0.20)',
        'glow-lg': '0 0 30px rgba(56, 190, 201, 0.25)',
      },
      spacing: {
        '18': '4.5rem',
        '88': '22rem',
      },
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        display: ['"DM Sans"', 'system-ui', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
      },
      fontSize: {
        'kpi-hero': ['48px', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '700' }],
        'kpi-large': ['36px', { lineHeight: '1.2', letterSpacing: '-0.01em', fontWeight: '700' }],
        'kpi-medium': ['28px', { lineHeight: '1.3', letterSpacing: '-0.01em', fontWeight: '600' }],
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-out forwards',
        'slide-up': 'slideUp 0.4s ease-out forwards',
        'scale-in': 'scaleIn 0.3s ease-out forwards',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
