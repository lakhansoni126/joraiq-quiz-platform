import type { Config } from 'tailwindcss';

// Colours are CSS variables (see globals.css) so the whole UI follows the
// system light/dark setting without dark: variants on every class.
const shades = (name: string, steps: number[]) =>
  Object.fromEntries(steps.map((s) => [s, `rgb(var(--${name}-${s}) / <alpha-value>)`]));

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: 'rgb(var(--surface) / <alpha-value>)',
        // solid button colour: the same in both themes, always used with white text
        accent: { DEFAULT: '#3b55e6', hover: '#2f43c2' },
        danger: { DEFAULT: '#dc2626', hover: '#b91c1c' },
        slate: shades('slate', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        brand: shades('brand', [50, 100, 500, 600, 700]),
        emerald: shades('emerald', [50, 100, 200, 300, 400, 500, 600, 700]),
        red: shades('red', [50, 100, 200, 300, 400, 500, 600, 700]),
        amber: shades('amber', [50, 100, 500, 600, 700]),
      },
    },
  },
  plugins: [],
} satisfies Config;
