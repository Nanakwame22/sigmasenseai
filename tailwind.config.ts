import type { Config } from 'tailwindcss';
import twColors from 'tailwindcss/colors';
import plugin from 'tailwindcss/plugin';

// ── Workspace dark mode ──────────────────────────────────────────────────────
// Every colour scale below is read through a CSS variable. In light mode the
// variables hold Tailwind's normal values. Under `html.dark` (set only inside
// the workspace, see src/services/theme.ts) each scale is mirrored: 50 swaps
// with 950, 100 with 900, and so on, and white becomes the dark card surface.
// Because text and background flip together, every existing class keeps its
// contrast in both themes without a `dark:` variant on each element.
type Scale = Record<string, string>;
const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];
const BRAND: Scale = {
  50: '#F4F7F9', 100: '#E5ECF0', 200: '#CBD8DF', 300: '#A9BCC6', 400: '#7F97A3',
  500: '#5C7480', 600: '#435A66', 700: '#30444F', 800: '#1D2F38', 900: '#0B1F29', 950: '#061218',
};
const SCALES: Record<string, Scale> = {
  slate: twColors.slate, red: twColors.red, orange: twColors.orange, amber: twColors.amber,
  yellow: twColors.yellow, lime: twColors.lime, green: twColors.green, emerald: twColors.emerald,
  teal: twColors.teal, cyan: twColors.cyan, sky: twColors.sky, blue: twColors.blue,
  indigo: twColors.indigo, rose: twColors.rose, brand: BRAND,
};
const rgb = (hex: string) => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).join(' ');
};
const ref = (name: string): Scale =>
  Object.fromEntries(SHADES.map((s) => [s, `rgb(var(--c-${name}-${s}) / <alpha-value>)`]));
const themeVars = (dark: boolean) => {
  const vars: Record<string, string> = {};
  for (const [name, scale] of Object.entries(SCALES)) {
    SHADES.forEach((s, i) => { vars[`--c-${name}-${s}`] = rgb(scale[dark ? SHADES[SHADES.length - 1 - i] : s]); });
  }
  // Card surface, page background and the default border.
  vars['--c-white'] = dark ? rgb('#0F1722') : '255 255 255';
  vars['--c-page'] = dark ? rgb('#080D14') : rgb('#F8FAFC');
  vars['--c-line'] = dark ? rgb('#1E2836') : rgb('#E4E9F0');
  return vars;
};
const themePlugin = plugin(({ addBase }) => {
  addBase({
    ':root': themeVars(false),
    'html.dark': { ...themeVars(true), colorScheme: 'dark' },
    // Sections designed dark in both themes (hero decks) keep their colours.
    'html.dark .theme-static': { ...themeVars(false), colorScheme: 'light' },
  });
});

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Premium Color System
        // ── Workspace token retune (UI/UX Pro Max, Swiss minimal + brand cyan) ──
        // One neutral family: every `gray-*` class now renders the `slate` scale.
        slate: ref('slate'),
        gray: ref('slate'),
        red: ref('red'), orange: ref('orange'), amber: ref('amber'), yellow: ref('yellow'), lime: ref('lime'),
        green: ref('green'), emerald: ref('emerald'), teal: ref('teal'), cyan: ref('cyan'), sky: ref('sky'),
        blue: ref('blue'), indigo: ref('indigo'), rose: ref('rose'),
        white: 'rgb(var(--c-white) / <alpha-value>)',
        page: 'rgb(var(--c-page) / <alpha-value>)',
        // Calm corporate indigo instead of AI purple/pink; still a distinct category hue.
        purple: ref('indigo'),
        violet: ref('indigo'),
        fuchsia: ref('indigo'),
        pink: ref('rose'),
        // Legacy brand neutrals retuned to the ink-slate used on the website.
        brand: ref('brand'),
        // Legacy accent palettes mapped onto the brand cyan.
        sapphire: ref('cyan'),
        ai: ref('cyan'),
        background: 'rgb(var(--c-page) / <alpha-value>)',
        ink: { 950: '#05070B', 900: '#0A0E14', 800: '#111722', 700: '#1A2230' },
        // UI/UX Pro Max healthcare palette: calm cyan + health green
        pm: {
          primary: '#0891B2', 'primary-600': '#0E7490', secondary: '#22D3EE', accent: '#059669',
          fg: '#0F2A36', muted: '#475569', surface: '#F8FAFC', line: '#E2E8F0', 'line-dark': 'rgba(255,255,255,0.09)',
        },
        surface: 'rgb(var(--c-white) / <alpha-value>)',
        border: 'rgb(var(--c-line) / <alpha-value>)',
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
  plugins: [themePlugin],
} satisfies Config;
