import localFont from "next/font/local";

// The small second file has the rupee sign and accented letters.
const sans = localFont({
  src: "./archivo-latin.woff2",
  weight: "100 900",
  variable: "--sans-latin",
  fallback: ["Arial", "sans-serif"]
});
const sansMore = localFont({
  src: "./archivo-latin-ext.woff2",
  weight: "100 900",
  variable: "--sans-more",
  adjustFontFallback: false
});

export const fontVariables = [sans, sansMore].map((font) => font.variable).join(" ");
