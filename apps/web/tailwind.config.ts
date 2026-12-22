import type { Config } from 'tailwindcss';

const config: Config = {
  content: {
    relative: true,
    files: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  },
  theme: {
    extend: {
      colors: {
        emerald: {
          50: '#edfaf7', 100: '#d4f5ee', 200: '#ace9df', 300: '#76d7c8',
          400: '#3cbcad', 500: '#139d90', 600: '#007e74', 700: '#006b64',
          800: '#095954', 900: '#104844',
        },
        brand: {
          50: '#ecfdf5',
          100: '#d1fae5',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          900: '#064e3b',
        },
      },
      fontFamily: {
        sans: ['system-ui', '"Nirmala UI"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
