import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { jsPDF } from 'jspdf';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Brush,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  Crosshair,
  Download,
  Eraser,
  EyeOff,
  FileUp,
  GripVertical,
  Hand,
  Highlighter,
  KeyRound,
  Lasso,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Minus,
  MoreHorizontal,
  Palette,
  Pen,
  Play,
  Redo2,
  Ruler,
  Scissors,
  Search,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Timer,
  Trash2,
  Triangle,
  Trophy,
  Type,
  Undo2,
  Unlock,
  Wand2,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  clampOverlayRect,
  loadFavoritePens,
  loadOverlayRect,
  saveFavoritePens,
  saveOverlayRect,
  type OverlayId,
} from '../lib/boardThemes';
import {
  importQuizPdfFile,
  openPdfFromBytes,
  renderPdfPageExact,
  type PdfDocumentProxy,
  type RenderedPdfPage,
} from '../lib/pdfPipeline';
import { loadPdfFileBytes } from '../lib/smartboardStorage';
import { formatSeconds } from '../lib/utils';
import {
  FloatingChatOverlay,
  FloatingMiniTimer,
  FloatingPollResultOverlay,
  PollResultsGraph,
} from './FloatingOverlays';
import { AnswerKeyModal } from './AnswerKeyModal';
import { LeaderboardHistoryModal } from './LeaderboardHistoryModal';
import {
  BRAND_EMBLEM_URL,
  type AnswerKeyEntry,
  type BoardTextItem,
  type ChatMessage,
  type ClassHistoryRecord,
  type DrawStroke,
  type FavoritePenPreset,
  type LeaderboardEntry,
  type OverlayRect,
  type PollOption,
  type PortalChatMessage,
  type QuizSession,
  type SmartboardSlide,
  type SmartboardTool,
} from '../types';

export interface QuickPollProps {
  session: QuizSession | null;
  currentQuestionNo: number;
  remainingSecCeil: number;
  activeKeyOption: PollOption;
  answerKeyEntries: AnswerKeyEntry[];
  leaderboard: LeaderboardEntry[];
  classHistory: ClassHistoryRecord[];
  ytChatMessages: ChatMessage[];
  portalMessages: Array<PortalChatMessage & { id: string }>;
  onStartPoll: () => void;
  onStopPoll: () => void;
  onPrevQuestion: () => void;
  onNextQuestion: () => void;
  onResetPoll: () => void;
  onChangeTimer: (sec: number) => void;
  onChangePoints: (pts: number) => void;
  onChangeAnswerKey: (opt: PollOption) => void;
  onSaveAnswerKeyEntries: (entries: AnswerKeyEntry[]) => void;
  onTogglePortalChatVotePickup: (enabled: boolean) => void;
  onSendPortalMessage: (text: string) => Promise<void>;
  onDeletePortalMessage: (id: string) => void;
  onDeleteYtMessage: (id: string) => void;
  onMuteUser: (userId: string, name: string) => void;
  onBlockUser: (userId: string, name: string, source: 'portal' | 'yt_chat') => void;
  onTriggerCelebration: () => void;
  onResetLiveSession?: () => Promise<void> | void;
  onStartFreshNewClass?: () => Promise<void> | void;
  onClearAllTimeHistory?: () => Promise<void> | void;
  onResumeHistory?: (rec: ClassHistoryRecord) => void;
  onDeleteHistory?: (id: string) => Promise<void> | void;
  onSyncNow?: () => void;
}

interface SmartboardCanvasProps {
  slides: SmartboardSlide[];
  currentPage: number;
  onChangePage: (page: number) => void;
  onUpdateSlides: (slides: SmartboardSlide[]) => void;
  onPushExplanation?: (text: string) => void;
  quickPoll?: QuickPollProps;
  onExitFullscreen?: () => void;
}

type StudioBgPreset =
  | 'dot_navy'
  | 'obsidian'
  | 'blackboard_green'
  | 'pure_white'
  | 'ivory_paper'
  | 'cosmic_gradient'
  | 'emerald_gradient'
  | 'ruled'
  | 'four_line'
  | 'square_grid'
  | 'dotted';

interface SlideSnapshot {
  strokes: DrawStroke[];
  items: BoardTextItem[];
}

interface DrawBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const VIVID_COLORS = [
  '#FACC15',
  '#FFFFFF',
  '#000000',
  '#22D3EE',
  '#3B82F6',
  '#10B981',
  '#F43F5E',
  '#EC4899',
  '#A855F7',
  '#F97316',
  '#84CC16',
  '#6366F1',
  '#FB7185',
  '#38BDF8',
];

const PEN_SIZE_PRESETS: Array<{ id: 'S' | 'M' | 'L' | 'XL'; value: number }> = [
  { id: 'S', value: 2.5 },
  { id: 'M', value: 5 },
  { id: 'L', value: 9 },
  { id: 'XL', value: 14 },
];

const BG_PRESETS: Array<{ id: StudioBgPreset; label: string; css: string; size?: string }> = [
  { id: 'dot_navy', label: 'Dot Navy', css: 'radial-gradient(#243652 1.5px, #08111F 1.5px)', size: '14px 14px' },
  { id: 'obsidian', label: 'Obsidian', css: '#0B0F17' },
  { id: 'blackboard_green', label: 'Chalkboard', css: '#143326' },
  { id: 'pure_white', label: 'White', css: '#FFFFFF' },
  { id: 'ivory_paper', label: 'Ivory', css: '#F7F3E8' },
  { id: 'cosmic_gradient', label: 'Cosmic', css: 'linear-gradient(135deg, #090C24 0%, #2B184B 100%)' },
  { id: 'emerald_gradient', label: 'Emerald', css: 'linear-gradient(135deg, #05221A 0%, #0E3B2E 100%)' },
  { id: 'ruled', label: 'Ruled', css: 'repeating-linear-gradient(0deg, #0D192B 0px, #0D192B 10px, #2D4A73 11px)' },
  { id: 'four_line', label: '4-Line', css: 'repeating-linear-gradient(0deg, #F7F3E8 0px, #F7F3E8 5px, #38BDF8 6px, #F7F3E8 7px, #F7F3E8 12px, #EF4444 13px)' },
  { id: 'square_grid', label: 'Grid', css: 'linear-gradient(#243652 1px, transparent 1px), linear-gradient(90deg, #243652 1px, #08111F 1px)', size: '10px 10px' },
  { id: 'dotted', label: 'Dotted', css: 'radial-gradient(#38BDF8 1.2px, #08111F 1.2px)', size: '10px 10px' },
];

const TOOLBAR_POS_KEY = 'pk_studio_pill_toolbar_v3';
const PAGENAV_POS_KEY = 'pk_studio_pagenav_v3';

function loadXY(key: string, fx: number, fy: number): { x: number; y: number } {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const p = JSON.parse(raw) as { x?: number; y?: number };
      if (typeof p.x === 'number' && typeof p.y === 'number') return { x: p.x, y: p.y };
    }
  } catch {
    // ignore
  }
  return { x: fx, y: fy };
}

function saveXY(key: string, x: number, y: number): void {
  try {
    localStorage.setItem(key, JSON.stringify({ x, y }));
  } catch {
    // ignore
  }
}

function formatTimerMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Smart Auto-Shape Snapper for the Magic Pen tool */
function autoRecognizeShape(points: Array<{ x: number; y: number }>): {
  kind: 'shape' | 'freehand';
  tool: SmartboardTool;
  points: Array<{ x: number; y: number }>;
} {
  if (points.length < 6) return { kind: 'freehand', tool: 'pen', points };
  const p0 = points[0];
  const pLast = points[points.length - 1];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLen = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) pathLen += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
  }
  const straightDist = Math.hypot(pLast.x - p0.x, pLast.y - p0.y);
  const w = Math.max(0.01, maxX - minX);
  const h = Math.max(0.01, maxY - minY);
  const diag = Math.hypot(w, h);

  // Straight line check
  if (straightDist > 0.05 && pathLen / straightDist < 1.18) {
    return { kind: 'shape', tool: 'line', points: [p0, pLast] };
  }

  // Closed shape check (circle vs rectangle)
  if (straightDist < diag * 0.35 && diag > 0.05) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = w / 2;
    const ry = h / 2;
    let avgEllErr = 0;
    for (const p of points) {
      const e = Math.abs((p.x - cx) ** 2 / (rx ** 2 || 1) + (p.y - cy) ** 2 / (ry ** 2 || 1) - 1);
      avgEllErr += e;
    }
    avgEllErr /= points.length;
    if (avgEllErr < 0.34) {
      return { kind: 'shape', tool: 'circle', points: [{ x: minX, y: minY }, { x: maxX, y: maxY }] };
    }
    return { kind: 'shape', tool: 'rect', points: [{ x: minX, y: minY }, { x: maxX, y: maxY }] };
  }

  return { kind: 'freehand', tool: 'pen', points };
}

