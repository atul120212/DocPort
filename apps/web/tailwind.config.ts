import type { Config } from 'tailwindcss';

const srcGlob = `${__dirname.replace(/\\/g, '/')}/src/**/*.{js,ts,jsx,tsx,mdx}`;

const config: Config = {
  content: [srcGlob],
  theme: {
    extend: {
      colors: {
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
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
