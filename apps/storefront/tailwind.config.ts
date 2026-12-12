import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/**/*.{ts,tsx}",
    "../../packages/ui/src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: "rgb(var(--bg-primary-rgb, 255 255 255) / <alpha-value>)",
          secondary: "rgb(var(--bg-secondary-rgb, 248 248 247) / <alpha-value>)",
          tertiary: "rgb(var(--bg-tertiary-rgb, 241 241 238) / <alpha-value>)",
        },
        ink: {
          primary: "rgb(var(--text-primary-rgb, 15 17 21) / <alpha-value>)",
          secondary: "rgb(var(--text-secondary-rgb, 82 88 102) / <alpha-value>)",
          muted: "rgb(var(--text-muted-rgb, 100 106 120) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--accent-rgb, 29 78 216) / <alpha-value>)",
          hover: "rgb(var(--accent-hover-rgb, 25 67 186) / <alpha-value>)",
          soft: "rgb(var(--accent-soft-rgb, 237 241 252) / <alpha-value>)",
        },
        border: {
          subtle: "rgb(var(--border-subtle-rgb, 229 231 235) / <alpha-value>)",
          strong: "rgb(var(--border-strong-rgb, 209 213 219) / <alpha-value>)",
        },
        status: {
          success: "rgb(var(--status-success-rgb, 21 128 61) / <alpha-value>)",
          warning: "rgb(var(--status-warning-rgb, 180 83 9) / <alpha-value>)",
          error: "rgb(var(--status-error-rgb, 220 38 38) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "Inter",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        display: [
          "var(--font-display)",
          "var(--font-inter)",
          "Plus Jakarta Sans",
          "Inter",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        editorial: [
          "var(--font-editorial)",
          "Barlow Condensed",
          "var(--font-display)",
          "system-ui",
          "sans-serif",
        ],
        serif: [
          "var(--font-serif)",
          "Playfair Display",
          "Georgia",
          "serif",
        ],
        mono: [
          "var(--font-mono)",
          "Space Mono",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      borderRadius: {
        sm: "6px",
        md: "8px",
        lg: "12px",
        xl: "16px",
      },
      boxShadow: {
        subtle:
          "0 1px 2px rgba(11, 23, 54, 0.05), 0 1px 1px rgba(11, 23, 54, 0.02)",
        card: "0 1px 2px rgba(11, 23, 54, 0.05), 0 8px 22px -6px rgba(11, 23, 54, 0.08), 0 2px 8px -2px rgba(29, 78, 216, 0.05)",
        elevated:
          "0 2px 6px rgba(11, 23, 54, 0.05), 0 16px 36px -8px rgba(11, 23, 54, 0.12), 0 6px 16px -4px rgba(29, 78, 216, 0.10)",
        floating:
          "0 4px 12px rgba(11, 23, 54, 0.06), 0 22px 48px -12px rgba(11, 23, 54, 0.16), 0 8px 20px -6px rgba(29, 78, 216, 0.12)",
        modal:
          "0 6px 18px rgba(11, 23, 54, 0.08), 0 28px 64px -12px rgba(11, 23, 54, 0.22)",
        "glow-accent":
          "0 10px 28px -6px rgba(29, 78, 216, 0.32), 0 4px 12px -2px rgba(29, 78, 216, 0.18)",
        editorial:
          "5px 5px 0px rgba(29, 78, 216, 0.15), 0 14px 30px -8px rgba(11, 23, 54, 0.11)",
        "editorial-hover":
          "7px 7px 0px rgba(29, 78, 216, 0.26), 0 22px 42px -10px rgba(29, 78, 216, 0.20)",
        "editorial-lg":
          "8px 8px 0px rgba(29, 78, 216, 0.17), 0 26px 56px -14px rgba(11, 23, 54, 0.15), 0 8px 20px -6px rgba(29, 78, 216, 0.10)",
      },
    },
  },
  plugins: [],
};

export default config;
