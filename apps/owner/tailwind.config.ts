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
          primary: "var(--bg-primary, #FFFFFF)",
          secondary: "var(--bg-secondary, #F7F8FA)",
        },
        ink: {
          primary: "var(--text-primary, #111318)",
          secondary: "var(--text-secondary, #747985)",
        },
        accent: {
          DEFAULT: "var(--accent, #2563EB)",
          hover: "var(--accent-hover, #1D4ED8)",
          soft: "var(--accent-soft, #EFF6FF)",
        },
        border: {
          subtle: "var(--border-subtle, #E7E9EE)",
        },
        status: {
          success: "#16A34A",
          warning: "#D97706",
          error: "#DC2626",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "-apple-system", "sans-serif"],
      },
      borderRadius: {
        sm: "6px",
        md: "10px",
        lg: "14px",
        xl: "18px",
      },
      boxShadow: {
        subtle: "0 1px 2px rgba(17, 19, 24, 0.04)",
        card: "0 2px 8px rgba(17, 19, 24, 0.05)",
        modal: "0 16px 40px rgba(17, 19, 24, 0.14)",
      },
    },
  },
  plugins: [],
};

export default config;
