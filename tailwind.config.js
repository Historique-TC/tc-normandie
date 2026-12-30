/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './index.html',
    './assets/js/*.js'
  ],
  theme: {
    extend: {
      colors: {
        twisto: {
          50: '#F0FDF4',
          100: '#DCFCE7',
          200: '#BBF7D0',
          300: '#86EFAC',
          400: '#4ADE80',
          500: '#22C55E',
          600: '#00875A',
          700: '#005F3F',
          800: '#064E3B',
          900: '#022C22',
        }
      }
    }
  },
  plugins: []
};
