import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// STATIC_DEMO=1 builds the public GitHub Pages demo: no server, the case rules run in the browser.
const demo = process.env.STATIC_DEMO === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** @type {import('next').NextConfig} */
export default {
  outputFileTracingRoot: here,
  devIndicators: false,
  serverExternalPackages: ["fast-formula-parser", "pdf-parse", "exceljs", "mupdf", "tesseract.js"],
  ...(demo ? { output: "export", basePath, trailingSlash: true, images: { unoptimized: true } } : {}),
};
