import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        base: "var(--color-bg-base)",
        surface: "var(--color-surface)",
        subtle: "var(--color-border-subtle)",
        primary: "var(--color-text-primary)",
        muted: "var(--color-text-muted)",
        accent: {
          start: "var(--color-accent-start)",
          end: "var(--color-accent-end)",
          foreground: "var(--color-accent-foreground)",
        },
        brand: {
          50: "var(--color-brand-50)",
          100: "var(--color-brand-100)",
          200: "var(--color-brand-200)",
          300: "var(--color-brand-300)",
          400: "var(--color-brand-400)",
          500: "var(--color-brand-500)",
          600: "var(--color-brand-600)",
          700: "var(--color-brand-700)",
          800: "var(--color-brand-800)",
          900: "var(--color-brand-900)",
        },
      },
      backgroundImage: {
        "accent-gradient": "linear-gradient(115deg, theme('colors.accent.start') 0%, theme('colors.accent.end') 100%)",
      },
      fontFamily: {
        body: ["var(--font-inter)", "sans-serif"],
        display: ["var(--font-poppins)", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
