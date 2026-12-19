import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  FileUp,
  Loader2,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  importQuizPdfFile,
  openPdfFromBytes,
  renderPdfPageExact,
  type PdfDocumentProxy,
} from '../lib/pdfPipeline';
import { loadPdfFileBytes } from '../lib/smartboardStorage';
import { recalculateQuestionNumbers } from '../lib/utils';
import type { AnswerKeyEntry, PollOption, SmartboardSlide } from '../types';

const OPTIONS: PollOption[] = ['A', 'B', 'C', 'D'];

interface PdfPagePreviewCanvasProps {
  pdfDoc: PdfDocumentProxy | null;
  pdfPageIndex?: number;
  fallbackSrc?: string;
  title: string;
}

function PdfPagePreviewCanvas({ pdfDoc, pdfPageIndex, fallbackSrc, title }: PdfPagePreviewCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (!pdfDoc || !pdfPageIndex || !hostRef.current) return;
    let alive = true;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        obs.disconnect();
        const w = Math.max(420, Math.min(920, hostRef.current?.clientWidth || 680));
        renderPdfPageExact(pdfDoc, pdfPageIndex, w, Math.round(w * 1.45))
          .then((res) => {
            if (!alive || !res || !canvasRef.current) return;
            const c = canvasRef.current;
            c.width = res.canvas.width;
            c.height = res.canvas.height;
            c.style.width = `${res.displayWidth}px`;
            c.style.height = `${res.displayHeight}px`;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(res.canvas, 0, 0);
              setRendered(true);
            }
          })
          .catch(() => {});
      },
      { rootMargin: '250px' }
    );
    obs.observe(hostRef.current);
    return () => {
      alive = false;
      obs.disconnect();
    };
  }, [pdfDoc, pdfPageIndex]);

  return (
    <div
      ref={hostRef}
      className="w-full min-h-[180px] rounded-xl bg-transparent overflow-hidden flex items-center justify-center relative"
    >
      {pdfDoc && pdfPageIndex ? (
        <>
          <canvas
            ref={canvasRef}
            className={`block max-w-full h-auto bg-white shadow-sm ${rendered ? 'opacity-100' : 'opacity-0 absolute'}`}
            style={{ filter: 'none', mixBlendMode: 'normal' }}
          />
          {!rendered && fallbackSrc && (
            <img
              src={fallbackSrc}
              alt={title}
              className="max-w-full h-auto object-contain block bg-white"
              style={{ filter: 'none', mixBlendMode: 'normal' }}
            />
          )}
          {!rendered && !fallbackSrc && (
            <Loader2 className="w-5 h-5 animate-spin text-[#22D3EE]" />
          )}
        </>
      ) : fallbackSrc ? (
        <img
          src={fallbackSrc}
          alt={title}
          className="max-w-full h-auto object-contain block bg-white"
          style={{ filter: 'none', mixBlendMode: 'normal' }}
        />
      ) : (
        <span className="text-xs font-bold text-slate-400 py-10">{title}</span>
      )}
    </div>
  );
}

interface VisualAnswerKeyPanelProps {
  slides: SmartboardSlide[];
  answerKeyEntries: AnswerKeyEntry[];
  onChangeAnswerKeyEntries: (entries: AnswerKeyEntry[]) => void;
  onSaveAnswerKey: (entries: AnswerKeyEntry[]) => void;
  onImportSharedPdfSlides: (slides: SmartboardSlide[]) => void;
}

