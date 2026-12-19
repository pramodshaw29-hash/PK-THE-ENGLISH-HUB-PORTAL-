import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { savePdfFileBytes } from './smartboardStorage';
import type { SmartboardSlide } from '../types';

// Vite / Netlify-safe bundled worker (never fails silently on CDN or offline networks)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfDocumentProxy = pdfjsLib.PDFDocumentProxy;

export async function openPdfFromBytes(bytes: ArrayBuffer): Promise<PdfDocumentProxy> {
  // Always pass a copy so pdf.js worker transfer doesn't detach the caller's buffer
  const copy = new Uint8Array(bytes.slice(0));
  return pdfjsLib.getDocument({ data: copy }).promise;
}

export interface ImportedPdfResult {
  pdfDoc: PdfDocumentProxy;
  slides: SmartboardSlide[];
  fileName: string;
  pageCount: number;
}

/**
 * Single shared PDF import pipeline used by BOTH Smartboard and Visual Answer Key Setup.
 * - Stores exact raw PDF ArrayBuffer in IndexedDB (for pixel-perfect 1:1 high-DPI rendering).
 * - Renders lightweight thumbnails (scale: 0.35) strictly for quick slide previews.
 */
export async function importQuizPdfFile(
  file: File,
  onProgress?: (current: number, total: number, message: string) => void
): Promise<ImportedPdfResult> {
  onProgress?.(0, 1, 'Reading PDF file...');
  const rawBuffer = await file.arrayBuffer();
  const pdfDoc = await openPdfFromBytes(rawBuffer);
  const total = Math.min(pdfDoc.numPages, 120);

  await savePdfFileBytes(rawBuffer, {
    fileName: file.name,
    pageCount: total,
    updatedAt: Date.now(),
  });

  const cleanTitle = file.name.replace(/\.pdf$/i, '') || 'Quiz PDF';
  const slides: SmartboardSlide[] = [];

  for (let i = 1; i <= total; i += 1) {
    onProgress?.(i, total, `Loading page ${i} / ${total}...`);
    const page = await pdfDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const thumbVp = page.getViewport({ scale: 0.35 });

    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(thumbVp.width));
    off.height = Math.max(1, Math.round(thumbVp.height));
    const ctx = off.getContext('2d');
    let thumbDataUrl = '';
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, off.width, off.height);
      await page.render({ canvasContext: ctx, viewport: thumbVp, canvas: off }).promise;
      thumbDataUrl = off.toDataURL('image/png');
    }

    slides.push({
      pageNumber: i,
      title: `${cleanTitle} — P.${i}`,
      pdfPageIndex: i,
      thumbDataUrl,
      naturalWidth: baseVp.width,
      naturalHeight: baseVp.height,
      bgTheme: 'royal_navy',
      bgPattern: 'dots',
      background: 'dark_navy',
      strokes: [],
      items: [],
    });
  }

  return {
    pdfDoc,
    slides,
    fileName: file.name,
    pageCount: total,
  };
}

export interface RenderedPdfPage {
  canvas: HTMLCanvasElement;
  displayWidth: number;
  displayHeight: number;
  nativeWidth: number;
  nativeHeight: number;
}

/**
 * Renders the EXACT genuine PDF page pixel-for-pixel at ultra-sharp high DPI:
 * - Preserves exact native aspect ratio (object-contain math — zero stretch, zero distortion, zero crop).
 * - Clamps max canvas edge to 4096px for safe mobile Chrome GPU rendering.
 * - Uses white backing canvas underneath so transparent PDFs stay crisp and dot-grid never bleeds through.
 */
export async function renderPdfPageExact(
  pdfDoc: PdfDocumentProxy,
  pageNumber: number,
  availableWidth: number,
  availableHeight: number
): Promise<RenderedPdfPage | null> {
  if (pageNumber < 1 || pageNumber > pdfDoc.numPages) return null;
  const page = await pdfDoc.getPage(pageNumber);
  const vp1 = page.getViewport({ scale: 1 });

  const safeAvailW = Math.max(120, availableWidth);
  const safeAvailH = Math.max(120, availableHeight);

  const dpr =
    typeof window !== 'undefined' ? Math.min(Math.max(window.devicePixelRatio || 1, 2), 3) : 2;
  const fitScale = Math.min(safeAvailW / Math.max(1, vp1.width), safeAvailH / Math.max(1, vp1.height));

  let renderScale = fitScale * dpr;
  const MAX_EDGE = 4096;
  const maxEdge = Math.max(vp1.width * renderScale, vp1.height * renderScale);
  if (maxEdge > MAX_EDGE) {
    renderScale *= MAX_EDGE / maxEdge;
  }

  const vp = page.getViewport({ scale: Math.max(0.25, renderScale) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.min(MAX_EDGE, Math.round(vp.width)));
  canvas.height = Math.max(1, Math.min(MAX_EDGE, Math.round(vp.height)));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Clean white backing so transparent PDF pages stay true & readable on dark boards
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

  return {
    canvas,
    displayWidth: Math.max(1, Math.round(vp1.width * fitScale)),
    displayHeight: Math.max(1, Math.round(vp1.height * fitScale)),
    nativeWidth: vp1.width,
    nativeHeight: vp1.height,
  };
}

/**
 * Backward-compatible wrapper returning just the high-res HTMLCanvasElement.
 */
export async function renderPdfPageHighRes(
  pdfDoc: PdfDocumentProxy,
  pageNumber: number,
  displayWidthPx: number,
  displayHeightPx: number
): Promise<HTMLCanvasElement | null> {
  const res = await renderPdfPageExact(pdfDoc, pageNumber, displayWidthPx, displayHeightPx);
  return res ? res.canvas : null;
}
