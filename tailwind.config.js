/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        p9: {
          bg: '#09090B',
          surface: '#171116',
          'surface-elevated': '#1F161D',
          crimson: 'rgb(var(--p9-secondary-rgb) / <alpha-value>)',
          accent: 'rgb(var(--p9-primary-rgb) / <alpha-value>)',
          text: '#FFFFFF',
          muted: '#A1A1AA',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'Plus Jakarta Sans',
          'Segoe UI',
          'Roboto',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
      boxShadow: {
        'tv-focus': '0 0 0 3px rgb(var(--p9-primary-rgb)), 0 0 24px rgb(var(--p9-primary-rgb) / 0.45)',
        'crimson-glow': '0 10px 35px -10px rgb(var(--p9-primary-rgb) / 0.45)',
      },
    },
  },
  plugins: [],
};