export function SmartboardCanvas({
  slides,
  currentPage,
  onChangePage,
  onUpdateSlides,
  quickPoll,
  onExitFullscreen,
}: SmartboardCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toolbarScrollRef = useRef<HTMLDivElement | null>(null);
  const lensCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const pdfDocRef = useRef<PdfDocumentProxy | null>(null);
  const pdfCacheRef = useRef<Map<string, RenderedPdfPage>>(new Map());
  const imgFallbackCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const [pdfReadyNonce, setPdfReadyNonce] = useState(0);
  const [pdfLoadingLabel, setPdfLoadingLabel] = useState<string | null>(null);
  const [renderedBox, setRenderedBox] = useState<{ w: number; h: number } | null>(null);
  const [stageSize, setStageSize] = useState({ w: 800, h: 520 });

  // Safe default: Poll OFF on refresh!
  const [pollDockEnabled, setPollDockEnabled] = useState(false);
  const [resultsDrawerOpen, setResultsDrawerOpen] = useState(false);

  // Surrounding Studio Background (NEVER alters the PDF underneath!)
  const [bgPreset, setBgPreset] = useState<StudioBgPreset>('dot_navy');
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [fullscreen, setFullscreen] = useState(false);
  const [toolbarLocked, setToolbarLocked] = useState(false);

  const clampZoom = useCallback((z: number) => Math.max(0.5, Math.min(3, Math.round(z * 100) / 100)), []);
  const handleZoomIn = useCallback(() => setZoom((z) => clampZoom(z + 0.25)), [clampZoom]);
  const handleZoomOut = useCallback(() => setZoom((z) => clampZoom(z - 0.25)), [clampZoom]);
  const handleZoomReset = useCallback(() => {
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
  }, []);

  // Modals / Popovers
  const [chatOpen, setChatOpen] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [answerKeyModalOpen, setAnswerKeyModalOpen] = useState(false);
  const [lbModalOpen, setLbModalOpen] = useState(false);
  const [resultOverlayOpen, setResultOverlayOpen] = useState(false);
  const [miniTimerOpen, setMiniTimerOpen] = useState(false);
  const [colorPopOpen, setColorPopOpen] = useState(false);
  const [shapesPopOpen, setShapesPopOpen] = useState(false);
  const [bgPopOpen, setBgPopOpen] = useState(false);
  const [clearMenuOpen, setClearMenuOpen] = useState(false);
  const [ansPopOpen, setAnsPopOpen] = useState(false);
  const [pollEditOpen, setPollEditOpen] = useState(false);

  // Tools State
  const [tool, setTool] = useState<SmartboardTool>('pen');
  const [penColor, setPenColor] = useState('#FACC15');
  const [penSize, setPenSize] = useState(5);
  const [penOpacity, setPenOpacity] = useState(1);
  const [favorites, setFavorites] = useState<FavoritePenPreset[]>(() => loadFavoritePens());

  // Teaching Aids (Non-destructive over original PDF!)
  const [rulerOn, setRulerOn] = useState(false);
  const [rulerY, setRulerY] = useState(260);
  const [spotlightOn, setSpotlightOn] = useState(false);
  const [spotlightShape, setSpotlightShape] = useState<'circle' | 'box'>('circle');
  const [spotlightPos, setSpotlightPos] = useState({ x: 320, y: 220, r: 120 });
  const [curtainOn, setCurtainOn] = useState(false);
  const [curtainRatio, setCurtainRatio] = useState(0.55);
  const [lensOn, setLensOn] = useState(false);
  const [lensPos, setLensPos] = useState({ x: 260, y: 220 });

  // Floating Overlays (localStorage saved X/Y/W/H)
  const [overlays, setOverlays] = useState<Record<OverlayId, OverlayRect>>(() => ({
    toolbox: loadOverlayRect('toolbox'),
    pollControl: loadOverlayRect('pollControl'),
    chat: loadOverlayRect('chat'),
    result: loadOverlayRect('result'),
    leaderboard: loadOverlayRect('leaderboard'),
    miniTimer: loadOverlayRect('miniTimer'),
  }));
  const updateOverlay = useCallback((id: OverlayId, next: OverlayRect) => {
    const minW = id === 'chat' ? 170 : 210;
    const minH = id === 'chat' ? 112 : 110;
    const clamped = clampOverlayRect(next, minW, minH);
    setOverlays((prev) => ({ ...prev, [id]: clamped }));
    saveOverlayRect(id, clamped);
  }, []);

  // Draggable Page Nav Pill
  const [pageNavPos, setPageNavPos] = useState<{ x: number; y: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    return loadXY(PAGENAV_POS_KEY, Math.max(12, vw - 224), 62);
  });
  const [pageJumpVal, setPageJumpVal] = useState(String(currentPage));
  const pageNavDragRef = useRef<{ dx: number; dy: number } | null>(null);

  // Draggable Horizontal Sliding Pill Toolbar
  const [toolbarPos, setToolbarPos] = useState<{ x: number; y: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    return loadXY(
      TOOLBAR_POS_KEY,
      Math.max(10, Math.round((vw - Math.min(vw - 20, 760)) / 2)),
      Math.max(130, vh - 160)
    );
  });
  const toolbarDragRef = useRef<{ dx: number; dy: number } | null>(null);

  // 50-Step Undo / Redo + 4-second Undo Clear Toast
  const [undoStacks, setUndoStacks] = useState<Record<number, SlideSnapshot[]>>({});
  const [redoStacks, setRedoStacks] = useState<Record<number, SlideSnapshot[]>>({});
  const [undoClearToast, setUndoClearToast] = useState<{
    pageNumber: number;
    snapshot: SlideSnapshot;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Drawing & Interaction Refs
  const isDrawingRef = useRef(false);
  const panStartRef = useRef<{ sx: number; sy: number; bx: number; by: number } | null>(null);
  const activeStrokeRef = useRef<DrawStroke | null>(null);
  const laserPointsRef = useRef<Array<{ x: number; y: number; ts: number }>>([]);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const dragStrokeRef = useRef<{ id: string; lastX: number; lastY: number; pushed: boolean } | null>(null);
  const [pendingBox, setPendingBox] = useState<{ nx: number; ny: number; kind: 'text' | 'sticky' } | null>(null);
  const [pendingBoxText, setPendingBoxText] = useState('');

  const safeIndex = Math.max(0, Math.min(Math.max(0, slides.length - 1), currentPage - 1));
  const activeSlide = slides[safeIndex];
  const totalPages = Math.max(1, slides.length);
  const isPollActive = Boolean(quickPoll?.session?.isPollActive);
  const showPollDock = pollDockEnabled || isPollActive;

  useEffect(() => {
    setPageJumpVal(String(currentPage));
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
    setSelectedStrokeId(null);
  }, [currentPage]);

  // Auto-open results drawer when live poll stops and shows result
  const prevPollActiveRef = useRef(isPollActive);
  useEffect(() => {
    if (prevPollActiveRef.current && !isPollActive && quickPoll?.session?.showResult) {
      setResultsDrawerOpen(true);
    }
    prevPollActiveRef.current = isPollActive;
  }, [isPollActive, quickPoll?.session?.showResult]);

  // Hydrate original raw PDF bytes from IndexedDB (zero compression!)
  useEffect(() => {
    let alive = true;
    loadPdfFileBytes().then(async (saved) => {
      if (!alive || !saved) return;
      try {
        const doc = await openPdfFromBytes(saved.bytes);
        if (alive) {
          pdfDocRef.current = doc;
          setPdfReadyNonce((n) => n + 1);
        }
      } catch {
        // ignore invalid blob
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  // Measure center stage area cleanly
  useEffect(() => {
    const measure = () => {
      if (stageRef.current) {
        const r = stageRef.current.getBoundingClientRect();
        setStageSize({ w: Math.max(120, Math.round(r.width)), h: Math.max(120, Math.round(r.height)) });
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setPageNavPos((prev) => ({
        x: Math.max(8, Math.min(Math.max(8, vw - 210), prev.x)),
        y: Math.max(58, Math.min(Math.max(58, vh - 190), prev.y)),
      }));
      setToolbarPos((prev) => ({
        x: Math.max(8, Math.min(Math.max(8, vw - 240), prev.x)),
        y: Math.max(100, Math.min(Math.max(100, vh - 125), prev.y)),
      }));
    };
    measure();
    const t = window.setTimeout(measure, 90);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, [showPollDock, resultsDrawerOpen, fullscreen]);

  useEffect(() => {
    if (!undoClearToast) return;
    const t = window.setTimeout(() => setUndoClearToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [undoClearToast]);

  useEffect(() => {
    if (!statusToast) return;
    const t = window.setTimeout(() => setStatusToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [statusToast]);

  // Compute EXACT native aspect-ratio PDF bounding box scaled proportionally by zoom!
  const mediaBox = useMemo<DrawBox>(() => {
    const padX = stageSize.w < 640 ? 8 : 16;
    const padY = 10;
    const availW = Math.max(120, stageSize.w - padX * 2);
    const availH = Math.max(120, stageSize.h - padY * 2);

    const hasMedia = Boolean(
      activeSlide?.pdfPageIndex || activeSlide?.imageDataUrl || activeSlide?.thumbDataUrl
    );
    if (!hasMedia) {
      const zw = Math.round(availW * zoom);
      const zh = Math.round(availH * zoom);
      return {
        x: Math.round((stageSize.w - zw) / 2) + panOffset.x,
        y: Math.round((stageSize.h - zh) / 2) + panOffset.y,
        w: zw,
        h: zh,
      };
    }

    const w = renderedBox?.w || activeSlide?.naturalWidth || 840;
    const h = renderedBox?.h || activeSlide?.naturalHeight || 560;
    const fitScale = Math.min(availW / Math.max(1, w), availH / Math.max(1, h));
    const drawW = Math.max(1, Math.round(w * fitScale * zoom));
    const drawH = Math.max(1, Math.round(h * fitScale * zoom));

    return {
      x: Math.round((stageSize.w - drawW) / 2) + panOffset.x,
      y: Math.round((stageSize.h - drawH) / 2) + panOffset.y,
      w: drawW,
      h: drawH,
    };
  }, [stageSize, renderedBox, panOffset, zoom, activeSlide?.pdfPageIndex, activeSlide?.imageDataUrl, activeSlide?.thumbDataUrl, activeSlide?.naturalWidth, activeSlide?.naturalHeight]);

  // 1:1 EXACT ORIGINAL PDF CANVAS RENDERER (bundled Vite worker, true colors, ultra-sharp DPR!)
  useEffect(() => {
    const pdfCanvas = pdfCanvasRef.current;
    if (!pdfCanvas) return;
    const ctx = pdfCanvas.getContext('2d');
    if (!ctx) return;

    const doc = pdfDocRef.current;
    const pIdx = activeSlide?.pdfPageIndex;
    const padX = stageSize.w < 640 ? 8 : 16;
    const padY = 10;
    const availW = Math.max(120, stageSize.w - padX * 2);
    const availH = Math.max(120, stageSize.h - padY * 2);

    let alive = true;

    const paintRendered = (res: RenderedPdfPage) => {
      if (!alive || !pdfCanvasRef.current) return;
      pdfCanvasRef.current.width = res.canvas.width;
      pdfCanvasRef.current.height = res.canvas.height;
      const c = pdfCanvasRef.current.getContext('2d');
      if (c) {
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = 'high';
        c.clearRect(0, 0, pdfCanvasRef.current.width, pdfCanvasRef.current.height);
        c.drawImage(res.canvas, 0, 0);
      }
      setRenderedBox({ w: res.displayWidth, h: res.displayHeight });
      setPdfLoadingLabel(null);
    };

    if (doc && pIdx) {
      // Render sharply when zoomed in (bucketed so minor adjustments hit cache smoothly)
      const zoomBucket = zoom <= 1 ? 1 : Math.min(2.5, Math.ceil(zoom * 2) / 2);
      const reqW = Math.min(2600, Math.round(availW * zoomBucket));
      const reqH = Math.min(2600, Math.round(availH * zoomBucket));
      const cacheKey = `${pIdx}_${reqW}x${reqH}`;
      const cached = pdfCacheRef.current.get(cacheKey);
      if (cached) {
        paintRendered(cached);
      } else {
        setPdfLoadingLabel(`Loading page ${pIdx} / ${doc.numPages}...`);
        // Evict pages outside [current - 1, current + 1]
        const keep = new Set([pIdx - 1, pIdx, pIdx + 1]);
        for (const k of Array.from(pdfCacheRef.current.keys())) {
          if (!keep.has(Number(k.split('_')[0]))) pdfCacheRef.current.delete(k);
        }

        renderPdfPageExact(doc, pIdx, reqW, reqH)
          .then((res) => {
            if (!res) return;
            for (const oldKey of Array.from(pdfCacheRef.current.keys())) {
              if (oldKey.startsWith(`${pIdx}_`)) pdfCacheRef.current.delete(oldKey);
            }
            pdfCacheRef.current.set(cacheKey, res);
            paintRendered(res);
          })
          .catch(() => setPdfLoadingLabel(null));
      }

      // Gently pre-warm neighbor pages at standard fit resolution
      if (zoomBucket === 1) {
        for (const n of [pIdx - 1, pIdx + 1]) {
          if (n < 1 || n > doc.numPages) continue;
          const has = Array.from(pdfCacheRef.current.keys()).some((k) => k.startsWith(`${n}_`));
          if (!has) {
            renderPdfPageExact(doc, n, availW, availH)
              .then((r) => {
                if (r && alive) pdfCacheRef.current.set(`${n}_${availW}x${availH}`, r);
              })
              .catch(() => {});
          }
        }
      }
    } else if (activeSlide?.imageDataUrl || activeSlide?.thumbDataUrl) {
      const src = (activeSlide.imageDataUrl || activeSlide.thumbDataUrl)!;
      let img = imgFallbackCacheRef.current.get(src);
      if (!img) {
        img = new Image();
        img.src = src;
        imgFallbackCacheRef.current.set(src, img);
      }
      const drawFallback = () => {
        if (!alive || !pdfCanvasRef.current || !img) return;
        const fitScale = Math.min(
          availW / Math.max(1, img.naturalWidth),
          availH / Math.max(1, img.naturalHeight)
        );
        pdfCanvasRef.current.width = Math.max(1, img.naturalWidth);
        pdfCanvasRef.current.height = Math.max(1, img.naturalHeight);
        const c = pdfCanvasRef.current.getContext('2d');
        if (c) {
          c.imageSmoothingEnabled = true;
          c.imageSmoothingQuality = 'high';
          c.drawImage(img, 0, 0);
        }
        setRenderedBox({
          w: Math.max(1, Math.round(img.naturalWidth * fitScale)),
          h: Math.max(1, Math.round(img.naturalHeight * fitScale)),
        });
      };
      if (img.complete && img.naturalWidth > 0) drawFallback();
      else img.onload = drawFallback;
    } else {
      ctx.clearRect(0, 0, pdfCanvas.width, pdfCanvas.height);
      setRenderedBox(null);
      setPdfLoadingLabel(null);
    }

    return () => {
      alive = false;
    };
  }, [pdfReadyNonce, activeSlide?.pdfPageIndex, activeSlide?.imageDataUrl, activeSlide?.thumbDataUrl, stageSize.w, stageSize.h, zoom]);

  // Normalized ink coordinate mapping relative to the EXACT mediaBox!
  const toNorm = useCallback(
    (clientX: number, clientY: number) => {
      const r = stageRef.current?.getBoundingClientRect();
      if (!r) return { x: 0.5, y: 0.5 };
      return {
        x: (clientX - r.left - mediaBox.x) / Math.max(1, mediaBox.w),
        y: (clientY - r.top - mediaBox.y) / Math.max(1, mediaBox.h),
      };
    },
    [mediaBox]
  );

  const toScreen = useCallback(
    (pt: { x: number; y: number }) => ({
      x: mediaBox.x + pt.x * mediaBox.w,
      y: mediaBox.y + pt.y * mediaBox.h,
    }),
    [mediaBox]
  );

  // Sync ink overlay canvas to DPR
  useEffect(() => {
    const c = inkCanvasRef.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(stageSize.w * dpr));
    const h = Math.max(1, Math.round(stageSize.h * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
  }, [stageSize]);

  // Draw ALL vector strokes + sticky notes + text boxes + laser trail strictly ON TOP of original PDF
  const renderInk = useCallback(() => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    const drawStroke = (s: DrawStroke, selected: boolean) => {
      if (!s.points || s.points.length === 0) return;
      const validNorm = s.points.every((p) => p.x >= -2 && p.x <= 3 && p.y >= -2 && p.y <= 3);
      if (!validNorm) return;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const baseAlpha = typeof s.opacity === 'number' ? s.opacity : 1;

      if (s.tool === 'pixel_eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = s.size * 3.8;
      } else if (s.tool === 'highlighter') {
        ctx.globalAlpha = 0.34 * baseAlpha;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size * 4.2;
      } else if (s.tool === 'glow') {
        ctx.globalAlpha = baseAlpha;
        ctx.strokeStyle = s.color;
        ctx.shadowColor = s.color;
        ctx.shadowBlur = Math.max(12, s.size * 3.2);
        ctx.lineWidth = s.size * 1.3;
      } else if (s.tool === 'marker') {
        ctx.globalAlpha = 0.82 * baseAlpha;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size * 2.5;
      } else if (s.tool === 'calligraphy') {
        ctx.globalAlpha = baseAlpha;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size * 1.85;
      } else {
        ctx.globalAlpha = baseAlpha;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
      }

      if (s.kind === 'shape' && s.points.length >= 2) {
        const p0 = toScreen(s.points[0]);
        const p1 = toScreen(s.points[s.points.length - 1]);
        ctx.beginPath();
        if (s.tool === 'line' || s.tool === 'dotted_line') {
          if (s.tool === 'dotted_line') ctx.setLineDash([8, 6]);
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        } else if (s.tool === 'arrow' || s.tool === 'double_arrow') {
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
          const head = (a: { x: number; y: number }, b: { x: number; y: number }) => {
            const ang = Math.atan2(b.y - a.y, b.x - a.x);
            const len = Math.max(12, s.size * 3.2);
            ctx.beginPath();
            ctx.moveTo(b.x, b.y);
            ctx.lineTo(b.x - len * Math.cos(ang - Math.PI / 6), b.y - len * Math.sin(ang - Math.PI / 6));
            ctx.moveTo(b.x, b.y);
            ctx.lineTo(b.x - len * Math.cos(ang + Math.PI / 6), b.y - len * Math.sin(ang + Math.PI / 6));
            ctx.stroke();
          };
          head(p0, p1);
          if (s.tool === 'double_arrow') head(p1, p0);
        } else if (s.tool === 'rect') {
          ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
        } else if (s.tool === 'rounded_card') {
          const rx = Math.min(p0.x, p1.x);
          const ry = Math.min(p0.y, p1.y);
          const rw = Math.abs(p1.x - p0.x);
          const rh = Math.abs(p1.y - p0.y);
          ctx.roundRect(rx, ry, rw, rh, 12);
          ctx.save();
          ctx.globalAlpha = 0.16;
          ctx.fillStyle = s.color;
          ctx.fill();
          ctx.restore();
          ctx.stroke();
        } else if (s.tool === 'circle') {
          ctx.ellipse(
            (p0.x + p1.x) / 2,
            (p0.y + p1.y) / 2,
            Math.max(1, Math.abs(p1.x - p0.x) / 2),
            Math.max(1, Math.abs(p1.y - p0.y) / 2),
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        } else if (s.tool === 'triangle') {
          ctx.moveTo((p0.x + p1.x) / 2, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(p0.x, p1.y);
          ctx.closePath();
          ctx.stroke();
        } else if (s.tool === 'checkmark') {
          const x = Math.min(p0.x, p1.x);
          const y = Math.min(p0.y, p1.y);
          const w = Math.max(24, Math.abs(p1.x - p0.x));
          const h = Math.max(20, Math.abs(p1.y - p0.y));
          ctx.moveTo(x, y + h * 0.55);
          ctx.lineTo(x + w * 0.36, y + h * 0.92);
          ctx.lineTo(x + w, y + h * 0.1);
          ctx.stroke();
        } else if (s.tool === 'cross') {
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.moveTo(p1.x, p0.y);
          ctx.lineTo(p0.x, p1.y);
          ctx.stroke();
        } else if (s.tool === 'star') {
          const cx = (p0.x + p1.x) / 2;
          const cy = (p0.y + p1.y) / 2;
          const r = Math.max(14, Math.hypot(p1.x - p0.x, p1.y - p0.y) / 2);
          for (let i = 0; i < 10; i += 1) {
            const rad = i % 2 === 0 ? r : r * 0.45;
            const ang = (Math.PI * i) / 5 - Math.PI / 2;
            const sx = cx + Math.cos(ang) * rad;
            const sy = cy + Math.sin(ang) * rad;
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
          ctx.stroke();
        } else if (s.tool === 'curly_brace') {
          const midY = (p0.y + p1.y) / 2;
          const dir = p1.x >= p0.x ? 14 : -14;
          ctx.moveTo(p0.x, p0.y);
          ctx.quadraticCurveTo(p0.x + dir, p0.y, p0.x + dir * 0.5, (p0.y + midY) / 2);
          ctx.lineTo(p0.x + dir, midY);
          ctx.lineTo(p0.x + dir * 0.5, (midY + p1.y) / 2);
          ctx.quadraticCurveTo(p0.x + dir, p1.y, p0.x, p1.y);
          ctx.stroke();
        }
      } else {
        const pts = s.points.map(toScreen);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        if (pts.length === 1) {
          ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
        } else {
          for (let i = 1; i < pts.length - 1; i += 1) {
            const mx = (pts[i].x + pts[i + 1].x) / 2;
            const my = (pts[i].y + pts[i + 1].y) / 2;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
          }
          ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        }
        ctx.stroke();
      }

      if (selected) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        const pts = s.points.map(toScreen);
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        ctx.strokeRect(
          Math.min(...xs) - 8,
          Math.min(...ys) - 8,
          Math.max(...xs) - Math.min(...xs) + 16,
          Math.max(...ys) - Math.min(...ys) + 16
        );
      }
      ctx.restore();
    };

    for (const s of activeSlide?.strokes || []) drawStroke(s, s.id === selectedStrokeId);
    if (activeStrokeRef.current) drawStroke(activeStrokeRef.current, false);

    // Text Boxes & Sticky Grammar Rule Cards
    for (const it of activeSlide?.items || []) {
      if (it.x < -2 || it.x > 3 || it.y < -2 || it.y > 3) continue;
      const p = toScreen({ x: it.x, y: it.y });
      ctx.save();
      if (it.kind === 'sticky') {
        const bw = it.width || 220;
        const bh = it.height || 92;
        ctx.fillStyle = it.bgColor || '#FEF08A';
        ctx.strokeStyle = '#EAB308';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, bw, bh, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0B1220';
        ctx.font = `bold ${it.fontSize || 15}px "DM Sans", sans-serif`;
        ctx.fillText(it.text.slice(0, 60), p.x + 12, p.y + 30, bw - 24);
      } else {
        ctx.fillStyle = it.color || '#FACC15';
        ctx.font = `bold ${it.fontSize || 22}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(it.text, p.x, p.y);
      }
      ctx.restore();
    }

    // Glowing Auto-Fading Laser Trail (~1.2s fade, never saved!)
    const now = Date.now();
    laserPointsRef.current = laserPointsRef.current.filter((p) => now - p.ts < 1200);
    if (laserPointsRef.current.length > 1) {
      for (let i = 1; i < laserPointsRef.current.length; i += 1) {
        const prev = toScreen(laserPointsRef.current[i - 1]);
        const cur = toScreen(laserPointsRef.current[i]);
        const alpha = Math.max(0, 1 - (now - laserPointsRef.current[i].ts) / 1200);
        ctx.save();
        ctx.strokeStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.shadowColor = '#EF4444';
        ctx.shadowBlur = 16;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cur.x, cur.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [activeSlide, toScreen, selectedStrokeId]);

  useEffect(() => {
    renderInk();
  }, [renderInk]);

  useEffect(() => {
    if (tool !== 'laser') return;
    let raf = 0;
    const tick = () => {
      if (laserPointsRef.current.length > 0) renderInk();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tool, renderInk]);

  // Magnifier Lens preview (draws crystal-clear 2.2x crop directly from high-DPI PDF canvas WITHOUT altering PDF!)
  useEffect(() => {
    if (!lensOn || !lensCanvasRef.current || !pdfCanvasRef.current) return;
    const out = lensCanvasRef.current;
    const octx = out.getContext('2d');
    const src = pdfCanvasRef.current;
    if (!octx || src.width === 0 || src.height === 0) return;

    const diam = out.width;
    octx.clearRect(0, 0, diam, diam);
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, diam, diam);

    const relX = (lensPos.x - mediaBox.x) / Math.max(1, mediaBox.w);
    const relY = (lensPos.y - mediaBox.y) / Math.max(1, mediaBox.h);
    const sx = relX * src.width;
    const sy = relY * src.height;
    const cropW = src.width / 2.2;
    const cropH = (cropW * diam) / diam;
    octx.drawImage(src, sx - cropW / 2, sy - cropH / 2, cropW, cropH, 0, 0, diam, diam);
  }, [lensOn, lensPos, mediaBox, renderedBox]);

  // Undo / Redo / Clear Helpers (50-step stack!)
  const pushUndo = useCallback((pageNum: number, slide: SmartboardSlide) => {
    const snap: SlideSnapshot = {
      strokes: JSON.parse(JSON.stringify(slide.strokes || [])),
      items: JSON.parse(JSON.stringify(slide.items || [])),
    };
    setUndoStacks((p) => ({ ...p, [pageNum]: [...(p[pageNum] || []).slice(-49), snap] }));
    setRedoStacks((p) => ({ ...p, [pageNum]: [] }));
  }, []);

  const updateActiveSlide = useCallback(
    (updater: (s: SmartboardSlide) => SmartboardSlide) => {
      onUpdateSlides(slides.map((s, idx) => (idx === safeIndex ? updater(s) : s)));
    },
    [onUpdateSlides, safeIndex, slides]
  );

  const handleUndo = () => {
    if (!activeSlide) return;
    const stack = undoStacks[activeSlide.pageNumber] || [];
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    const cur: SlideSnapshot = { strokes: activeSlide.strokes || [], items: activeSlide.items || [] };
    setUndoStacks((p) => ({ ...p, [activeSlide.pageNumber]: stack.slice(0, -1) }));
    setRedoStacks((p) => ({ ...p, [activeSlide.pageNumber]: [...(p[activeSlide.pageNumber] || []), cur] }));
    updateActiveSlide((s) => ({ ...s, strokes: prev.strokes, items: prev.items }));
  };

  const handleRedo = () => {
    if (!activeSlide) return;
    const stack = redoStacks[activeSlide.pageNumber] || [];
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    const cur: SlideSnapshot = { strokes: activeSlide.strokes || [], items: activeSlide.items || [] };
    setRedoStacks((p) => ({ ...p, [activeSlide.pageNumber]: stack.slice(0, -1) }));
    setUndoStacks((p) => ({ ...p, [activeSlide.pageNumber]: [...(p[activeSlide.pageNumber] || []), cur] }));
    updateActiveSlide((s) => ({ ...s, strokes: next.strokes, items: next.items }));
  };

  const handleClearInk = () => {
    if (!activeSlide) return;
    const snapshot: SlideSnapshot = {
      strokes: JSON.parse(JSON.stringify(activeSlide.strokes || [])),
      items: JSON.parse(JSON.stringify(activeSlide.items || [])),
    };
    pushUndo(activeSlide.pageNumber, activeSlide);
    updateActiveSlide((s) => ({ ...s, strokes: [], items: [] }));
    setSelectedStrokeId(null);
    setUndoClearToast({ pageNumber: activeSlide.pageNumber, snapshot });
    setClearMenuOpen(false);
  };

  const handleClearAllPagesInk = () => {
    if (!window.confirm('Clear ink and notes on ALL pages? (Original PDF stays safe!)')) return;
    onUpdateSlides(slides.map((s) => ({ ...s, strokes: [], items: [] })));
    setSelectedStrokeId(null);
    setClearMenuOpen(false);
    setStatusToast('Cleared ink on all pages.');
  };

  // Upload Original PDF
  const handlePdfUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusToast('Importing original PDF...');
    try {
      const res = await importQuizPdfFile(file, (_c, _t, msg) => setStatusToast(msg));
      pdfDocRef.current = res.pdfDoc;
      pdfCacheRef.current.clear();
      onUpdateSlides(res.slides);
      onChangePage(1);
      setPdfReadyNonce((n) => n + 1);
      setStatusToast(`Loaded ${res.pageCount} original PDF pages!`);
    } catch (err) {
      setStatusToast(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  // Snap current slide PNG (Original PDF + Ink)
  const handleSnapPng = () => {
    if (!pdfCanvasRef.current || !inkCanvasRef.current) return;
    const out = document.createElement('canvas');
    out.width = Math.max(800, mediaBox.w * 2);
    out.height = Math.max(600, mediaBox.h * 2);
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    if (pdfCanvasRef.current.width > 0) {
      ctx.drawImage(pdfCanvasRef.current, 0, 0, out.width, out.height);
    }
    ctx.drawImage(
      inkCanvasRef.current,
      mediaBox.x * Math.min(window.devicePixelRatio || 1, 2),
      mediaBox.y * Math.min(window.devicePixelRatio || 1, 2),
      mediaBox.w * Math.min(window.devicePixelRatio || 1, 2),
      mediaBox.h * Math.min(window.devicePixelRatio || 1, 2),
      0,
      0,
      out.width,
      out.height
    );
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `pk_slide_page_${currentPage}.png`;
    a.click();
    setStatusToast('Saved slide PNG!');
  };

  // Export Annotated PDF
  const handleExportPdf = () => {
    if (!pdfCanvasRef.current) return;
    const doc = new jsPDF({
      orientation: mediaBox.w >= mediaBox.h ? 'landscape' : 'portrait',
      unit: 'px',
      format: [mediaBox.w, mediaBox.h],
    });
    const out = document.createElement('canvas');
    out.width = mediaBox.w * 2;
    out.height = mediaBox.h * 2;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, out.width, out.height);
      if (pdfCanvasRef.current.width > 0) {
        ctx.drawImage(pdfCanvasRef.current, 0, 0, out.width, out.height);
      }
      if (inkCanvasRef.current) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ctx.drawImage(
          inkCanvasRef.current,
          mediaBox.x * dpr,
          mediaBox.y * dpr,
          mediaBox.w * dpr,
          mediaBox.h * dpr,
          0,
          0,
          out.width,
          out.height
        );
      }
      doc.addImage(out.toDataURL('image/png'), 'PNG', 0, 0, mediaBox.w, mediaBox.h);
    }
    doc.save(`pk_annotated_page_${currentPage}.pdf`);
    setStatusToast('Exported annotated PDF!');
  };

  // Pointer Handlers on Ink Layer
  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!activeSlide) return;
    setColorPopOpen(false);
    setShapesPopOpen(false);
    setBgPopOpen(false);
    setClearMenuOpen(false);
    setAnsPopOpen(false);
    setPollEditOpen(false);

    if (tool === 'hand') {
      e.currentTarget.setPointerCapture(e.pointerId);
      panStartRef.current = { sx: e.clientX, sy: e.clientY, bx: panOffset.x, by: panOffset.y };
      return;
    }

    const np = toNorm(e.clientX, e.clientY);

    if (tool === 'text' || tool === 'sticky') {
      setPendingBox({ nx: np.x, ny: np.y, kind: tool });
      setPendingBoxText('');
      return;
    }

    if (tool === 'stroke_eraser') {
      const hit = (activeSlide.strokes || []).find((st) =>
        st.points.some((p) => Math.hypot(p.x - np.x, p.y - np.y) <= 0.04)
      );
      if (hit) {
        pushUndo(activeSlide.pageNumber, activeSlide);
        updateActiveSlide((s) => ({ ...s, strokes: s.strokes.filter((x) => x.id !== hit.id) }));
      }
      return;
    }

    if (tool === 'select') {
      const hit = [...(activeSlide.strokes || [])]
        .reverse()
        .find((st) => st.points.some((p) => Math.hypot(p.x - np.x, p.y - np.y) <= 0.045));
      if (hit) {
        e.currentTarget.setPointerCapture(e.pointerId);
        setSelectedStrokeId(hit.id);
        dragStrokeRef.current = { id: hit.id, lastX: np.x, lastY: np.y, pushed: false };
      } else {
        setSelectedStrokeId(null);
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;

    if (tool === 'laser') {
      laserPointsRef.current.push({ x: np.x, y: np.y, ts: Date.now() });
      renderInk();
      return;
    }

    const isShape = [
      'line',
      'dotted_line',
      'arrow',
      'double_arrow',
      'rect',
      'rounded_card',
      'circle',
      'triangle',
      'checkmark',
      'cross',
      'star',
      'curly_brace',
    ].includes(tool);

    activeStrokeRef.current = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: isShape ? 'shape' : 'freehand',
      tool,
      color: penColor,
      size: penSize,
      opacity: penOpacity,
      points: [np],
    };
    renderInk();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (tool === 'hand' && panStartRef.current) {
      setPanOffset({
        x: panStartRef.current.bx + (e.clientX - panStartRef.current.sx),
        y: panStartRef.current.by + (e.clientY - panStartRef.current.sy),
      });
      return;
    }

    if (tool === 'select' && dragStrokeRef.current && activeSlide) {
      const np = toNorm(e.clientX, e.clientY);
      const dx = np.x - dragStrokeRef.current.lastX;
      const dy = np.y - dragStrokeRef.current.lastY;
      dragStrokeRef.current.lastX = np.x;
      dragStrokeRef.current.lastY = np.y;
      if (!dragStrokeRef.current.pushed) {
        pushUndo(activeSlide.pageNumber, activeSlide);
        dragStrokeRef.current.pushed = true;
      }
      const targetId = dragStrokeRef.current.id;
      updateActiveSlide((s) => ({
        ...s,
        strokes: s.strokes.map((st) =>
          st.id === targetId
            ? { ...st, points: st.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) }
            : st
        ),
      }));
      return;
    }

    if (!isDrawingRef.current) return;
    const np = toNorm(e.clientX, e.clientY);

    if (tool === 'laser') {
      laserPointsRef.current.push({ x: np.x, y: np.y, ts: Date.now() });
      renderInk();
      return;
    }

    const st = activeStrokeRef.current;
    if (!st) return;
    if (st.kind === 'shape') {
      st.points = [st.points[0], np];
    } else {
      st.points.push(np);
    }
    renderInk();
  };

  const handlePointerUp = () => {
    panStartRef.current = null;
    dragStrokeRef.current = null;
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    let st = activeStrokeRef.current;
    activeStrokeRef.current = null;

    if (st && activeSlide) {
      if (st.tool === 'magic') {
        const rec = autoRecognizeShape(st.points);
        st = { ...st, kind: rec.kind, tool: rec.tool, points: rec.points };
      }
      pushUndo(activeSlide.pageNumber, activeSlide);
      updateActiveSlide((s) => ({ ...s, strokes: [...(s.strokes || []), st!] }));
    }
    renderInk();
  };

  // Draggable Toolbar & Page Nav
  const startNavDrag = (e: ReactPointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pageNavDragRef.current = { dx: e.clientX - pageNavPos.x, dy: e.clientY - pageNavPos.y };
  };
  const moveNavDrag = (e: ReactPointerEvent) => {
    if (!pageNavDragRef.current) return;
    setPageNavPos({
      x: Math.max(8, Math.min(window.innerWidth - 206, e.clientX - pageNavDragRef.current.dx)),
      y: Math.max(58, Math.min(window.innerHeight - 170, e.clientY - pageNavDragRef.current.dy)),
    });
  };
  const endNavDrag = () => {
    if (!pageNavDragRef.current) return;
    pageNavDragRef.current = null;
    saveXY(PAGENAV_POS_KEY, pageNavPos.x, pageNavPos.y);
  };

  const startTbDrag = (e: ReactPointerEvent) => {
    if (toolbarLocked) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    toolbarDragRef.current = { dx: e.clientX - toolbarPos.x, dy: e.clientY - toolbarPos.y };
  };
  const moveTbDrag = (e: ReactPointerEvent) => {
    if (!toolbarDragRef.current) return;
    setToolbarPos({
      x: Math.max(8, Math.min(window.innerWidth - 220, e.clientX - toolbarDragRef.current.dx)),
      y: Math.max(64, Math.min(window.innerHeight - 115, e.clientY - toolbarDragRef.current.dy)),
    });
  };
  const endTbDrag = () => {
    if (!toolbarDragRef.current) return;
    toolbarDragRef.current = null;
    saveXY(TOOLBAR_POS_KEY, toolbarPos.x, toolbarPos.y);
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setFullscreen(false);
    }
  };

  const bgDef = BG_PRESETS.find((b) => b.id === bgPreset) || BG_PRESETS[0];
  const counts = quickPoll?.session?.counts || { A: 0, B: 0, C: 0, D: 0, portal: 0, ytChat: 0, total: 0 };
  const totalVotes = Math.max(0, counts.total || counts.A + counts.B + counts.C + counts.D);
  const fastestList = quickPoll?.session?.fastestResponders || [];
  const activeKey = quickPoll?.activeKeyOption || 'A';
  const activeKeyCount = (quickPoll?.answerKeyEntries || []).filter((e) => !e.isSkipped).length;
  const qNo = quickPoll?.currentQuestionNo || 1;
  const timerSecLeft = quickPoll?.remainingSecCeil || 0;
  const ptsVal = quickPoll?.session?.pointsPerQuestion || 50;

  return (
    <div className="fixed inset-0 z-50 bg-[#08111F] text-[#F8FAFC] flex flex-col overflow-hidden select-none">
      {/* =================================================================
          ZONE 1: ULTRA-COLORFUL TOP HEADER BAR (~52px + safe-area-inset-top)
         ================================================================= */}
      <header
        className="w-full bg-[#0B1526] border-b border-[#1E3350] px-2.5 sm:px-3 pb-2 shrink-0 flex items-center gap-2 overflow-x-auto no-scrollbar flex-nowrap"
        style={{ paddingTop: 'max(8px, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-2 shrink-0 pr-1">
          <img
            src={BRAND_EMBLEM_URL}
            alt="PK Hub"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover border-2 border-[#FBBF24] shrink-0"
          />
          <span className="text-xs sm:text-sm font-black tracking-tight text-white whitespace-nowrap">
            P.K. THE ENGLISH HUB
          </span>
        </div>

        <div className="h-5 w-px bg-[#1E3350] shrink-0" />

        <button
          type="button"
          onClick={() => {
            setChatOpen(false);
            setChallengeOpen(false);
            setAnswerKeyModalOpen(false);
            setLbModalOpen(false);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-[#2563EB] border border-[#60A5FA] text-white text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-[#BAE6FD]" />
          Board
        </button>

        <button
          type="button"
          onClick={() => setPollDockEnabled((v) => !v)}
          className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
            showPollDock
              ? 'bg-[#0C4A6E] border-[#38BDF8] text-[#7DD3FC]'
              : 'bg-[#132238] border-[#38BDF8]/60 text-[#38BDF8]'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 text-[#38BDF8]" />
          Quick Poll
        </button>

        <button
          type="button"
          onClick={() => setChatOpen((v) => !v)}
          className="px-2.5 py-1.5 rounded-xl border border-[#22D3EE] text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer cyber-cyan-glow text-white"
          style={{
            background: chatOpen
              ? 'linear-gradient(90deg, #06B6D4 0%, #8B5CF6 100%)'
              : 'linear-gradient(90deg, #0C2D48 0%, #241645 100%)',
          }}
        >
          <MessageSquareText className="w-3.5 h-3.5 text-[#67E8F9]" />
          Chat
        </button>

        <button
          type="button"
          onClick={() => setChallengeOpen((v) => !v)}
          className="px-2.5 py-1.5 rounded-xl border border-[#F97316] text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer text-[#FED7AA]"
          style={{
            background: challengeOpen
              ? 'linear-gradient(90deg, #EA580C 0%, #DC2626 100%)'
              : 'linear-gradient(90deg, #3A1D0A 0%, #3B1020 100%)',
          }}
        >
          <Zap className="w-3.5 h-3.5 text-[#FB923C]" />
          Challenge
        </button>

        <button
          type="button"
          onClick={() => {
            if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
            onExitFullscreen?.();
          }}
          className="ml-auto px-2.5 py-1.5 rounded-xl bg-[#3B1020] border border-[#F43F5E] text-[#FB7185] text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Exit
        </button>
      </header>

      {/* =================================================================
          ZONE 3: EXACT 1:1 ORIGINAL PDF STAGE + ALIGNED INK LAYER
          NO filter, NO invert, NO mix-blend-mode, NO wrapper card border!
         ================================================================= */}
      <div
        ref={stageRef}
        className="flex-1 min-h-0 w-full relative overflow-hidden"
        style={{ background: bgDef.css, backgroundSize: bgDef.size }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setZoom((z) => clampZoom(z + (e.deltaY < 0 ? 0.15 : -0.15)));
          }
        }}
      >
        {/* Pure Original PDF Canvas (exact native aspect ratio, zero distortion!) */}
        <canvas
          ref={pdfCanvasRef}
          className="absolute pointer-events-none block"
          style={{
            left: `${mediaBox.x}px`,
            top: `${mediaBox.y}px`,
            width: `${mediaBox.w}px`,
            height: `${mediaBox.h}px`,
            display: renderedBox ? 'block' : 'none',
          }}
        />

        {/* Crisp Vector Ink & Laser Layer Strictly On Top */}
        <canvas
          ref={inkCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`absolute inset-0 w-full h-full block touch-none ${
            tool === 'hand'
              ? 'cursor-grab active:cursor-grabbing'
              : tool === 'text' || tool === 'sticky'
                ? 'cursor-text'
                : 'cursor-crosshair'
          }`}
        />

        {/* Loading indicator for active PDF page */}
        {pdfLoadingLabel && (
          <div className="pointer-events-none fixed left-1/2 -translate-x-1/2 top-[106px] z-20 px-3.5 py-1.5 rounded-full bg-[#0B1526] border border-[#22D3EE] text-[#22D3EE] text-xs font-extrabold inline-flex items-center gap-2 shadow-xl">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            {pdfLoadingLabel}
          </div>
        )}

        {/* Teaching Aid: Straight-Edge Ruler */}
        {rulerOn && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              const startY = e.clientY;
              const baseY = rulerY;
              const mv = (ev: PointerEvent) => setRulerY(Math.max(20, Math.min(stageSize.h - 20, baseY + ev.clientY - startY)));
              const up = () => {
                window.removeEventListener('pointermove', mv);
                window.removeEventListener('pointerup', up);
              };
              window.addEventListener('pointermove', mv);
              window.addEventListener('pointerup', up);
            }}
            style={{ top: rulerY }}
            className="absolute left-3 right-3 h-7 bg-[#0EA5E9]/90 border-2 border-[#7DD3FC] rounded-lg flex items-center justify-between px-3 text-[10px] font-black text-[#08111F] cursor-ns-resize touch-none shadow-lg z-20"
          >
            <span>RULER GUIDE — Drag up/down</span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setRulerOn(false)}
              className="w-5 h-5 rounded bg-[#08111F] text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Teaching Aid: Answer Reveal Curtain */}
        {curtainOn && (
          <div
            className="absolute left-0 right-0 bottom-0 bg-[#1E1B4B] border-t-4 border-[#A855F7] z-20 flex flex-col items-center justify-start pt-2"
            style={{ height: `${Math.round(curtainRatio * 100)}%` }}
          >
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                const startY = e.clientY;
                const base = curtainRatio;
                const mv = (ev: PointerEvent) =>
                  setCurtainRatio(Math.max(0.12, Math.min(0.88, base - (ev.clientY - startY) / Math.max(100, stageSize.h))));
                const up = () => {
                  window.removeEventListener('pointermove', mv);
                  window.removeEventListener('pointerup', up);
                };
                window.addEventListener('pointermove', mv);
                window.addEventListener('pointerup', up);
              }}
              className="px-4 py-1 rounded-full bg-[#A855F7] text-white text-[11px] font-extrabold cursor-ns-resize touch-none inline-flex items-center gap-2"
            >
              <span>▲ Drag Curtain ▲</span>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setCurtainOn(false)}
                className="w-4 h-4 rounded-full bg-[#08111F] flex items-center justify-center cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>
        )}

        {/* Teaching Aid: Movable Spotlight Focus Shade */}
        {spotlightOn && (
          <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                const ox = e.clientX - spotlightPos.x;
                const oy = e.clientY - spotlightPos.y;
                const mv = (ev: PointerEvent) => setSpotlightPos((p) => ({ ...p, x: ev.clientX - ox, y: ev.clientY - oy }));
                const up = () => {
                  window.removeEventListener('pointermove', mv);
                  window.removeEventListener('pointerup', up);
                };
                window.addEventListener('pointermove', mv);
                window.addEventListener('pointerup', up);
              }}
              className={`absolute pointer-events-auto cursor-move touch-none border-2 border-[#FBBF24] ${
                spotlightShape === 'circle' ? 'rounded-full' : 'rounded-2xl'
              }`}
              style={{
                left: spotlightPos.x - spotlightPos.r,
                top: spotlightPos.y - spotlightPos.r * (spotlightShape === 'circle' ? 1 : 0.65),
                width: spotlightPos.r * 2,
                height: spotlightPos.r * (spotlightShape === 'circle' ? 2 : 1.3),
                boxShadow: '0 0 0 200vmax rgba(8, 17, 31, 0.76)',
              }}
            >
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-[#0B1526] border border-[#FBBF24] rounded-lg p-0.5 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => setSpotlightShape((s) => (s === 'circle' ? 'box' : 'circle'))}
                  className="px-1.5 py-0.5 text-[9px] font-extrabold text-[#FBBF24] cursor-pointer"
                >
                  {spotlightShape === 'circle' ? 'Box' : 'Circle'}
                </button>
                <button
                  type="button"
                  onClick={() => setSpotlightOn(false)}
                  className="px-1.5 py-0.5 text-[9px] font-extrabold text-[#FB7185] cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Teaching Aid: Local Magnifier Lens Bubble (NO zoom/distortion of PDF!) */}
        {lensOn && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              const ox = e.clientX - lensPos.x;
              const oy = e.clientY - lensPos.y;
              const mv = (ev: PointerEvent) => setLensPos({ x: ev.clientX - ox, y: ev.clientY - oy });
              const up = () => {
                window.removeEventListener('pointermove', mv);
                window.removeEventListener('pointerup', up);
              };
              window.addEventListener('pointermove', mv);
              window.addEventListener('pointerup', up);
            }}
            style={{ left: lensPos.x - 72, top: lensPos.y - 72 }}
            className="absolute w-[144px] h-[144px] rounded-full border-4 border-[#2DD4BF] shadow-[0_0_24px_rgba(45,212,191,0.55)] overflow-hidden z-25 cursor-move touch-none bg-white"
          >
            <canvas ref={lensCanvasRef} width={288} height={288} className="w-full h-full block pointer-events-none" />
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setLensOn(false)}
              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[#08111F]/90 text-[#FB7185] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Top-Left Status Pill */}
        <div
          className="fixed left-3 top-[60px] z-30 pointer-events-none"
          style={{ marginTop: 'env(safe-area-inset-top)' }}
        >
          {!showPollDock ? (
            <div className="px-2.5 py-1 rounded-full bg-[#0B1526] border border-[#38BDF8]/50 text-[10px] font-extrabold text-[#CBD5E1] inline-flex items-center gap-1.5 shadow-lg">
              <span className="w-1.5 h-1.5 rounded-full bg-[#64748B]" />
              Poll: OFF
            </div>
          ) : (
            <div
              className="px-2 py-0.5 rounded-full border border-[#F472B6] text-white text-[10px] font-black tabular-nums inline-flex items-center gap-1 shadow-lg leading-tight"
              style={{ background: 'linear-gradient(135deg, #EC4899 0%, #E11D48 100%)' }}
            >
              {isPollActive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
              Q.{qNo}
              {isPollActive ? `·${formatTimerMmSs(timerSecLeft)}` : ''}
            </div>
          )}
        </div>

        {/* Status & 4-Second Undo Clear Toasts */}
        {statusToast && (
          <div className="fixed left-1/2 -translate-x-1/2 top-[68px] z-[940] px-4 py-1.5 rounded-full bg-[#0B1526] border border-[#22D3EE] text-[#67E8F9] text-xs font-extrabold shadow-xl cyber-cyan-glow">
            {statusToast}
          </div>
        )}
        {undoClearToast && (
          <div className="fixed left-1/2 -translate-x-1/2 top-[104px] z-[945] px-4 py-2 rounded-2xl bg-[#132238] border border-[#F59E0B] text-white text-xs font-extrabold inline-flex items-center gap-3 shadow-2xl">
            <span>Ink cleared on Page {undoClearToast.pageNumber}</span>
            <button
              type="button"
              onClick={() => {
                onUpdateSlides(
                  slides.map((s) =>
                    s.pageNumber === undoClearToast.pageNumber
                      ? { ...s, strokes: undoClearToast.snapshot.strokes, items: undoClearToast.snapshot.items }
                      : s
                  )
                );
                setUndoClearToast(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F59E0B] text-[#08111F] font-extrabold cursor-pointer"
            >
              Undo Clear
            </button>
          </div>
        )}

        {/* Inline Text / Sticky Note Input Modal */}
        {pendingBox && (
          <div
            className="fixed inset-0 z-[955] bg-[#08111F]/70 flex items-center justify-center p-4"
            onClick={() => setPendingBox(null)}
          >
            <div
              className="w-full max-w-sm bg-[#0D192B] border border-[#22D3EE] rounded-2xl p-4 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-xs font-extrabold text-[#22D3EE]">
                {pendingBox.kind === 'sticky' ? 'Add Sticky Grammar Rule Note' : 'Add Text Box'}
              </p>
              <input
                type="text"
                autoFocus
                value={pendingBoxText}
                onChange={(e) => setPendingBoxText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && pendingBoxText.trim() && activeSlide) {
                    pushUndo(activeSlide.pageNumber, activeSlide);
                    updateActiveSlide((s) => ({
                      ...s,
                      items: [
                        ...(s.items || []),
                        {
                          id: `it_${Date.now()}`,
                          kind: pendingBox.kind,
                          x: pendingBox.nx,
                          y: pendingBox.ny,
                          width: pendingBox.kind === 'sticky' ? 230 : 260,
                          height: pendingBox.kind === 'sticky' ? 96 : 48,
                          text: pendingBoxText.trim(),
                          color: penColor,
                          bgColor: '#FEF08A',
                          fontSize: pendingBox.kind === 'sticky' ? 15 : 22,
                        },
                      ],
                    }));
                    setPendingBox(null);
                  }
                }}
                placeholder={pendingBox.kind === 'sticky' ? 'VVI Rule / Formula...' : 'Type English/Hindi text...'}
                className="w-full px-3 py-2 rounded-xl bg-[#08111F] border border-[#1E3350] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingBox(null)}
                  className="px-3 py-1.5 rounded-xl bg-[#132238] border border-[#1E3350] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingBoxText.trim() && activeSlide) {
                      pushUndo(activeSlide.pageNumber, activeSlide);
                      updateActiveSlide((s) => ({
                        ...s,
                        items: [
                          ...(s.items || []),
                          {
                            id: `it_${Date.now()}`,
                            kind: pendingBox.kind,
                            x: pendingBox.nx,
                            y: pendingBox.ny,
                            width: pendingBox.kind === 'sticky' ? 230 : 260,
                            height: pendingBox.kind === 'sticky' ? 96 : 48,
                            text: pendingBoxText.trim(),
                            color: penColor,
                            bgColor: '#FEF08A',
                            fontSize: pendingBox.kind === 'sticky' ? 15 : 22,
                          },
                        ],
                      }));
                    }
                    setPendingBox(null);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#06B6D4] text-[#08111F] text-xs font-extrabold cursor-pointer"
                >
                  Place
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =================================================================
          ZONE 2B: COLORFUL DRAGGABLE PAGE NAV PILL + INLINE KEY BAR
         ================================================================= */}
      <div className="fixed z-30 flex flex-col items-end gap-1.5" style={{ left: pageNavPos.x, top: pageNavPos.y }}>
        <div className="bg-[#0B1526] border border-[#22D3EE] rounded-2xl px-1.5 py-1 flex items-center gap-1 shadow-xl cyber-cyan-glow">
          <div
            onPointerDown={startNavDrag}
            onPointerMove={moveNavDrag}
            onPointerUp={endNavDrag}
            onPointerCancel={endNavDrag}
            className="p-1 text-[#A78BFA] cursor-grab active:cursor-grabbing touch-none"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </div>
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onChangePage(Math.max(1, currentPage - 1))}
            className="w-7 h-7 rounded-lg bg-[#0C2D48] border border-[#38BDF8] text-[#38BDF8] flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1 px-1 text-xs font-extrabold tabular-nums">
            <span className="text-[#94A3B8]">Page</span>
            <input
              type="text"
              inputMode="numeric"
              value={pageJumpVal}
              onChange={(e) => setPageJumpVal(e.target.value.replace(/\D/g, ''))}
              onBlur={() => {
                const n = Number(pageJumpVal);
                if (n >= 1 && n <= totalPages) onChangePage(n);
                else setPageJumpVal(String(currentPage));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = Number(pageJumpVal);
                  if (n >= 1 && n <= totalPages) onChangePage(n);
                  else setPageJumpVal(String(currentPage));
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              className="w-8 h-6 rounded-md bg-[#08111F] border border-[#22D3EE]/70 text-center text-[#22D3EE] text-xs font-black focus:outline-none"
            />
            <span className="text-[#94A3B8]">/ {totalPages}</span>
          </div>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onChangePage(Math.min(totalPages, currentPage + 1))}
            className="w-7 h-7 rounded-lg bg-[#0C2D48] border border-[#38BDF8] text-[#38BDF8] flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* =================================================================
          ZONE 4: 32-TOOL HORIZONTAL SLIDING PILL TOOLBAR (~58px, neon icons + 1-word micro-label!)
         ================================================================= */}
      <div className="fixed z-40 max-w-[94vw]" style={{ left: toolbarPos.x, top: toolbarPos.y }}>
        <div className="relative flex items-center bg-[#0A1426] border-[1.5px] border-[#22D3EE] rounded-2xl h-[60px] px-1.5 cyber-toolbar-glow">
          <button
            type="button"
            onClick={() => toolbarScrollRef.current?.scrollBy({ left: -200, behavior: 'smooth' })}
            className="hidden md:flex w-6 h-9 items-center justify-center text-[#22D3EE] hover:text-white shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* 1. Drag Handle */}
          <div
            onPointerDown={startTbDrag}
            onPointerMove={moveTbDrag}
            onPointerUp={endTbDrag}
            onPointerCancel={endTbDrag}
            className={`px-1 h-11 flex items-center justify-center text-[#22D3EE] shrink-0 ${
              toolbarLocked ? 'opacity-40 cursor-default' : 'cursor-grab active:cursor-grabbing touch-none'
            }`}
          >
            <GripVertical className="w-4 h-4" />
          </div>

          {/* Horizontal Sliding Strip */}
          <div
            ref={toolbarScrollRef}
            className="flex flex-row flex-nowrap items-center gap-1.5 overflow-x-auto scroll-smooth no-scrollbar px-1"
          >
            <ToolPill active={tool === 'hand'} label="Hand" color="#38BDF8" onClick={() => setTool('hand')}>
              <Hand className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={zoom < 1} label="Zoom-" color="#0EA5E9" disabled={zoom <= 0.5} onClick={handleZoomOut}>
              <ZoomOut className="w-4 h-4" />
            </ToolPill>
            <button
              type="button"
              onClick={handleZoomReset}
              title="Tap to Reset Zoom (100%)"
              className="flex flex-col items-center justify-center min-w-[40px] h-[46px] rounded-xl bg-[#132238] border border-[#1E3350] hover:border-[#FBBF24] shrink-0 cursor-pointer px-1"
            >
              <span className="text-[11px] font-black text-[#FBBF24] leading-none tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <span className="text-[8px] font-bold text-[#94A3B8] leading-none mt-1">Reset</span>
            </button>
            <ToolPill active={zoom > 1} label="Zoom+" color="#06B6D4" disabled={zoom >= 3} onClick={handleZoomIn}>
              <ZoomIn className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'pen'} label="Pen" color="#2563EB" onClick={() => setTool('pen')}>
              <Pen className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'calligraphy'} label="Brush" color="#6366F1" onClick={() => setTool('calligraphy')}>
              <Brush className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'glow'} label="Glow" color="#EC4899" onClick={() => setTool('glow')}>
              <Sparkles className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'marker'} label="Marker" color="#F97316" onClick={() => setTool('marker')}>
              <Pen className="w-4 h-4 stroke-[2.6]" />
            </ToolPill>
            <ToolPill active={tool === 'highlighter'} label="Highlight" color="#FACC15" onClick={() => setTool('highlighter')}>
              <Highlighter className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'magic'} label="Magic" color="#A855F7" onClick={() => setTool('magic')}>
              <Wand2 className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'laser'} label="Laser" color="#EF4444" onClick={() => setTool('laser')}>
              <Crosshair className="w-4 h-4" />
            </ToolPill>

            {/* 10. Colors Rainbow Swatch Button */}
            <button
              type="button"
              onClick={() => {
                setColorPopOpen((v) => !v);
                setShapesPopOpen(false);
                setBgPopOpen(false);
                setClearMenuOpen(false);
                setAnsPopOpen(false);
              }}
              className="flex flex-col items-center justify-center min-w-[44px] h-[46px] rounded-xl bg-[#132238] border border-[#1E3350] hover:border-[#22D3EE] shrink-0 cursor-pointer px-1"
            >
              <span
                className="w-4 h-4 rounded-full border-2 border-white/80"
                style={{
                  background: `conic-gradient(#EF4444, #F59E0B, #FACC15, #22C55E, #06B6D4, #3B82F6, #A855F7, #EC4899, #EF4444)`,
                }}
              />
              <span className="text-[9px] font-bold text-[#CBD5E1] leading-none mt-1">Colors</span>
            </button>

            <ToolPill active={tool === 'pixel_eraser'} label="Eraser" color="#FB7185" onClick={() => setTool('pixel_eraser')}>
              <Eraser className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'stroke_eraser'} label="Cut" color="#E11D48" onClick={() => setTool('stroke_eraser')}>
              <Scissors className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'select'} label="Lasso" color="#10B981" onClick={() => setTool('select')}>
              <Lasso className="w-4 h-4" />
            </ToolPill>
            <ToolPill
              active={false}
              label="Undo"
              color="#F59E0B"
              disabled={!activeSlide || (undoStacks[activeSlide.pageNumber] || []).length === 0}
              onClick={handleUndo}
            >
              <Undo2 className="w-4 h-4" />
            </ToolPill>
            <ToolPill
              active={false}
              label="Redo"
              color="#14B8A6"
              disabled={!activeSlide || (redoStacks[activeSlide.pageNumber] || []).length === 0}
              onClick={handleRedo}
            >
              <Redo2 className="w-4 h-4" />
            </ToolPill>

            <div className="h-8 w-px bg-[#1E3350] mx-0.5 shrink-0" />

            {/* 17. PDF Upload */}
            <label
              className="flex flex-col items-center justify-center min-w-[46px] h-[46px] rounded-xl text-white shrink-0 cursor-pointer px-1.5 border border-[#67E8F9]"
              style={{ background: 'linear-gradient(135deg, #2563EB 0%, #06B6D4 100%)' }}
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
              <span className="text-[9px] font-black leading-none mt-1">PDF</span>
              <input type="file" accept="application/pdf" className="hidden" onChange={handlePdfUpload} />
            </label>

            {/* 18. Quick Poll Toggle */}
            <button
              type="button"
              onClick={() => setPollDockEnabled((v) => !v)}
              className="flex flex-col items-center justify-center min-w-[46px] h-[46px] rounded-xl text-[#08111F] shrink-0 cursor-pointer px-1.5 border border-[#4ADE80]"
              style={{ background: 'linear-gradient(135deg, #10B981 0%, #22C55E 100%)' }}
            >
              <BarChart3 className="w-4 h-4" />
              <span className="text-[9px] font-black leading-none mt-1">Poll</span>
            </button>

            {/* 19. Answer Key & Quick A/B/C/D Button (Moved to Toolbar) */}
            {quickPoll && (
              <button
                type="button"
                onClick={() => {
                  setAnsPopOpen((v) => !v);
                  setColorPopOpen(false);
                  setShapesPopOpen(false);
                  setBgPopOpen(false);
                  setClearMenuOpen(false);
                }}
                title="Answer Key & Quick A/B/C/D Picker"
                className={`flex flex-col items-center justify-center min-w-[48px] h-[46px] rounded-xl shrink-0 cursor-pointer px-1.5 border ${
                  ansPopOpen
                    ? 'border-[#FFFFFF] text-[#052E16] shadow-[0_0_14px_rgba(74,222,128,0.65)]'
                    : 'border-[#4ADE80] text-[#4ADE80] bg-[#064E3B]'
                }`}
                style={
                  ansPopOpen
                    ? { background: 'linear-gradient(135deg, #22C55E 0%, #84CC16 100%)' }
                    : undefined
                }
              >
                <KeyRound className="w-4 h-4" />
                <span className="text-[9px] font-black leading-none mt-1 whitespace-nowrap">
                  Ans:{activeKey}
                </span>
              </button>
            )}

            <div className="h-8 w-px bg-[#1E3350] mx-0.5 shrink-0" />

            <ToolPill
              active={shapesPopOpen}
              label="Shapes"
              color="#8B5CF6"
              onClick={() => {
                setShapesPopOpen((v) => !v);
                setColorPopOpen(false);
                setBgPopOpen(false);
                setClearMenuOpen(false);
                setAnsPopOpen(false);
              }}
            >
              <Shapes className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'text'} label="Text" color="#06B6D4" onClick={() => setTool('text')}>
              <Type className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={tool === 'sticky'} label="Note" color="#EAB308" onClick={() => setTool('sticky')}>
              <StickyNote className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={rulerOn} label="Ruler" color="#0EA5E9" onClick={() => setRulerOn((v) => !v)}>
              <Ruler className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={spotlightOn} label="Focus" color="#F59E0B" onClick={() => setSpotlightOn((v) => !v)}>
              <Sparkles className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={curtainOn} label="Curtain" color="#8B5CF6" onClick={() => setCurtainOn((v) => !v)}>
              <EyeOff className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={lensOn} label="Lens" color="#2DD4BF" onClick={() => setLensOn((v) => !v)}>
              <Search className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={miniTimerOpen} label="Timer" color="#FB923C" onClick={() => setMiniTimerOpen((v) => !v)}>
              <Timer className="w-4 h-4" />
            </ToolPill>

            {/* 28. BG Swatches */}
            <button
              type="button"
              onClick={() => {
                setBgPopOpen((v) => !v);
                setColorPopOpen(false);
                setShapesPopOpen(false);
                setClearMenuOpen(false);
                setAnsPopOpen(false);
              }}
              className="flex flex-col items-center justify-center min-w-[44px] h-[46px] rounded-xl text-white shrink-0 cursor-pointer px-1 border border-[#F472B6]"
              style={{ background: 'linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)' }}
            >
              <Palette className="w-4 h-4" />
              <span className="text-[9px] font-black leading-none mt-1">BG</span>
            </button>

            {/* 29. Clear Ink (+ tiny caret for Clear All Pages) */}
            <div className="flex items-center shrink-0">
              <ToolPill active={false} label="Clear" color="#EF4444" onClick={handleClearInk}>
                <Trash2 className="w-4 h-4" />
              </ToolPill>
              <button
                type="button"
                onClick={() => setClearMenuOpen((v) => !v)}
                className="w-4 h-[46px] rounded-r-lg text-[#FB7185] flex items-center justify-center cursor-pointer"
                title="More clear options"
              >
                <MoreHorizontal className="w-3 h-3" />
              </button>
            </div>

            <ToolPill active={false} label="Snap" color="#22C55E" onClick={handleSnapPng}>
              <Camera className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={false} label="Export" color="#3B82F6" onClick={handleExportPdf}>
              <Download className="w-4 h-4" />
            </ToolPill>
            <ToolPill active={toolbarLocked} label="Lock" color="#FBBF24" onClick={() => setToolbarLocked((v) => !v)}>
              {toolbarLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </ToolPill>
            <ToolPill active={fullscreen} label="Full" color="#22D3EE" onClick={handleToggleFullscreen}>
              {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </ToolPill>
          </div>

          <div className="pointer-events-none hidden sm:block absolute right-7 top-1 bottom-1 w-6 bg-gradient-to-l from-[#0A1426] to-transparent" />
          <button
            type="button"
            onClick={() => toolbarScrollRef.current?.scrollBy({ left: 200, behavior: 'smooth' })}
            className="hidden md:flex w-6 h-9 items-center justify-center text-[#22D3EE] hover:text-white shrink-0 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Popover: 14 Vivid Colors + Custom + Opacity + Size + 3 Favorites */}
        {colorPopOpen && (
          <div className="mt-2 bg-[#0D192B] border border-[#22D3EE] rounded-2xl p-3 space-y-2.5 shadow-2xl w-[280px] max-w-[92vw]">
            <div className="grid grid-cols-7 gap-1.5">
              {VIVID_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setPenColor(hex)}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                    penColor === hex ? 'border-[#22D3EE] scale-110' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold">
              <span className="text-[#94A3B8]">Custom</span>
              <input
                type="color"
                value={penColor}
                onChange={(e) => setPenColor(e.target.value)}
                className="w-8 h-6 rounded bg-transparent cursor-pointer"
              />
              <span className="text-[#94A3B8] ml-auto">Opacity {Math.round(penOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={penOpacity}
              onChange={(e) => setPenOpacity(Number(e.target.value))}
              className="w-full accent-[#22D3EE]"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {PEN_SIZE_PRESETS.map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => setPenSize(sz.value)}
                  className={`py-1 rounded-lg text-xs font-extrabold border cursor-pointer ${
                    penSize === sz.value
                      ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                      : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
                  }`}
                >
                  {sz.id}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 pt-1 border-t border-[#1E3350]">
              {favorites.map((fav, idx) => (
                <button
                  key={fav.id}
                  type="button"
                  onClick={() => {
                    setTool(fav.tool);
                    setPenColor(fav.color);
                    setPenSize(fav.size);
                    setColorPopOpen(false);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const next = favorites.map((f, i) =>
                      i === idx ? { ...f, color: penColor, size: penSize } : f
                    );
                    setFavorites(next);
                    saveFavoritePens(next);
                  }}
                  className="flex-1 py-1 px-1.5 rounded-lg bg-[#132238] border border-[#1E3350] text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: fav.color }} />
                  {fav.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Popover: 12 Smart Shapes */}
        {shapesPopOpen && (
          <div className="mt-2 bg-[#0D192B] border border-[#A855F7] rounded-2xl p-2 grid grid-cols-4 gap-1.5 shadow-2xl w-[280px] max-w-[92vw]">
            {(
              [
                { id: 'line', label: 'Line', icon: Minus },
                { id: 'dotted_line', label: 'Dotted', icon: MoreHorizontal },
                { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
                { id: 'double_arrow', label: '2-Way', icon: ArrowLeftRight },
                { id: 'rect', label: 'Box', icon: Square },
                { id: 'rounded_card', label: 'Card', icon: Square },
                { id: 'circle', label: 'Circle', icon: Circle },
                { id: 'triangle', label: 'Tri', icon: Triangle },
                { id: 'checkmark', label: 'Check', icon: Check },
                { id: 'cross', label: 'Cross', icon: X },
                { id: 'star', label: 'Star', icon: Star },
                { id: 'curly_brace', label: 'Brace', icon: Shapes },
              ] as const
            ).map((it) => {
              const Icon = it.icon;
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setTool(it.id);
                    setShapesPopOpen(false);
                  }}
                  className={`py-2 px-1.5 rounded-xl border text-[10px] font-extrabold flex flex-col items-center gap-1 cursor-pointer ${
                    tool === it.id
                      ? 'bg-[#7C3AED] border-[#C084FC] text-white'
                      : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-[#C084FC]" />
                  {it.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Popover: Surrounding Board Backgrounds (NEVER modifies PDF!) */}
        {bgPopOpen && (
          <div className="mt-2 bg-[#0D192B] border border-[#EC4899] rounded-2xl p-2.5 grid grid-cols-4 sm:grid-cols-6 gap-2 shadow-2xl w-fit max-w-[92vw]">
            {BG_PRESETS.map((bg) => (
              <button
                key={bg.id}
                type="button"
                onClick={() => {
                  setBgPreset(bg.id);
                  setBgPopOpen(false);
                }}
                className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border cursor-pointer ${
                  bgPreset === bg.id ? 'border-[#22D3EE] bg-[#132238]' : 'border-[#1E3350] bg-[#08111F]'
                }`}
              >
                <span
                  className="w-7 h-7 rounded-lg border border-white/25 block"
                  style={{ background: bg.css, backgroundSize: bg.size }}
                />
                <span className="text-[9px] font-bold text-[#CBD5E1] whitespace-nowrap">{bg.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Popover: Clear All Pages Option */}
        {clearMenuOpen && (
          <div className="mt-2 bg-[#0D192B] border border-[#F43F5E] rounded-xl p-2 shadow-2xl flex gap-2 w-fit">
            <button
              type="button"
              onClick={handleClearInk}
              className="px-3 py-1.5 rounded-lg bg-[#3B1020] border border-[#F43F5E] text-[#FB7185] text-xs font-extrabold cursor-pointer"
            >
              Clear This Page Ink
            </button>
            <button
              type="button"
              onClick={handleClearAllPagesInk}
              className="px-3 py-1.5 rounded-lg bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
            >
              Clear All Pages Ink
            </button>
          </div>
        )}

        {/* Popover: Toolbar Quick Answer (A/B/C/D) + Full Answer Key Modal */}
        {ansPopOpen && quickPoll && (
          <div className="mt-2 bg-[#0D192B] border border-[#4ADE80] rounded-2xl p-2.5 shadow-2xl space-y-2 w-[240px] max-w-[92vw]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-[#4ADE80]">
                Q.{qNo} Answer Key
              </span>
              <button
                type="button"
                onClick={() => setAnsPopOpen(false)}
                className="w-5 h-5 rounded bg-[#132238] text-[#94A3B8] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['A', 'B', 'C', 'D'] as PollOption[]).map((opt) => {
                const matched = activeKey === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      quickPoll.onChangeAnswerKey(opt);
                      setAnsPopOpen(false);
                    }}
                    className={`h-9 rounded-xl text-xs font-black border inline-flex items-center justify-center gap-0.5 cursor-pointer ${
                      matched
                        ? 'bg-[#22C55E] border-[#A3E635] text-[#052E16] cyber-correct-glow'
                        : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1] hover:border-[#22D3EE]'
                    }`}
                  >
                    {matched ? <Check className="w-3 h-3 stroke-[3]" /> : null}
                    {opt}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setAnsPopOpen(false);
                setAnswerKeyModalOpen(true);
              }}
              className="w-full py-2 rounded-xl text-[#052E16] text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ background: 'linear-gradient(90deg, #10B981 0%, #4ADE80 55%, #84CC16 100%)' }}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Full Answer Key ({activeKeyCount})
            </button>
          </div>
        )}
      </div>

      {/* =================================================================
          ZONE 5: ULTRA-COLORFUL BOTTOM POLL BAR & 2×2 VIBRANT RESULTS GRID
         ================================================================= */}
      {quickPoll && (
        <div className="w-full bg-[#091122] shrink-0 z-30">
          {showPollDock && <div className="h-[2px] w-full cyber-rainbow-strip" />}
          <div
            className="px-3 pt-2 space-y-2 border-t border-[#1E3350]"
            style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}
          >
            {/* Expandable Ultra-Colorful 2×2 Live Results Grid */}
            {showPollDock && resultsDrawerOpen && (
              <div className="space-y-2">
                {/* Header Pills Strip */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold tabular-nums">
                  <span className="px-2.5 py-1 rounded-full bg-[#0C2D3D] border border-[#22D3EE] text-[#67E8F9]">
                    🔒 {totalVotes} locked
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#064E3B] border border-[#22C55E] text-[#4ADE80]">
                    ✓ Key: Option {activeKey} (+{ptsVal} PTS)
                  </span>
                  <button
                    type="button"
                    onClick={() => setResultOverlayOpen(true)}
                    className="px-2.5 py-1 rounded-full bg-[#2E1049] border border-[#C084FC] text-[#E9D5FF] cursor-pointer"
                  >
                    📊 Results
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeOpen(true)}
                    className="px-2.5 py-1 rounded-full bg-[#3A280A] border border-[#F59E0B] text-[#FBBF24] cursor-pointer"
                  >
                    ⚡ Fastest
                  </button>
                </div>

                {/* Ultra-Colorful Animated Bar & Donut Poll Results Graph */}
                <PollResultsGraph counts={counts} correctOption={activeKey} compact />

                {/* Shimmering Gold-to-Cyan Fastest Finger Ticker */}
                <div
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#F59E0B]/70 px-3 py-1.5 text-[11px]"
                  style={{ background: 'linear-gradient(90deg, #1E1938 0%, #0E2936 100%)' }}
                >
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    <Zap className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                    <span className="font-black text-[#FBBF24] shrink-0">Fastest Finger:</span>
                    {fastestList.length > 0 ? (
                      <span className="font-bold text-white truncate tabular-nums">
                        {fastestList[0].name} ({formatSeconds(fastestList[0].responseMs)} ·{' '}
                        {fastestList[0].source === 'yt_chat' ? 'YT' : 'Web'})
                      </span>
                    ) : (
                      <span className="text-[#94A3B8] font-semibold">Waiting for votes...</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setResultOverlayOpen(true)}
                    className="px-2.5 py-0.5 rounded-lg bg-[#06B6D4] text-[#08111F] font-black whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              </div>
            )}

            {/* Quick Edit Timer/Points Popover */}
            {showPollDock && pollEditOpen && (
              <div className="flex flex-wrap items-center gap-2 bg-[#132238] border border-[#A855F7] rounded-xl px-3 py-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#C084FC]" />
                  <span className="text-[#CBD5E1] font-bold">Timer:</span>
                  <select
                    value={quickPoll.session?.timerSeconds || 30}
                    onChange={(e) => quickPoll.onChangeTimer(Number(e.target.value))}
                    className="bg-[#08111F] border border-[#1E3350] rounded-lg px-2 py-1 text-xs font-extrabold text-white"
                  >
                    {[10, 15, 20, 30, 45, 60, 90].map((s) => (
                      <option key={s} value={s}>
                        {s}s
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#CBD5E1] font-bold">PTS:</span>
                  <select
                    value={ptsVal}
                    onChange={(e) => quickPoll.onChangePoints(Number(e.target.value))}
                    className="bg-[#08111F] border border-[#1E3350] rounded-lg px-2 py-1 text-xs font-extrabold text-white"
                  >
                    {[10, 20, 25, 50, 100].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {!showPollDock ? (
              /* Poll OFF: Slim 1-Row Colorful Dock */
              <div className="flex items-center justify-between gap-2">
                <div
                  className="px-3 py-1.5 rounded-full border border-[#38BDF8]/50 text-xs font-extrabold text-[#CBD5E1] inline-flex items-center gap-2"
                  style={{ background: 'linear-gradient(90deg, #0D192B 0%, #1E1B4B 100%)' }}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8]" />
                  Poll: OFF (Teaching Mode)
                </div>
                <button
                  type="button"
                  onClick={() => setPollDockEnabled(true)}
                  className="px-4 py-2 rounded-xl text-[#08111F] text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer cyber-emerald-cta-glow"
                  style={{ background: 'linear-gradient(90deg, #10B981 0%, #22C55E 55%, #06B6D4 100%)' }}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Turn Poll ON
                </button>
              </div>
            ) : (
              /* Poll ON: Ultra-Colorful 2-Row Live Poll Dock */
              <div className="space-y-2">
                {/* Row 1 */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (isPollActive) quickPoll.onStopPoll();
                      setPollDockEnabled(false);
                      setResultsDrawerOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-xl text-[#08111F] text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer cyber-emerald-cta-glow"
                    style={{ background: 'linear-gradient(90deg, #059669 0%, #10B981 50%, #34D399 100%)' }}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#08111F]" />
                    Poll ON
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={qNo <= 1}
                      onClick={quickPoll.onPrevQuestion}
                      className="w-6 h-5 rounded-md bg-[#0C2D48] border border-[#38BDF8] text-[#38BDF8] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <span
                      className="px-2 h-5 rounded-md text-white text-[10px] font-black tabular-nums inline-flex items-center whitespace-nowrap leading-none"
                      style={{ background: 'linear-gradient(135deg, #EC4899 0%, #E11D48 100%)' }}
                    >
                      Q.{qNo}
                    </span>
                    <button
                      type="button"
                      onClick={quickPoll.onNextQuestion}
                      className="px-2 h-5 rounded-md text-white text-[10px] font-black inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer leading-none"
                      style={{ background: 'linear-gradient(90deg, #06B6D4 0%, #2563EB 100%)' }}
                    >
                      Next
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Row 2: Wide Gradient CTA + 5 Glowing Tinted Icon Action Squares */}
                <div className="flex items-center gap-1.5">
                  {!isPollActive ? (
                    <button
                      type="button"
                      onClick={quickPoll.onStartPoll}
                      className="flex-1 min-w-0 py-2.5 px-3 rounded-xl text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 cursor-pointer cyber-poll-cta-glow"
                      style={{ background: 'linear-gradient(90deg, #2563EB 0%, #8B5CF6 48%, #EC4899 100%)' }}
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" />
                      <span className="truncate">Start Poll Q.{qNo}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={quickPoll.onStopPoll}
                      className="flex-1 min-w-0 py-2.5 px-3 rounded-xl text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 cursor-pointer animate-pulse tabular-nums"
                      style={{ background: 'linear-gradient(90deg, #EF4444 0%, #F97316 52%, #EC4899 100%)' }}
                    >
                      <Square className="w-4 h-4 fill-current shrink-0" />
                      <span className="truncate">Stop Poll ({formatTimerMmSs(timerSecLeft)})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={quickPoll.onResetPoll}
                    title="Reset/Clear Votes"
                    className="w-10 h-10 rounded-xl bg-[#3B1020] border border-[#F43F5E] text-[#F43F5E] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPollEditOpen((v) => !v)}
                    title="Quick Edit Poll"
                    className="w-10 h-10 rounded-xl bg-[#2A1542] border border-[#C084FC] text-[#C084FC] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLbModalOpen(true)}
                    title="Leaderboard & History"
                    className="w-10 h-10 rounded-xl bg-[#3A280A] border border-[#FBBF24] text-[#FBBF24] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trophy className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatOpen((v) => !v)}
                    title="Floating Chat"
                    className="w-10 h-10 rounded-xl bg-[#0C2D3D] border border-[#22D3EE] text-[#22D3EE] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <MessageSquareText className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultsDrawerOpen((v) => !v)}
                    title="Expand Live Results"
                    className="w-10 h-10 rounded-xl bg-[#0E2C2D] border border-[#2DD4BF] text-[#2DD4BF] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {resultsDrawerOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Overlays */}
      {chatOpen && quickPoll && (
        <FloatingChatOverlay
          rect={overlays.chat}
          onChangeRect={(r) => updateOverlay('chat', r)}
          onClose={() => setChatOpen(false)}
          session={quickPoll.session}
          ytChatMessages={quickPoll.ytChatMessages}
          portalMessages={quickPoll.portalMessages}
          isAdmin
          onSendPortalMessage={quickPoll.onSendPortalMessage}
          onDeletePortalMessage={quickPoll.onDeletePortalMessage}
          onDeleteYtMessage={quickPoll.onDeleteYtMessage}
          onMuteUser={quickPoll.onMuteUser}
          onBlockUser={quickPoll.onBlockUser}
          onTogglePortalChatVotePickup={quickPoll.onTogglePortalChatVotePickup}
        />
      )}

      {resultOverlayOpen && quickPoll && (
        <FloatingPollResultOverlay
          rect={overlays.result}
          onChangeRect={(r) => updateOverlay('result', r)}
          onClose={() => setResultOverlayOpen(false)}
          questionNo={qNo}
          revealedCorrect={quickPoll.session?.revealedCorrectOption || activeKey}
          counts={counts}
          fastestResponders={fastestList}
        />
      )}

      {miniTimerOpen && (
        <FloatingMiniTimer
          rect={overlays.miniTimer}
          onChangeRect={(r) => updateOverlay('miniTimer', r)}
          onClose={() => setMiniTimerOpen(false)}
        />
      )}

      {challengeOpen && quickPoll && (
        <div
          className="fixed inset-0 z-[955] bg-[#08111F]/75 flex items-center justify-center p-4"
          onClick={() => setChallengeOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#0D192B] border border-[#F97316] rounded-2xl p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#3A1D0A] border border-[#F97316] text-[#FB923C] flex items-center justify-center">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">Fastest Finger Challenge</h3>
                  <p className="text-[11px] text-[#94A3B8]">Top speedy responders on Q.{qNo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChallengeOpen(false)}
                className="w-7 h-7 rounded-lg bg-[#132238] border border-[#1E3350] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {fastestList.length === 0 ? (
              <p className="text-xs font-bold text-[#94A3B8] py-8 text-center rounded-xl bg-[#08111F] border border-[#1E3350]">
                No responses recorded for Q.{qNo} yet.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {fastestList.slice(0, 10).map((f, i) => (
                  <div
                    key={`${f.name}_${i}`}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#132238] border border-[#1E3350] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-[#F59E0B] text-[#08111F] font-black text-[11px] flex items-center justify-center shrink-0">
                        {i === 0 ? '👑' : i + 1}
                      </span>
                      <span className="font-bold truncate text-white">{f.name}</span>
                    </div>
                    <span className="font-black text-[#4ADE80] tabular-nums shrink-0">
                      {formatSeconds(f.responseMs)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                quickPoll.onTriggerCelebration();
                setChallengeOpen(false);
              }}
              className="w-full py-2.5 rounded-xl text-[#08111F] text-xs font-black cursor-pointer"
              style={{ background: 'linear-gradient(90deg, #F59E0B 0%, #FBBF24 50%, #F97316 100%)' }}
            >
              🎉 Celebrate Top Performers
            </button>
          </div>
        </div>
      )}

      {quickPoll && (
        <AnswerKeyModal
          open={answerKeyModalOpen}
          onClose={() => setAnswerKeyModalOpen(false)}
          slides={slides}
          answerKeyEntries={quickPoll.answerKeyEntries}
          onSaveAnswerKey={quickPoll.onSaveAnswerKeyEntries}
        />
      )}

      {quickPoll && (
        <LeaderboardHistoryModal
          open={lbModalOpen}
          onClose={() => setLbModalOpen(false)}
          session={quickPoll.session}
          currentQuestionNo={qNo}
          leaderboard={quickPoll.leaderboard}
          classHistory={quickPoll.classHistory}
          isAdmin
          onSyncNow={quickPoll.onSyncNow}
          onResetLiveSession={quickPoll.onResetLiveSession}
          onStartFreshNewClass={quickPoll.onStartFreshNewClass}
          onClearAllTimeHistory={quickPoll.onClearAllTimeHistory}
          onResumeHistory={quickPoll.onResumeHistory}
          onDeleteHistory={quickPoll.onDeleteHistory}
        />
      )}
    </div>
  );
}

function ToolPill({
  active,
  label,
  color,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  color: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex flex-col items-center justify-center min-w-[44px] h-[46px] rounded-xl border shrink-0 px-1 transition-all cursor-pointer disabled:opacity-35 ${
        active ? 'text-white shadow-lg scale-[1.03]' : 'bg-[#132238] border-[#1E3350] hover:border-[#22D3EE]'
      }`}
      style={
        active
          ? { backgroundColor: color, borderColor: '#FFFFFF' }
          : { color }
      }
    >
      {children}
      <span
        className={`text-[9px] font-bold leading-none mt-1 whitespace-nowrap ${
          active ? 'text-white' : 'text-[#CBD5E1]'
        }`}
      >
        {label}
      </span>
    </button>
  );
}
