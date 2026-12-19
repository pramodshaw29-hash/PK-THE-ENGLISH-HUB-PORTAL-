import type { SmartboardSlide } from '../types';

const DB_NAME = 'pk_smartboard_db';
const STORE_NAME = 'slides_store';
const RECORD_KEY = 'current_deck_v2';
const LS_FALLBACK_KEY = 'pk_smartboard_slides_v2';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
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
    // fallback to localStorage lightweight
  }
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(slides));
  } catch {
    try {
      const lightweight = slides.map((s) => ({ ...s, imageDataUrl: undefined }));
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(lightweight));
    } catch {
      // ignore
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
    // fallback to localStorage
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
