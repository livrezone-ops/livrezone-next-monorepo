// Charge et met en cache les fontes Noto Sans (Latin + Arabe) en data URI @font-face
// pour garantir un rendu 100 % hors-ligne sans carrés manquants dans Chromium Alpine.
import { readFile } from "node:fs/promises";
import path from "node:path";

let cachedFontsCss: string | null = null;

const FONT_WEIGHTS: ReadonlyArray<readonly [string, string, number]> = [
  ["NotoSans-Regular.ttf", "NotoSansArabic-Regular.ttf", 400],
  ["NotoSans-SemiBold.ttf", "NotoSansArabic-SemiBold.ttf", 600],
  ["NotoSans-Bold.ttf", "NotoSansArabic-Bold.ttf", 700],
  ["NotoSans-ExtraBold.ttf", "NotoSansArabic-ExtraBold.ttf", 800],
];

async function fontFaceRule(file: string, family: string, weight: number): Promise<string> {
  const p = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "fonts", file);
  const b64 = (await readFile(/*turbopackIgnore: true*/ p)).toString("base64");
  return `@font-face { font-family: '${family}'; src: url(data:font/ttf;base64,${b64}) format('truetype'); font-weight: ${weight}; font-style: normal; font-display: block; }`;
}

export async function loadNotoFontsCss(): Promise<string> {
  if (cachedFontsCss) return cachedFontsCss;
  const rules = await Promise.all(
    FONT_WEIGHTS.flatMap(([latinFile, arabicFile, weight]) => [
      fontFaceRule(latinFile, "NotoSans", weight),
      fontFaceRule(arabicFile, "NotoSansArabic", weight),
    ]),
  );
  cachedFontsCss = rules.join("\n");
  return cachedFontsCss;
}
