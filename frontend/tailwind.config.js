/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          950: "#0d1f35",
          900: "#1F3A5F",
          800: "#274b7a",
          700: "#2f5d96",
          600: "#3a72b8",
          500: "#4a8fd4",
          400: "#6aaee0",
          300: "#93c8ec",
          200: "#c2e1f5",
          100: "#e8f4fb",
          50:  "#f3f9fd",
        },
      },
      fontFamily: {
        heading: ["Roboto", "sans-serif"],
        body:    ["Inter",  "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 3px 0 rgb(0 0 0 / .08), 0 1px 2px -1px rgb(0 0 0 / .06)",
      },
    },
  },
  plugins: [],
};
