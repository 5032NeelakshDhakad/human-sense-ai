/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        surface: {
          0: '#0B0D12',
          1: '#10131A',
          2: '#151923',
          3: '#1B202C',
          4: '#232938',
        },
        accent: {
          violet: '#8B5CF6',
          cyan: '#06B6D4',
        },
      },
    },
  },
  plugins: [],
};
