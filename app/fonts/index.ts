import localFont from "next/font/local";

/*
 * The Geist files are cut down to the Latin letters, punctuation and arrows the
 * site uses, in weights 400 to 900. Made from the geist package 1.8.1 with:
 *
 *   fonttools varLib.instancer Geist-Variable.woff2 wght=400:900 -o geist.ttf
 *   pyftsubset geist.ttf --flavor=woff2 \
 *     --layout-features=kern,liga,ccmp,locl,mark,mkmk,tnum \
 *     --unicodes=U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+20AA,U+20AC,U+2122,U+2190-2199,U+2212
 *
 * A character outside that list is drawn in the device's own font.
 */
export const geistSans = localFont({
  src: "./geist-latin-wght-normal.woff2",
  variable: "--font-geist-sans",
  weight: "400 900",
  display: "swap",
});

/** Used for small labels only, so it must not compete with the text for the first download. */
export const geistMono = localFont({
  src: "./geist-mono-latin-wght-normal.woff2",
  variable: "--font-geist-mono",
  weight: "400 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace"],
});

/**
 * Geist has no Hebrew letters. Without a Hebrew face of our own, each device
 * picks one, and a device without Arial picks a serif.
 *
 * The file is the Hebrew subset of Heebo (@fontsource-variable/heebo 5.3.1).
 * unicode-range leaves Latin text to Geist, and the Arial fallback is off
 * because it would answer for Latin text before Geist is asked.
 */
export const hebrewFont = localFont({
  src: "./heebo-hebrew-wght-normal.woff2",
  variable: "--font-heebo",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value: "U+0307-0308, U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F",
    },
  ],
});
