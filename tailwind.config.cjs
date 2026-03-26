// ============================================================================
// File: tailwind.config.cjs
// Version: 20260112-02
// Project: Mercy Signal
// Purpose:
//   Tailwind configuration for Next.js App Router project.
// Notes:
//   - Scans the active src-based app only.
//   - Legacy top-level ./app scan removed.
//   - CommonJS avoids ESM parsing issues.
// ============================================================================

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {},
  },
  plugins: [],
};