export function VisualAnswerKeyPanel({
  slides,
  answerKeyEntries,
  onChangeAnswerKeyEntries,
  onSaveAnswerKey,
  onImportSharedPdfSlides,
}: VisualAnswerKeyPanelProps) {
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [savedKeysSet, setSavedKeysSet] = useState<Set<number>>(() => new Set());
  const [saveToast, setSaveToast] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadPdfFileBytes().then(async (saved) => {
      if (!alive || !saved) return;
      try {
        const doc = await openPdfFromBytes(saved.bytes);
        if (alive) setPdfDoc(doc);
      } catch {
        // ignore
      }
    });
    return () => {
      alive = false;
    };
  }, [slides.length]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setProgressMsg('Preparing PDF...');
    try {
      const res = await importQuizPdfFile(file, (_c, _t, msg) => setProgressMsg(msg));
      setPdfDoc(res.pdfDoc);
      onImportSharedPdfSlides(res.slides);
      setProgressMsg(`Loaded ${res.pageCount} high-clarity pages & synced with Smartboard.`);
    } catch (err) {
      setProgressMsg(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const activeQuestions = answerKeyEntries.filter((e) => !e.isSkipped);
  const keysConfiguredCount = activeQuestions.filter(
    (e) => savedKeysSet.has(e.pageNumber) || Boolean(e.correctOption)
  ).length;

  const handleSetOption = (pageNumber: number, opt: PollOption) => {
    const next = answerKeyEntries.map((e) =>
      e.pageNumber === pageNumber ? { ...e, correctOption: opt } : e
    );
    setSavedKeysSet((prev) => new Set(prev).add(pageNumber));
    onChangeAnswerKeyEntries(next);
  };

  const handleToggleSkip = (pageNumber: number) => {
    const next = recalculateQuestionNumbers(
      answerKeyEntries.map((e) =>
        e.pageNumber === pageNumber ? { ...e, isSkipped: !e.isSkipped } : e
      )
    );
    onChangeAnswerKeyEntries(next);
    onSaveAnswerKey(next);
  };

  const handleSaveAll = () => {
    onSaveAnswerKey(answerKeyEntries);
    setSaveToast(`Saved ${activeQuestions.length} Question Keys to Firestore & Local Storage!`);
    window.setTimeout(() => setSaveToast(null), 3200);
  };

  return (
    <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold">
            Upload Quiz PDF & Visual Answer Key Setup
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Single upload syncs directly with the Smartboard PDF — crisp high-clarity previews with tap-to-set A/B/C/D keys.
          </p>
        </div>
        <label className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
          <span>{uploading ? 'Loading...' : 'Upload Quiz PDF & Set Key'}</span>
          <input type="file" accept="application/pdf" className="hidden" onChange={handleUpload} />
        </label>
      </div>

      {progressMsg && (
        <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-[#10B981] text-xs font-bold text-[#10B981]">
          {progressMsg}
        </div>
      )}

      {/* Sticky Summary Bar */}
      <div className="sticky top-16 z-20 bg-[#0B1220] border-2 border-[#F5B942] rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-white shadow-lg">
        <div className="flex flex-wrap items-center gap-3 font-extrabold tabular-nums">
          <span>Total Pages: {answerKeyEntries.length}</span>
          <span className="text-[#F5B942]">Active Questions: {activeQuestions.length}</span>
          <span className="text-[#10B981]">
            Keys Set: {keysConfiguredCount} / {activeQuestions.length}
          </span>
        </div>
        <button
          type="button"
          onClick={handleSaveAll}
          className="px-4 py-1.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-[#0B1220] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          Save Answer Key
        </button>
      </div>

      {saveToast && (
        <div className="px-3 py-2 rounded-xl bg-[#10B981] text-[#0B1220] text-xs font-extrabold">
          {saveToast}
        </div>
      )}

      {/* Scrollable High-Clarity Visual Preview of ALL Pages */}
      <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
        {answerKeyEntries.map((entry) => {
          const slideObj = slides.find((s) => s.pageNumber === entry.pageNumber);
          return (
            <div
              key={entry.pageNumber}
              className={`border-2 rounded-2xl p-3 space-y-3 ${
                entry.isSkipped
                  ? 'bg-slate-100 dark:bg-[#0B1220]/70 border-slate-300 dark:border-[#253553] opacity-70'
                  : 'bg-slate-50 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-lg bg-[#0C2D48] border border-[#38BDF8] text-[#38BDF8] text-xs font-extrabold tabular-nums">
                    Page {entry.pageNumber}
                  </span>
                  {entry.isSkipped ? (
                    <span className="px-2 py-0.5 rounded-lg bg-[#F43F5E]/20 border border-[#F43F5E]/50 text-[#FB7185] text-[10px] font-extrabold">
                      Skipped (Not a Question)
                    </span>
                  ) : (
                    <span
                      className="px-2.5 py-0.5 rounded-lg text-white text-[11px] font-extrabold tabular-nums"
                      style={{ background: 'linear-gradient(90deg, #EC4899 0%, #F43F5E 100%)' }}
                    >
                      Q.{entry.questionNo}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-400 truncate">{entry.title}</span>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleSkip(entry.pageNumber)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                    entry.isSkipped
                      ? 'bg-[#10B981] text-[#0B1220]'
                      : 'bg-white dark:bg-[#131D31] border border-[#F43F5E] text-[#F43F5E]'
                  }`}
                >
                  {entry.isSkipped ? (
                    <>
                      <Undo2 className="w-3.5 h-3.5" />
                      Restore
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      Skip / Not a Question
                    </>
                  )}
                </button>
              </div>

              <PdfPagePreviewCanvas
                pdfDoc={pdfDoc}
                pdfPageIndex={slideObj?.pdfPageIndex}
                fallbackSrc={slideObj?.thumbDataUrl || slideObj?.imageDataUrl}
                title={entry.title}
              />

              {!entry.isSkipped && (
                <div className="grid grid-cols-4 gap-2">
                  {OPTIONS.map((opt) => {
                    const selected = entry.correctOption === opt;
                    const optAccent: Record<PollOption, string> = {
                      A: 'border-[#38BDF8] text-[#38BDF8] hover:bg-[#0C2D48]',
                      B: 'border-[#10B981] text-[#34D399] hover:bg-[#064E3B]',
                      C: 'border-[#F59E0B] text-[#FBBF24] hover:bg-[#451A03]',
                      D: 'border-[#A855F7] text-[#C084FC] hover:bg-[#3B0764]',
                    };
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleSetOption(entry.pageNumber, opt)}
                        className={`min-h-[48px] rounded-xl text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border-2 ${
                          selected
                            ? 'bg-gradient-to-r from-[#10B981] to-[#84CC16] border-[#A3E635] text-[#062118] shadow-[0_0_16px_rgba(16,185,129,0.5)]'
                            : `bg-white dark:bg-[#0F1B2E] ${optAccent[opt]}`
                        }`}
                      >
                        {selected && <CheckCircle2 className="w-4 h-4" />}
                        {opt}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
