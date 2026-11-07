/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Inter Variable"', 'system-ui', 'sans-serif'] },
      colors: {
        navy: {
          50: '#f3f6fb', 100: '#e3eaf5', 200: '#c4d3ea', 300: '#97b0d8', 400: '#6485bf', 500: '#3f63a3',
          600: '#2f4d86', 700: '#273f6c', 800: '#1d3055', 900: '#14223d', 950: '#0c1527',
        },
        sky: { 50: '#f0f8ff', 100: '#e0f0fe', 200: '#bae0fd', 300: '#7cc4fb', 400: '#38a4f5', 500: '#2b8fe0', 600: '#1b75c4', 700: '#195e9f' },
        accent: { 500: '#6d5ef0', 600: '#5b4bd8' },
      },
      boxShadow: {
        card: '0 1px 2px rgba(20,34,61,0.05), 0 6px 20px -6px rgba(20,34,61,0.08)',
        lift: '0 2px 4px rgba(20,34,61,0.06), 0 18px 40px -12px rgba(20,34,61,0.18)',
        glow: '0 10px 30px -8px rgba(43,143,224,0.45)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #14223d 0%, #1d3055 45%, #1b75c4 130%)',
        'btn-gradient': 'linear-gradient(180deg, #2f4d86 0%, #1d3055 100%)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'pop-in': { '0%': { opacity: '0', transform: 'scale(0.96)' }, '100%': { opacity: '1', transform: 'scale(1)' } },
        shimmer: { '0%': { backgroundPosition: '-400px 0' }, '100%': { backgroundPosition: '400px 0' } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        'toast-in': { '0%': { opacity: '0', transform: 'translateX(24px) scale(0.97)' }, '100%': { opacity: '1', transform: 'translateX(0) scale(1)' } },
        'gradient-shift': { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
        drift: { '0%,100%': { transform: 'translate3d(0,0,0) scale(1)' }, '50%': { transform: 'translate3d(14px,-10px,0) scale(1.08)' } },
        'sheet-up': { '0%': { opacity: '0.6', transform: 'translateY(100%)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        'slide-left': { '0%': { opacity: '0.6', transform: 'translateX(100%)' }, '100%': { opacity: '1', transform: 'translateX(0)' } },
      },
      animation: {
        'fade-up': 'fade-up 0.35s ease-out both',
        'fade-in': 'fade-in 0.25s ease-out both',
        'pop-in': 'pop-in 0.18s ease-out both',
        shimmer: 'shimmer 1.4s linear infinite',
        float: 'float 6s ease-in-out infinite',
        'toast-in': 'toast-in 0.28s cubic-bezier(0.16, 1, 0.3, 1) both',
        'gradient-shift': 'gradient-shift 14s ease-in-out infinite',
        drift: 'drift 9s ease-in-out infinite',
        'sheet-up': 'sheet-up 0.28s cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-left': 'slide-left 0.28s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [],
}
