import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  FileText,
  FileUp,
  KeyRound,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  openPdfFromBytes,
  renderPdfPageExact,
  type PdfDocumentProxy,
} from '../lib/pdfPipeline';
import { loadPdfFileBytes } from '../lib/smartboardStorage';
import { recalculateQuestionNumbers } from '../lib/utils';
import type { AnswerKeyEntry, PollOption, SmartboardSlide } from '../types';

const OPTIONS: PollOption[] = ['A', 'B', 'C', 'D'];

export function parseAnswerKeyText(raw: string): Array<{ questionNo: number; option: PollOption }> {
  const map = new Map<number, PollOption>();
  const text = raw.replace(/\r/g, '\n');

  // Match patterns like: Q1. B | Q2) A | 1-B | 2: C | 3 = D | 4. A | 5 B
  const regex = /(?:^|[\s,;|])(?:q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*[-.):=\s]\s*([abcdABCD])(?=$|[\s,;|)])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const qNo = Number(match[1]);
    const opt = match[2].toUpperCase() as PollOption;
    if (qNo >= 1 && qNo <= 500 && OPTIONS.includes(opt)) {
      map.set(qNo, opt);
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([questionNo, option]) => ({ questionNo, option }));
}

function ModalPdfThumb({
  pdfDoc,
  pdfPageIndex,
  fallbackSrc,
  title,
}: {
  pdfDoc: PdfDocumentProxy | null;
  pdfPageIndex?: number;
  fallbackSrc?: string;
  title: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [dispSize, setDispSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    setReady(false);
    setDispSize(null);
    if (!pdfDoc || !pdfPageIndex || !hostRef.current) return;
    let alive = true;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        obs.disconnect();
        const availW = Math.max(280, Math.min(720, (hostRef.current?.clientWidth || 520) - 8));
        const availH = 340;
        renderPdfPageExact(pdfDoc, pdfPageIndex, availW, availH)
          .then((res) => {
            if (!alive || !res || !canvasRef.current) return;
            canvasRef.current.width = res.canvas.width;
            canvasRef.current.height = res.canvas.height;
            setDispSize({ w: res.displayWidth, h: res.displayHeight });
            const ctx = canvasRef.current.getContext('2d');
            if (ctx) {
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(res.canvas, 0, 0);
              setReady(true);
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
      className="w-full min-h-[120px] rounded-xl bg-[#08111F] overflow-hidden flex items-center justify-center relative p-1"
    >
      {pdfDoc && pdfPageIndex ? (
        <>
          <canvas
            ref={canvasRef}
            style={dispSize ? { width: `${dispSize.w}px`, height: `${dispSize.h}px` } : undefined}
            className={`block bg-white ${ready ? 'opacity-100' : 'opacity-0 absolute'}`}
          />
          {!ready && fallbackSrc && (
            <img
              src={fallbackSrc}
              alt={title}
              className="max-w-full max-h-[340px] w-auto h-auto object-contain block"
            />
          )}
          {!ready && !fallbackSrc && <Loader2 className="w-5 h-5 animate-spin text-[#22D3EE]" />}
        </>
      ) : fallbackSrc ? (
        <img
          src={fallbackSrc}
          alt={title}
          className="max-w-full max-h-[340px] w-auto h-auto object-contain block"
        />
      ) : (
        <div className="py-6 px-3 text-center">
          <p className="text-xs font-semibold text-[#7E93B0]">{title}</p>
        </div>
      )}
    </div>
  );
}

interface AnswerKeyModalProps {
  open: boolean;
  onClose: () => void;
  slides: SmartboardSlide[];
  answerKeyEntries: AnswerKeyEntry[];
  onSaveAnswerKey: (entries: AnswerKeyEntry[]) => void;
  onOpenSmartboardPdfUpload?: () => void;
}

export function AnswerKeyModal({
  open,
  onClose,
  slides,
  answerKeyEntries,
  onSaveAnswerKey,
}: AnswerKeyModalProps) {
  const [tab, setTab] = useState<'setup' | 'upload'>('setup');
  const [draft, setDraft] = useState<AnswerKeyEntry[]>([]);
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [rawText, setRawText] = useState('');
  const [parsedPreview, setParsedPreview] = useState<
    Array<{ questionNo: number; option: PollOption }>
  >([]);
  const [parsing, setParsing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(
      answerKeyEntries.length > 0
        ? answerKeyEntries.map((e) => ({ ...e }))
        : slides.map((s, idx) => ({
            pageNumber: s.pageNumber || idx + 1,
            title: s.title || `Page ${idx + 1}`,
            isSkipped: false,
            questionNo: idx + 1,
            correctOption: 'A',
          }))
    );
    setStatusMsg(null);
  }, [open, answerKeyEntries, slides]);

  useEffect(() => {
    if (!open) return;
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
  }, [open, slides.length]);

  const activeCount = useMemo(() => draft.filter((e) => !e.isSkipped).length, [draft]);
  const skippedCount = useMemo(() => draft.filter((e) => e.isSkipped).length, [draft]);

  if (!open) return null;

  const setOption = (pageNumber: number, opt: PollOption) => {
    setDraft((prev) =>
      prev.map((e) => (e.pageNumber === pageNumber ? { ...e, correctOption: opt } : e))
    );
  };

  const toggleSkip = (pageNumber: number) => {
    setDraft((prev) =>
      recalculateQuestionNumbers(
        prev.map((e) => (e.pageNumber === pageNumber ? { ...e, isSkipped: !e.isSkipped } : e))
      )
    );
  };

  const restoreAllSkipped = () => {
    setDraft((prev) => recalculateQuestionNumbers(prev.map((e) => ({ ...e, isSkipped: false }))));
    setStatusMsg('Restored all skipped pages.');
  };

  const addPages = (count: number) => {
    setDraft((prev) => {
      const startPage = prev.length > 0 ? Math.max(...prev.map((p) => p.pageNumber)) + 1 : 1;
      const added: AnswerKeyEntry[] = Array.from({ length: count }, (_, i) => ({
        pageNumber: startPage + i,
        title: `Page ${startPage + i}`,
        isSkipped: false,
        questionNo: null,
        correctOption: 'A',
      }));
      return recalculateQuestionNumbers([...prev, ...added]);
    });
    setStatusMsg(`Added ${count} page${count === 1 ? '' : 's'}.`);
  };

  const handleClearKey = () => {
    if (!window.confirm('Clear all answer keys and reset entries to empty?')) return;
    setDraft(
      recalculateQuestionNumbers(
        draft.map((e) => ({ ...e, isSkipped: false, correctOption: 'A' }))
      )
    );
    setParsedPreview([]);
    setRawText('');
    setStatusMsg('All keys reset to A.');
  };

  const handleSave = () => {
    const cleaned = recalculateQuestionNumbers(draft);
    onSaveAnswerKey(cleaned);
    onClose();
  };

  const handleParseText = () => {
    const parsed = parseAnswerKeyText(rawText);
    setParsedPreview(parsed);
    setStatusMsg(
      parsed.length > 0
        ? `Parsed ${parsed.length} answer key entries!`
        : 'No matches found. Try formats like "1-B, 2-A" or "Q1. B".'
    );
  };

  const handleUploadKeyFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setStatusMsg('Reading answer key file...');
    try {
      let extracted = '';
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const bytes = await file.arrayBuffer();
        const doc = await openPdfFromBytes(bytes);
        const parts: string[] = [];
        const maxPages = Math.min(doc.numPages, 30);
        for (let p = 1; p <= maxPages; p += 1) {
          const page = await doc.getPage(p);
          const content = await page.getTextContent();
          const line = content.items
            .map((it) => ('str' in it ? it.str : ''))
            .join(' ');
          parts.push(line);
        }
        extracted = parts.join('\n');
      } else {
        extracted = await file.text();
      }
      setRawText(extracted);
      const parsed = parseAnswerKeyText(extracted);
      setParsedPreview(parsed);
      setStatusMsg(
        parsed.length > 0
          ? `Extracted ${parsed.length} keys from ${file.name}! Review below & tap Apply.`
          : `Read ${file.name}, but no "1-B" / "Q1. B" patterns found. You can edit the text below.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to parse file.');
    } finally {
      setParsing(false);
      e.target.value = '';
    }
  };

  const handleApplyParsed = () => {
    if (parsedPreview.length === 0) return;
    setDraft((prev) => {
      const next = [...prev];
      for (const item of parsedPreview) {
        const existingIdx = next.findIndex((e) => !e.isSkipped && e.questionNo === item.questionNo);
        if (existingIdx >= 0) {
          next[existingIdx] = { ...next[existingIdx], correctOption: item.option };
        } else {
          // Ensure page entry exists for this question number
          next.push({
            pageNumber: next.length > 0 ? Math.max(...next.map((n) => n.pageNumber)) + 1 : item.questionNo,
            title: `Question ${item.questionNo}`,
            isSkipped: false,
            questionNo: item.questionNo,
            correctOption: item.option,
          });
        }
      }
      return recalculateQuestionNumbers(next);
    });
    setTab('setup');
    setStatusMsg(`Applied ${parsedPreview.length} parsed answer keys! Tap Save Answer Key.`);
  };

  return (
    <div
      className="fixed inset-0 z-[960] bg-[#08111F]/90 flex flex-col sm:items-center sm:justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-[92vh] sm:max-w-3xl bg-[#0D192B] sm:rounded-2xl border-0 sm:border border-[#1E3350] flex flex-col overflow-hidden text-[#F8FAFC] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#0B1526] border-b border-[#1E3350] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#064E3B] border border-[#10B981] text-[#34D399] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#F8FAFC] truncate">
                Answer Key Setup
              </h2>
              <p className="text-[11px] text-[#7E93B0] truncate">
                Configure A/B/C/D per question or parse an answer key PDF/text
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Answer Key Setup"
            className="w-8 h-8 rounded-xl bg-[#132238] border border-[#1E3350] text-[#CBD5E1] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Tab Bar */}
        <div className="px-4 py-2.5 bg-[#0A1322] border-b border-[#1E3350] shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTab('setup')}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold border whitespace-nowrap truncate cursor-pointer ${
                tab === 'setup'
                  ? 'bg-[#064E3B] border-[#10B981] text-[#34D399]'
                  : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
              }`}
            >
              Page &amp; Question Setup
            </button>
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold border whitespace-nowrap truncate cursor-pointer ${
                tab === 'upload'
                  ? 'bg-[#0C2D48] border-[#22D3EE] text-[#22D3EE]'
                  : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
              }`}
            >
              Upload PDF
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-[#064E3B]/50 border border-[#10B981] text-xs font-bold text-[#34D399] shrink-0">
            {statusMsg}
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {tab === 'setup' ? (
            <>
              {/* Summary Bar */}
              <div className="bg-[#132238] border border-[#1E3350] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold tabular-nums">
                  <span className="text-[#CBD5E1]">Pages: {draft.length}</span>
                  <span className="text-[#34D399]">Questions: {activeCount}</span>
                  <span className="text-[#F43F5E]">Skipped: {skippedCount}</span>
                </div>
                {skippedCount > 0 && (
                  <button
                    type="button"
                    onClick={restoreAllSkipped}
                    className="px-2.5 py-1.5 rounded-xl bg-[#1F1A10] border border-[#F59E0B] text-[#FBBF24] text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore {skippedCount} Skipped
                  </button>
                )}
              </div>

              {/* Quick Add Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => addPages(1)}
                  className="px-3 py-1.5 rounded-xl bg-[#132238] border border-[#22D3EE] text-[#22D3EE] text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Next Page
                </button>
                {[10, 50, 100].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => addPages(n)}
                    className="px-3 py-1.5 rounded-xl bg-[#132238] border border-[#1E3350] hover:border-[#22D3EE] text-[#CBD5E1] text-xs font-extrabold whitespace-nowrap cursor-pointer"
                  >
                    +{n}
                  </button>
                ))}
              </div>

              {/* Clean Non-Overlapping Question Cards */}
              <div className="space-y-3">
                {draft.map((entry) => {
                  const slideObj = slides.find((s) => s.pageNumber === entry.pageNumber);
                  return (
                    <div
                      key={`${entry.pageNumber}_${entry.title}`}
                      className={`rounded-2xl border p-3 space-y-2.5 ${
                        entry.isSkipped
                          ? 'bg-[#0B1526] border-[#1E3350] opacity-75'
                          : 'bg-[#132238] border-[#1E3350]'
                      }`}
                    >
                      {/* Separate Top Action Row — colorful badges, NEVER overlaps original PDF preview */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="px-2 py-0.5 rounded-lg bg-[#0C2D48] border border-[#38BDF8] text-[11px] font-extrabold text-[#38BDF8] tabular-nums whitespace-nowrap">
                            Page {entry.pageNumber}
                          </span>
                          {!entry.isSkipped && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#064E3B] border border-[#10B981] text-[11px] font-extrabold text-[#34D399] whitespace-nowrap">
                              Ans: {entry.correctOption}
                            </span>
                          )}
                          {entry.isSkipped ? (
                            <span className="px-2 py-0.5 rounded-lg bg-[#2A121D] border border-[#F43F5E] text-[11px] font-extrabold text-[#F43F5E] whitespace-nowrap">
                              Skipped
                            </span>
                          ) : (
                            <span
                              className="px-2.5 py-0.5 rounded-lg text-white text-[11px] font-extrabold tabular-nums whitespace-nowrap"
                              style={{ background: 'linear-gradient(135deg, #EC4899 0%, #E11D48 100%)' }}
                            >
                              Q.{entry.questionNo}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleSkip(entry.pageNumber)}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer border ${
                            entry.isSkipped
                              ? 'bg-[#3A280A] border-[#F59E0B] text-[#FBBF24]'
                              : 'bg-[#3B1020] border-[#F43F5E] text-[#FB7185]'
                          }`}
                        >
                          {entry.isSkipped ? (
                            <>
                              <Undo2 className="w-3 h-3" />
                              Restore
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-3 h-3" />
                              Not a Q (Skip)
                            </>
                          )}
                        </button>
                      </div>

                      {/* Middle Row: Native-Aspect PDF / Question Preview */}
                      <ModalPdfThumb
                        pdfDoc={pdfDoc}
                        pdfPageIndex={slideObj?.pdfPageIndex}
                        fallbackSrc={slideObj?.thumbDataUrl || slideObj?.imageDataUrl}
                        title={entry.title || `Page ${entry.pageNumber}`}
                      />

                      {/* Bottom Row: Full-Width A/B/C/D Buttons */}
                      {!entry.isSkipped && (
                        <div className="grid grid-cols-4 gap-2">
                          {OPTIONS.map((opt) => {
                            const active = entry.correctOption === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setOption(entry.pageNumber, opt)}
                                className={`min-h-[42px] rounded-xl text-sm font-extrabold border inline-flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                  active
                                    ? 'bg-[#10B981] border-[#34D399] text-[#08111F] cyber-emerald-glow'
                                    : 'bg-[#08111F] border-[#1E3350] text-[#F8FAFC] hover:border-[#22D3EE]'
                                }`}
                              >
                                {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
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
            </>
          ) : (
            <div className="space-y-4">
              {/* Dashed Cyan Dropzone */}
              <label className="block border-2 border-dashed border-[#22D3EE] bg-[#08111F] hover:bg-[#0C1D33] rounded-2xl p-6 text-center cursor-pointer transition-colors">
                <div className="w-12 h-12 rounded-2xl bg-[#0C2D48] border border-[#22D3EE] text-[#22D3EE] flex items-center justify-center mx-auto mb-3">
                  {parsing ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <FileUp className="w-6 h-6" />
                  )}
                </div>
                <p className="text-sm font-extrabold text-[#F8FAFC]">
                  {parsing ? 'Reading Answer Key...' : 'Upload Answer Key PDF or .TXT'}
                </p>
                <p className="text-xs text-[#7E93B0] mt-1">
                  Auto-detects formats like <span className="text-[#22D3EE]">1-B</span>,{' '}
                  <span className="text-[#22D3EE]">2-A</span>,{' '}
                  <span className="text-[#22D3EE]">Q1. B</span>,{' '}
                  <span className="text-[#22D3EE]">Q2) A</span>
                </p>
                <input
                  type="file"
                  accept="application/pdf,.txt,.csv"
                  className="hidden"
                  onChange={handleUploadKeyFile}
                />
              </label>

              {/* Paste Text Directly */}
              <div className="bg-[#132238] border border-[#1E3350] rounded-2xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-[#CBD5E1] inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#22D3EE]" />
                    Paste Answer Key Text Directly
                  </label>
                  <button
                    type="button"
                    onClick={handleParseText}
                    className="px-3 py-1.5 rounded-xl bg-[#06B6D4] text-[#08111F] text-xs font-extrabold whitespace-nowrap cursor-pointer"
                  >
                    Parse Keys
                  </button>
                </div>
                <textarea
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  rows={4}
                  placeholder={'Q1. B\nQ2) A\n3-C\n4-D'}
                  className="w-full rounded-xl bg-[#08111F] border border-[#1E3350] p-3 text-xs font-mono text-[#F8FAFC] placeholder:text-[#7E93B0] focus:outline-none focus:border-[#22D3EE]"
                />
              </div>

              {/* 2-Column Parsed Preview Grid */}
              {parsedPreview.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#34D399]">
                      Parsed Preview ({parsedPreview.length} Questions)
                    </p>
                    <button
                      type="button"
                      onClick={handleApplyParsed}
                      className="px-3.5 py-1.5 rounded-xl bg-[#10B981] text-[#08111F] text-xs font-extrabold whitespace-nowrap cursor-pointer"
                    >
                      Apply Parsed Keys
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {parsedPreview.map((item) => (
                      <div
                        key={item.questionNo}
                        className="bg-[#132238] border border-[#1E3350] rounded-xl p-2.5 flex items-center justify-between gap-2"
                      >
                        <span className="px-2 py-0.5 rounded-lg bg-[#E11D48] text-white text-xs font-extrabold tabular-nums shrink-0">
                          Q.{item.questionNo}
                        </span>
                        <div className="flex items-center gap-1">
                          {OPTIONS.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setParsedPreview((prev) =>
                                  prev.map((p) =>
                                    p.questionNo === item.questionNo ? { ...p, option: opt } : p
                                  )
                                )
                              }
                              className={`w-8 h-8 rounded-lg text-xs font-extrabold border cursor-pointer ${
                                item.option === opt
                                  ? 'bg-[#10B981] border-[#34D399] text-[#08111F]'
                                  : 'bg-[#08111F] border-[#1E3350] text-[#CBD5E1]'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer — zero right-edge clipping + safe-area bottom inset */}
        <div
          className="px-4 pt-3 bg-[#0B1526] border-t border-[#1E3350] flex items-center gap-2 shrink-0"
          style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={handleClearKey}
            className="px-3 py-2.5 rounded-xl bg-[#2A121D] border border-[#F43F5E] text-[#F43F5E] text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Clear Key
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2.5 rounded-xl bg-[#132238] border border-[#1E3350] text-[#CBD5E1] text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 min-w-0 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-[#08111F] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer cyber-emerald-glow"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Save Answer Key</span>
          </button>
        </div>
      </div>
    </div>
  );
}
