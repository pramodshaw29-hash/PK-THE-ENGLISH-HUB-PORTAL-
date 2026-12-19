import type { SmartboardSlide } from '../types';

const DB_NAME = 'pk_smartboard_db';
const DB_VERSION = 2;
const STORE_NAME = 'slides_store';
const PDF_STORE_NAME = 'pdf_files_store';
const RECORD_KEY = 'current_deck_v2';
const PDF_BLOB_KEY = 'current_pdf_bytes_v1';
const PDF_META_KEY = 'current_pdf_meta_v1';
const LS_FALLBACK_KEY = 'pk_smartboard_slides_v2';

export interface StoredPdfMeta {
  fileName: string;
  pageCount: number;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(PDF_STORE_NAME)) {
        db.createObjectStore(PDF_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSmartboardSlides(slides: SmartboardSlide[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(slides, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable — fall back to lightweight localStorage below
  }

  // Strictly NEVER dump full high-res PDF pages into localStorage; save lightweight metadata/vectors only
  try {
    const lightweight = slides.map((s) => ({
      ...s,
      imageDataUrl: s.pdfPageIndex ? undefined : s.imageDataUrl,
      thumbDataUrl: undefined,
      customBgImageUrl: undefined,
    }));
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(lightweight));
  } catch {
    try {
      const minimal = slides.map((s) => ({
        ...s,
        imageDataUrl: undefined,
        thumbDataUrl: undefined,
        customBgImageUrl: undefined,
      }));
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(minimal));
    } catch {
      // ignore storage quota
    }
  }
}

export async function loadSmartboardSlides(): Promise<SmartboardSlide[] | null> {
  try {
    const db = await openDb();
    const res = await new Promise<SmartboardSlide[] | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result as SmartboardSlide[] | undefined);
      req.onerror = () => reject(req.error);
    });
    if (Array.isArray(res) && res.length > 0) return res;
  } catch {
    // fall back to localStorage
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SmartboardSlide[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function savePdfFileBytes(
  buffer: ArrayBuffer,
  meta: StoredPdfMeta
): Promise<void> {
  const db = await openDb();
  const copy = buffer.slice(0);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
    tx.objectStore(PDF_STORE_NAME).put(copy, PDF_BLOB_KEY);
    tx.objectStore(PDF_STORE_NAME).put(meta, PDF_META_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadPdfFileBytes(): Promise<{
  bytes: ArrayBuffer;
  meta: StoredPdfMeta | null;
} | null> {
  try {
    const db = await openDb();
    const bytes = await new Promise<ArrayBuffer | undefined>((resolve, reject) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readonly');
      const req = tx.objectStore(PDF_STORE_NAME).get(PDF_BLOB_KEY);
      req.onsuccess = () => resolve(req.result as ArrayBuffer | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!bytes || bytes.byteLength === 0) return null;

    const meta = await new Promise<StoredPdfMeta | undefined>((resolve) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readonly');
      const req = tx.objectStore(PDF_STORE_NAME).get(PDF_META_KEY);
      req.onsuccess = () => resolve(req.result as StoredPdfMeta | undefined);
      req.onerror = () => resolve(undefined);
    });
    return { bytes, meta: meta || null };
  } catch {
    return null;
  }
}

export async function clearPdfFileBytes(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
      tx.objectStore(PDF_STORE_NAME).delete(PDF_BLOB_KEY);
      tx.objectStore(PDF_STORE_NAME).delete(PDF_META_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
