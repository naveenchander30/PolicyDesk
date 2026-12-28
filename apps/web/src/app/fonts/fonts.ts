import localFont from "next/font/local";

// Each family comes in two files. The small second one has the rupee sign and accented letters.
const sans = localFont({
  src: "./hanken-grotesk-latin.woff2",
  weight: "200 900",
  variable: "--sans-latin",
  fallback: ["Arial", "sans-serif"]
});
const sansMore = localFont({
  src: "./hanken-grotesk-latin-ext.woff2",
  weight: "200 900",
  variable: "--sans-more",
  adjustFontFallback: false
});
const serif = localFont({
  src: "./newsreader-italic-latin.woff2",
  weight: "200 800",
  style: "italic",
  variable: "--serif-latin",
  adjustFontFallback: "Times New Roman",
  fallback: ["Georgia", "serif"]
});
const serifMore = localFont({
  src: "./newsreader-italic-latin-ext.woff2",
  weight: "200 800",
  style: "italic",
  variable: "--serif-more",
  adjustFontFallback: false
});

export const fontVariables = [sans, sansMore, serif, serifMore].map((font) => font.variable).join(" ");
