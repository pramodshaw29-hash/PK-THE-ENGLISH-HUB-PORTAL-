import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Copy,
  Download,
  Eraser,
  EyeOff,
  FileDown,
  FileUp,
  Hand,
  Highlighter,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer,
  Pen,
  PenTool,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { jsPDF } from 'jspdf';
import { launchConfetti, playCorrectSound } from '../lib/soundAndConfetti';
import type {
  BoardBackground,
  BoardTextItem,
  DrawStroke,
  QuizSession,
  SmartboardSlide,
  SmartboardTool,
} from '../types';

// Reliable CDN worker matched to installed pdfjs-dist version
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

interface QuickPollProps {
  session: QuizSession | null;
  currentQuestionNo: number;
  remainingSecCeil: number;
  onStartPoll: () => void;
  onStopPoll: () => void;
  onNextQuestion: () => void;
  onResetPoll: () => void;
  onChangeTimer: (sec: number) => void;
  onChangePoints: (pts: number) => void;
  onTriggerCelebration: () => void;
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

const QUICK_COLORS = ['#000000', '#EF4444', '#2563EB', '#10B981', '#F5B942', '#FFFFFF'];

const BG_OPTIONS: Array<{ id: BoardBackground; label: string }> = [
  { id: 'dark_navy', label: 'Dark Blue Neon' },
  { id: 'blackboard', label: 'Blackboard Green' },
  { id: 'white', label: 'Pure White' },
  { id: 'paper', label: 'Soft Paper' },
  { id: 'ruled', label: 'Lined / Ruled' },
  { id: 'grid', label: 'Math Grid' },
  { id: 'dots', label: 'Dotted Grid' },
];

export function SmartboardCanvas({
  slides,
  currentPage,
  onChangePage,
  onUpdateSlides,
  onPushExplanation,
  quickPoll,
  onExitFullscreen,
}: SmartboardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  // Instant One-Tap Fullscreen on Smartboard mount
  const [fullscreen, setFullscreen] = useState(true);
  const [dockPosition, setDockPosition] = useState<'top' | 'bottom'>('bottom');
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [slidesDrawerOpen, setSlidesDrawerOpen] = useState(false);

  const [tool, setTool] = useState<SmartboardTool>('pen');
  const [color, setColor] = useState('#F5B942');
  const [strokeSize, setStrokeSize] = useState(4);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 40, y: 24 });
  const [curtainEnabled, setCurtainEnabled] = useState(false);
  const [curtainRatio, setCurtainRatio] = useState(0.55);

  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [redoStacks, setRedoStacks] = useState<Record<number, DrawStroke[][]>>({});
  const [undoStacks, setUndoStacks] = useState<Record<number, DrawStroke[][]>>({});

  // Inline Text / Sticky Note / Explanation Push state
  const [pendingTextPos, setPendingTextPos] = useState<{ x: number; y: number; kind: 'text' | 'sticky' } | null>(null);
  const [pendingTextVal, setPendingTextVal] = useState('');
  const [pushPopupOpen, setPushPopupOpen] = useState(false);
  const [pushPopupText, setPushPopupText] = useState('');

  // Drawing / Interaction refs
  const isDrawingRef = useRef(false);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const activeStrokeRef = useRef<DrawStroke | null>(null);
  const dragItemRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const laserPointsRef = useRef<Array<{ x: number; y: number; ts: number }>>([]);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  const safeIndex = Math.max(0, Math.min(slides.length - 1, currentPage - 1));
  const activeSlide = slides[safeIndex];

  // Enter native browser fullscreen immediately on mount when supported
  useEffect(() => {
    if (fullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        // CSS fixed inset-0 z-[9999] handles full-screen gracefully even if browser blocks auto-fullscreen
      });
    }
  }, [fullscreen]);

  const handleExitFull = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setFullscreen(false);
    onExitFullscreen?.();
  };

  // Auto-fit canvas size cleanly
  useEffect(() => {
    const syncSize = () => {
      const canvas = canvasRef.current;
      const box = containerRef.current;
      if (!canvas || !box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
      }
    };
    syncSize();
    const id = window.setTimeout(syncSize, 60);
    window.addEventListener('resize', syncSize);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', syncSize);
    };
  }, [fullscreen, toolbarCollapsed, dockPosition, slidesDrawerOpen]);

  // Draw a single stroke in world coordinates
  const drawStroke = useCallback((ctx: CanvasRenderingContext2D, s: DrawStroke) => {
    if (s.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (s.tool === 'pixel_eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = s.size * 4;
    } else if (s.tool === 'highlighter') {
      ctx.globalAlpha = 0.32;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size * 4;
    } else if (s.tool === 'calligraphy') {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size * 1.8;
    } else {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
    }

    if (s.kind === 'shape' && s.points.length >= 2) {
      const p0 = s.points[0];
      const p1 = s.points[s.points.length - 1];
      ctx.beginPath();
      if (s.tool === 'line') {
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      } else if (s.tool === 'arrow' || s.tool === 'double_arrow') {
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        const drawHead = (from: { x: number; y: number }, to: { x: number; y: number }) => {
          const angle = Math.atan2(to.y - from.y, to.x - from.x);
          const headLen = Math.max(12, s.size * 3.2);
          ctx.beginPath();
          ctx.moveTo(to.x, to.y);
          ctx.lineTo(to.x - headLen * Math.cos(angle - Math.PI / 6), to.y - headLen * Math.sin(angle - Math.PI / 6));
          ctx.moveTo(to.x, to.y);
          ctx.lineTo(to.x - headLen * Math.cos(angle + Math.PI / 6), to.y - headLen * Math.sin(angle + Math.PI / 6));
          ctx.stroke();
        };
        drawHead(p0, p1);
        if (s.tool === 'double_arrow') drawHead(p1, p0);
      } else if (s.tool === 'rect') {
        ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
      } else if (s.tool === 'circle') {
        const rx = Math.abs(p1.x - p0.x) / 2;
        const ry = Math.abs(p1.y - p0.y) / 2;
        const cx = (p0.x + p1.x) / 2;
        const cy = (p0.y + p1.y) / 2;
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.tool === 'triangle') {
        const midX = (p0.x + p1.x) / 2;
        ctx.moveTo(midX, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p0.x, p1.y);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // Silky quadratic bezier ink
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    if (s.points.length === 1) {
      ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
    } else {
      for (let i = 1; i < s.points.length - 1; i += 1) {
        const midX = (s.points[i].x + s.points[i + 1].x) / 2;
        const midY = (s.points[i].y + s.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, midX, midY);
      }
      const last = s.points[s.points.length - 1];
      ctx.lineTo(last.x, last.y);
    }
    ctx.stroke();
    ctx.restore();
  }, []);

  function wrapCanvasText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number
  ) {
    const words = text.split(' ');
    let line = '';
    let curY = y;
    for (let n = 0; n < words.length; n += 1) {
      const testLine = `${line}${words[n]} `;
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && n > 0) {
        ctx.fillText(line, x, curY);
        line = `${words[n]} `;
        curY += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, x, curY);
  }

  const renderBoard = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeSlide) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bgMode: BoardBackground = activeSlide.background || 'dark_navy';
    const bgColor =
      bgMode === 'white'
        ? '#FFFFFF'
        : bgMode === 'paper' || bgMode === 'ruled'
          ? '#FAF6EE'
          : bgMode === 'blackboard'
            ? '#0D2818'
            : '#0B1220';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    const worldLeft = -pan.x / zoom;
    const worldTop = -pan.y / zoom;
    const worldRight = worldLeft + canvas.width / zoom;
    const worldBottom = worldTop + canvas.height / zoom;
    const step = 36;
    const startX = Math.floor(worldLeft / step) * step;
    const startY = Math.floor(worldTop / step) * step;

    if (bgMode === 'grid') {
      ctx.strokeStyle = '#192742';
      ctx.lineWidth = 1 / zoom;
      for (let x = startX; x <= worldRight; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, worldTop);
        ctx.lineTo(x, worldBottom);
        ctx.stroke();
      }
      for (let y = startY; y <= worldBottom; y += step) {
        ctx.beginPath();
        ctx.moveTo(worldLeft, y);
        ctx.lineTo(worldRight, y);
        ctx.stroke();
      }
    } else if (bgMode === 'ruled') {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1 / zoom;
      for (let y = startY; y <= worldBottom; y += step) {
        ctx.beginPath();
        ctx.moveTo(worldLeft, y);
        ctx.lineTo(worldRight, y);
        ctx.stroke();
      }
    } else if (bgMode === 'dots') {
      ctx.fillStyle = '#334870';
      for (let x = startX; x <= worldRight; x += step) {
        for (let y = startY; y <= worldBottom; y += step) {
          ctx.fillRect(x - 1, y - 1, 2.2, 2.2);
        }
      }
    }

    if (activeSlide.imageDataUrl) {
      let img = imageCacheRef.current.get(activeSlide.imageDataUrl);
      if (!img) {
        img = new Image();
        img.onload = () => renderBoard();
        img.src = activeSlide.imageDataUrl;
        imageCacheRef.current.set(activeSlide.imageDataUrl, img);
      }
      if (img.complete && img.naturalWidth > 0) {
        const frameW = 840;
        const frameH = (img.naturalHeight / img.naturalWidth) * frameW;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, frameW, frameH);
        ctx.drawImage(img, 0, 0, frameW, frameH);
        ctx.strokeStyle = '#F5B942';
        ctx.lineWidth = 2 / zoom;
        ctx.strokeRect(0, 0, frameW, frameH);
      }
    }

    for (const s of activeSlide.strokes) {
      drawStroke(ctx, s);
    }
    if (activeStrokeRef.current) {
      drawStroke(ctx, activeStrokeRef.current);
    }

    for (const item of activeSlide.items || []) {
      ctx.save();
      if (item.kind === 'sticky') {
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(item.x, item.y, item.width || 220, 110);
        ctx.strokeStyle = '#EAB308';
        ctx.lineWidth = 2;
        ctx.strokeRect(item.x, item.y, item.width || 220, 110);
        ctx.fillStyle = '#0B1220';
        ctx.font = `bold ${item.fontSize || 16}px "DM Sans", sans-serif`;
        wrapCanvasText(ctx, item.text, item.x + 12, item.y + 28, (item.width || 220) - 24, 22);
      } else {
        ctx.fillStyle = item.color || '#F5B942';
        ctx.font = `bold ${item.fontSize || 20}px "Plus Jakarta Sans", sans-serif`;
        wrapCanvasText(ctx, item.text, item.x, item.y + 20, item.width || 300, 26);
      }
      ctx.restore();
    }

    const now = Date.now();
    laserPointsRef.current = laserPointsRef.current.filter((p) => now - p.ts < 850);
    if (laserPointsRef.current.length > 1) {
      for (let i = 1; i < laserPointsRef.current.length; i += 1) {
        const pPrev = laserPointsRef.current[i - 1];
        const pCur = laserPointsRef.current[i];
        const alpha = Math.max(0, 1 - (now - pCur.ts) / 850);
        ctx.save();
        ctx.strokeStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.shadowColor = '#EF4444';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 5 / zoom;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pPrev.x, pPrev.y);
        ctx.lineTo(pCur.x, pCur.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }, [activeSlide, pan, zoom, drawStroke]);

  useEffect(() => {
    renderBoard();
  }, [renderBoard]);

  useEffect(() => {
    if (tool !== 'laser') return;
    let raf = 0;
    const tick = () => {
      if (laserPointsRef.current.length > 0) renderBoard();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tool, renderBoard]);

  function screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((clientY - rect.top) / rect.height) * canvas.height;
    return {
      x: (sx - pan.x) / zoom,
      y: (sy - pan.y) / zoom,
    };
  }

  const pushUndoSnapshot = (pageNum: number, strokes: DrawStroke[]) => {
    setUndoStacks((prev) => {
      const stack = prev[pageNum] || [];
      return { ...prev, [pageNum]: [...stack.slice(-49), strokes] };
    });
    setRedoStacks((prev) => ({ ...prev, [pageNum]: [] }));
  };

  const handleFitWidth = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fitZoom = Math.max(0.25, Math.min(2, (canvas.width - 40) / 840));
    setZoom(Number(fitZoom.toFixed(2)));
    setPan({ x: 20, y: 20 });
  };

  const handleFitPage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fitW = (canvas.width - 40) / 840;
    const fitH = (canvas.height - 40) / 620;
    const fitZoom = Math.max(0.25, Math.min(2, Math.min(fitW, fitH)));
    setZoom(Number(fitZoom.toFixed(2)));
    setPan({ x: Math.max(16, (canvas.width - 840 * fitZoom) / 2), y: 16 });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!activeSlide) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      isDrawingRef.current = false;
      activeStrokeRef.current = null;
      return;
    }

    const worldPt = screenToWorld(e.clientX, e.clientY);

    if (tool === 'hand' || e.button === 1) {
      isPanningRef.current = true;
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      return;
    }

    if (tool === 'select') {
      const hit = [...(activeSlide.items || [])]
        .reverse()
        .find(
          (it) =>
            worldPt.x >= it.x &&
            worldPt.x <= it.x + (it.width || 220) &&
            worldPt.y >= it.y - 10 &&
            worldPt.y <= it.y + 110
        );
      if (hit) {
        dragItemRef.current = { id: hit.id, offsetX: worldPt.x - hit.x, offsetY: worldPt.y - hit.y };
      }
      return;
    }

    if (tool === 'text' || tool === 'sticky') {
      setPendingTextPos({ x: worldPt.x, y: worldPt.y, kind: tool });
      setPendingTextVal('');
      return;
    }

    if (tool === 'stroke_eraser') {
      const threshold = 18 / zoom;
      const hitStroke = activeSlide.strokes.find((st) =>
        st.points.some((p) => Math.hypot(p.x - worldPt.x, p.y - worldPt.y) <= threshold)
      );
      if (hitStroke) {
        pushUndoSnapshot(activeSlide.pageNumber, activeSlide.strokes);
        onUpdateSlides(
          slides.map((s, idx) =>
            idx === safeIndex
              ? { ...s, strokes: s.strokes.filter((st) => st.id !== hitStroke.id) }
              : s
          )
        );
      }
      return;
    }

    if (tool === 'laser') {
      isDrawingRef.current = true;
      laserPointsRef.current.push({ x: worldPt.x, y: worldPt.y, ts: Date.now() });
      renderBoard();
      return;
    }

    isDrawingRef.current = true;
    const isShape = ['line', 'arrow', 'double_arrow', 'rect', 'circle', 'triangle'].includes(tool);
    activeStrokeRef.current = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: isShape ? 'shape' : 'freehand',
      tool,
      color,
      size: strokeSize,
      points: [worldPt],
    };
    renderBoard();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchDistRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchDistRef.current;
      pinchDistRef.current = dist;
      setZoom((z) => Math.max(0.25, Math.min(4, z * ratio)));
      return;
    }

    if (isPanningRef.current) {
      setPan({
        x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
        y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
      });
      return;
    }

    const worldPt = screenToWorld(e.clientX, e.clientY);

    if (dragItemRef.current && activeSlide) {
      const { id, offsetX, offsetY } = dragItemRef.current;
      onUpdateSlides(
        slides.map((s, idx) =>
          idx === safeIndex
            ? {
                ...s,
                items: (s.items || []).map((it) =>
                  it.id === id ? { ...it, x: worldPt.x - offsetX, y: worldPt.y - offsetY } : it
                ),
              }
            : s
        )
      );
      return;
    }

    if (!isDrawingRef.current) return;

    if (tool === 'laser') {
      laserPointsRef.current.push({ x: worldPt.x, y: worldPt.y, ts: Date.now() });
      renderBoard();
      return;
    }

    if (activeStrokeRef.current) {
      if (activeStrokeRef.current.kind === 'shape') {
        activeStrokeRef.current.points = [activeStrokeRef.current.points[0], worldPt];
      } else {
        activeStrokeRef.current.points.push(worldPt);
      }
      renderBoard();
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchDistRef.current = null;
    isPanningRef.current = false;
    dragItemRef.current = null;

    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    if (activeStrokeRef.current && activeSlide) {
      pushUndoSnapshot(activeSlide.pageNumber, activeSlide.strokes);
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      onUpdateSlides(
        slides.map((s, idx) =>
          idx === safeIndex ? { ...s, strokes: [...s.strokes, finished] } : s
        )
      );
    }
  };

  const handleUndo = () => {
    if (!activeSlide) return;
    const stack = undoStacks[activeSlide.pageNumber] || [];
    if (stack.length === 0) return;
    const prevStrokes = stack[stack.length - 1];
    setUndoStacks((p) => ({ ...p, [activeSlide.pageNumber]: stack.slice(0, -1) }));
    setRedoStacks((p) => ({
      ...p,
      [activeSlide.pageNumber]: [...(p[activeSlide.pageNumber] || []), activeSlide.strokes],
    }));
    onUpdateSlides(
      slides.map((s, idx) => (idx === safeIndex ? { ...s, strokes: prevStrokes } : s))
    );
  };

  const handleRedo = () => {
    if (!activeSlide) return;
    const stack = redoStacks[activeSlide.pageNumber] || [];
    if (stack.length === 0) return;
    const nextStrokes = stack[stack.length - 1];
    setRedoStacks((p) => ({ ...p, [activeSlide.pageNumber]: stack.slice(0, -1) }));
    setUndoStacks((p) => ({
      ...p,
      [activeSlide.pageNumber]: [...(p[activeSlide.pageNumber] || []), activeSlide.strokes],
    }));
    onUpdateSlides(
      slides.map((s, idx) => (idx === safeIndex ? { ...s, strokes: nextStrokes } : s))
    );
  };

  const handleClearInk = () => {
    if (!activeSlide) return;
    pushUndoSnapshot(activeSlide.pageNumber, activeSlide.strokes);
    onUpdateSlides(
      slides.map((s, idx) => (idx === safeIndex ? { ...s, strokes: [], items: [] } : s))
    );
    setStatusMsg('Cleared ink only (PDF/image kept intact)');
  };

  const handleAddTextOrSticky = () => {
    if (!pendingTextPos || !pendingTextVal.trim() || !activeSlide) {
      setPendingTextPos(null);
      return;
    }
    const newItem: BoardTextItem = {
      id: `item_${Date.now()}`,
      kind: pendingTextPos.kind,
      x: pendingTextPos.x,
      y: pendingTextPos.y,
      width: pendingTextPos.kind === 'sticky' ? 230 : 320,
      text: pendingTextVal.trim(),
      color,
      fontSize: pendingTextPos.kind === 'sticky' ? 16 : 20,
    };
    onUpdateSlides(
      slides.map((s, idx) =>
        idx === safeIndex ? { ...s, items: [...(s.items || []), newItem] } : s
      )
    );
    setPendingTextPos(null);
    setPendingTextVal('');
  };

  const handleAddBlankSlide = () => {
    const nextNum = slides.length + 1;
    onUpdateSlides([
      ...slides,
      {
        pageNumber: nextNum,
        title: `Board Page ${nextNum}`,
        background: activeSlide?.background || 'dark_navy',
        strokes: [],
        items: [],
      },
    ]);
    onChangePage(nextNum);
  };

  const handleDuplicateSlide = () => {
    if (!activeSlide) return;
    const copy: SmartboardSlide = {
      ...activeSlide,
      pageNumber: slides.length + 1,
      title: `${activeSlide.title} (Copy)`,
      strokes: [...activeSlide.strokes],
      items: [...(activeSlide.items || [])],
    };
    const next = [...slides, copy];
    onUpdateSlides(next);
    onChangePage(next.length);
  };

  const handleDeleteSlide = (pageNum: number) => {
    if (slides.length <= 1) return;
    const next = slides
      .filter((s) => s.pageNumber !== pageNum)
      .map((s, idx) => ({ ...s, pageNumber: idx + 1 }));
    onUpdateSlides(next);
    onChangePage(Math.min(currentPage, next.length));
  };

  const handleReorderSlide = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= slides.length) return;
    const copy = [...slides];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const renumbered = copy.map((s, idx) => ({ ...s, pageNumber: idx + 1 }));
    onUpdateSlides(renumbered);
    onChangePage(target + 1);
  };

  const handlePdfUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMsg('Loading PDF pages...');
    try {
      const buf = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const total = Math.min(pdf.numPages, 80);
      const rendered: SmartboardSlide[] = [];
      for (let i = 1; i <= total; i += 1) {
        setStatusMsg(`Rendering PDF Page ${i} of ${total}...`);
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 1.6 });
        const off = document.createElement('canvas');
        off.width = viewport.width;
        off.height = viewport.height;
        const offCtx = off.getContext('2d');
        if (offCtx) {
          await page.render({ canvasContext: offCtx, viewport, canvas: off }).promise;
          rendered.push({
            pageNumber: i,
            title: `${file.name.replace(/\.pdf$/i, '')} — P.${i}`,
            imageDataUrl: off.toDataURL('image/jpeg', 0.88),
            background: 'dark_navy',
            strokes: [],
            items: [],
          });
        }
      }
      if (rendered.length > 0) {
        onUpdateSlides(rendered);
        onChangePage(1);
        setPan({ x: 30, y: 20 });
        setZoom(0.9);
        setStatusMsg(`Imported ${rendered.length} PDF slides`);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'PDF import failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    try {
      const added: SmartboardSlide[] = [];
      for (const f of files) {
        const dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ''));
          r.readAsDataURL(f);
        });
        added.push({
          pageNumber: slides.length + added.length + 1,
          title: f.name.replace(/\.[^.]+$/, ''),
          imageDataUrl: dataUrl,
          background: 'dark_navy',
          strokes: [],
          items: [],
        });
      }
      const merged = [...slides, ...added].map((s, idx) => ({ ...s, pageNumber: idx + 1 }));
      onUpdateSlides(merged);
      onChangePage(slides.length + 1);
      setStatusMsg(`Added ${added.length} image slide(s)`);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleExportSlidePng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `pk_smartboard_page_${currentPage}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleExportBoardPdf = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [canvas.width, canvas.height] });
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, canvas.width, canvas.height);
    pdf.save(`pk_smartboard_annotated_p${currentPage}.pdf`);
  };

  // Horizontal Solid Toolbar (Top or Bottom Docked, Scrollable on Mobile)
  const renderHorizontalToolbar = () => (
    <div
      className={`w-full bg-[#131D31] border-[#253553] text-white shrink-0 ${
        dockPosition === 'top' ? 'border-b' : 'border-t'
      }`}
    >
      {/* Collapse/Expand Handle + Dock Toggle */}
      <div className="px-3 py-1 bg-[#0B1220] border-b border-[#253553] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setToolbarCollapsed((c) => !c)}
            className="px-2.5 py-0.5 rounded-lg bg-[#131D31] border border-[#253553] text-[#F5B942] font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            {toolbarCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{toolbarCollapsed ? 'Show Tools' : 'Hide Tools'}</span>
          </button>
          <button
            type="button"
            onClick={() => setDockPosition((p) => (p === 'bottom' ? 'top' : 'bottom'))}
            className="px-2 py-0.5 rounded-lg bg-[#131D31] border border-[#253553] text-slate-300 font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowUpDown className="w-3 h-3 text-[#F5B942]" />
            <span>Dock {dockPosition === 'bottom' ? 'Top' : 'Bottom'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 tabular-nums">
          <span className="text-slate-400 hidden sm:inline">
            Slide P.{currentPage}/{slides.length} · Zoom {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={handleClearInk}
            className="px-2 py-0.5 rounded bg-[#131D31] border border-[#F43F5E] text-[#F43F5E] font-bold cursor-pointer"
          >
            Clear Ink
          </button>
        </div>
      </div>

      {!toolbarCollapsed && (
        <div className="w-full overflow-x-auto px-3 py-2 flex items-center gap-2 whitespace-nowrap">
          {/* Drawing, Eraser, Shapes, Text */}
          <div className="flex items-center gap-1 shrink-0 pr-2 border-r border-[#253553]">
            {[
              { id: 'select' as const, label: 'Select / Move', icon: MousePointer },
              { id: 'hand' as const, label: 'Hand Pan', icon: Hand },
              { id: 'pen' as const, label: 'Smooth Pen', icon: Pen },
              { id: 'calligraphy' as const, label: 'Calligraphy Marker', icon: PenTool },
              { id: 'highlighter' as const, label: 'Highlighter', icon: Highlighter },
              { id: 'laser' as const, label: 'Laser Pointer', icon: Sparkles },
              { id: 'line' as const, label: 'Line', icon: Minus },
              { id: 'arrow' as const, label: 'Arrow', icon: ArrowUpRight },
              { id: 'double_arrow' as const, label: 'Double Arrow', icon: ArrowLeftRight },
              { id: 'rect' as const, label: 'Rectangle', icon: Square },
              { id: 'circle' as const, label: 'Circle / Oval', icon: Circle },
              { id: 'triangle' as const, label: 'Triangle', icon: Triangle },
              { id: 'text' as const, label: 'Text Box', icon: Type },
              { id: 'sticky' as const, label: 'Sticky Note', icon: StickyNote },
              { id: 'pixel_eraser' as const, label: 'Pixel Eraser', icon: Eraser },
              { id: 'stroke_eraser' as const, label: 'Stroke Eraser', icon: Trash2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => setTool(item.id)}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F5B942] text-[#0B1220]'
                      : 'bg-[#0B1220] border border-[#253553] text-slate-200 hover:border-[#F5B942]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </div>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1 shrink-0 pr-2 border-r border-[#253553]">
            <button
              type="button"
              title="Undo"
              onClick={handleUndo}
              className="w-9 h-9 rounded-xl bg-[#0B1220] border border-[#253553] text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="Redo"
              onClick={handleRedo}
              className="w-9 h-9 rounded-xl bg-[#0B1220] border border-[#253553] text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Colors & Thickness */}
          <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-[#253553]">
            {QUICK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded-full border-2 shrink-0 cursor-pointer ${
                  color === c ? 'border-[#F5B942] scale-110' : 'border-[#253553]'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              title="Custom Color"
              className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer shrink-0"
            />
            <input
              type="range"
              min={2}
              max={16}
              value={strokeSize}
              onChange={(e) => setStrokeSize(Number(e.target.value))}
              className="w-16 accent-[#F5B942] shrink-0"
            />
            <span className="text-[11px] font-bold tabular-nums w-7">{strokeSize}px</span>
          </div>

          {/* Backgrounds & Teaching Aids */}
          <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-[#253553]">
            <select
              value={activeSlide?.background || 'dark_navy'}
              onChange={(e) => {
                const bg = e.target.value as BoardBackground;
                onUpdateSlides(
                  slides.map((s, idx) => (idx === safeIndex ? { ...s, background: bg } : s))
                );
              }}
              className="bg-[#0B1220] border border-[#253553] rounded-xl px-2.5 py-2 text-[11px] font-bold text-white"
            >
              {BG_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setCurtainEnabled((c) => !c)}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                curtainEnabled
                  ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                  : 'bg-[#0B1220] border-[#253553] text-white'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              Curtain
            </button>

            {onPushExplanation && (
              <button
                type="button"
                onClick={() => setPushPopupOpen(true)}
                className="px-2.5 py-2 rounded-xl bg-[#0B1220] border border-[#253553] text-[11px] font-bold text-[#F5B942] inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Push Rule
              </button>
            )}
          </div>

          {/* Zoom, Fit Width/Page, Expand Canvas & Exports */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.15).toFixed(2))))}
              title="Zoom Out"
              className="w-8 h-8 rounded-xl bg-[#0B1220] border border-[#253553] flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))}
              title="Zoom In"
              className="w-8 h-8 rounded-xl bg-[#0B1220] border border-[#253553] flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitWidth}
              className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] text-[11px] font-bold cursor-pointer"
            >
              Fit Width
            </button>
            <button
              type="button"
              onClick={handleFitPage}
              className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] text-[11px] font-bold cursor-pointer"
            >
              Fit Page
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 40, y: 24 });
              }}
              className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] text-[11px] font-bold cursor-pointer"
            >
              100%
            </button>
            <button
              type="button"
              onClick={() => setPan((p) => ({ x: p.x, y: p.y - 260 }))}
              className="px-2.5 py-1.5 rounded-xl bg-[#10B981] text-[#0B1220] text-[11px] font-extrabold cursor-pointer"
            >
              + Expand Canvas
            </button>
            <button
              type="button"
              onClick={handleExportSlidePng}
              className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PNG
            </button>
            <button
              type="button"
              onClick={handleExportBoardPdf}
              className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-[9999] w-screen h-screen bg-[#0B1220] text-white flex flex-col overflow-hidden'
          : 'w-full h-[760px] bg-[#0B1220] border border-[#253553] rounded-2xl text-white flex flex-col overflow-hidden'
      }
    >
      {/* Top Smartboard Header Strip: Slides + Quick Poll Bar + Exit Fullscreen */}
      <div className="w-full bg-[#131D31] border-b border-[#253553] px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Slide Import & Navigation (Page-Decoupled!) */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSlidesDrawerOpen((o) => !o)}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
              slidesDrawerOpen
                ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                : 'bg-[#0B1220] border-[#253553] text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Slides ({currentPage}/{slides.length})
          </button>

          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onChangePage(Math.max(1, currentPage - 1))}
            className="w-8 h-8 rounded-xl bg-[#0B1220] border border-[#253553] flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={currentPage >= slides.length}
            onClick={() => onChangePage(Math.min(slides.length, currentPage + 1))}
            className="w-8 h-8 rounded-xl bg-[#0B1220] border border-[#253553] flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <label className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] hover:border-[#F5B942] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer">
            <FileUp className="w-3.5 h-3.5 text-[#F5B942]" />
            <span>Import PDF</span>
            <input type="file" accept="application/pdf" className="hidden" onChange={handlePdfUpload} />
          </label>
          <label className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] hover:border-[#10B981] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Image</span>
            <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
          </label>
          <button
            type="button"
            onClick={handleAddBlankSlide}
            className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Blank
          </button>
          <button
            type="button"
            onClick={handleDuplicateSlide}
            className="px-2.5 py-1.5 rounded-xl bg-[#0B1220] border border-[#253553] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy
          </button>
        </div>

        {/* Compact Quick Poll Strip Inside Fullscreen (Strictly Decoupled from Slides) */}
        {quickPoll && (
          <div className="flex items-center gap-1.5 overflow-x-auto bg-[#0B1220] border border-[#253553] rounded-xl px-2.5 py-1">
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-extrabold tabular-nums ${
                quickPoll.session?.isPollActive ? 'bg-[#EF4444] text-white' : 'bg-[#131D31] text-[#F5B942]'
              }`}
            >
              {quickPoll.session?.isPollActive ? `ON ${quickPoll.remainingSecCeil}s` : 'Poll: OFF'}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#F5B942] text-[#0B1220] text-[11px] font-extrabold tabular-nums">
              Q.{quickPoll.currentQuestionNo}
            </span>

            {!quickPoll.session?.isPollActive ? (
              <button
                type="button"
                onClick={quickPoll.onStartPoll}
                className="px-2.5 py-1 rounded-lg bg-[#10B981] text-[#0B1220] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                START POLL
              </button>
            ) : (
              <button
                type="button"
                onClick={quickPoll.onStopPoll}
                className="px-2.5 py-1 rounded-lg bg-[#EF4444] text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                STOP POLL
              </button>
            )}

            <button
              type="button"
              onClick={quickPoll.onNextQuestion}
              className="px-2 py-1 rounded-lg bg-[#F5B942] text-[#0B1220] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              Next Q
              <SkipForward className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={quickPoll.onResetPoll}
              title="Reset Poll"
              className="px-2 py-1 rounded-lg bg-[#131D31] border border-[#253553] text-[#F43F5E] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>

            <select
              value={quickPoll.session?.timerSeconds || 30}
              onChange={(e) => quickPoll.onChangeTimer(Number(e.target.value))}
              aria-label="Poll Timer Seconds"
              className="bg-[#131D31] border border-[#253553] rounded-lg px-1.5 py-1 text-[11px] font-bold"
            >
              {[10, 15, 30, 45, 60].map((s) => (
                <option key={s} value={s}>
                  {s}s
                </option>
              ))}
            </select>

            <select
              value={quickPoll.session?.pointsPerQuestion || 50}
              onChange={(e) => quickPoll.onChangePoints(Number(e.target.value))}
              aria-label="Points Per Question"
              className="bg-[#131D31] border border-[#253553] rounded-lg px-1.5 py-1 text-[11px] font-bold"
            >
              {[10, 20, 50, 100].map((p) => (
                <option key={p} value={p}>
                  {p} PTS
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                playCorrectSound(false);
                launchConfetti();
                quickPoll.onTriggerCelebration();
              }}
              title="Sound & Confetti"
              className="px-2 py-1 rounded-lg bg-[#131D31] border border-[#F5B942] text-[#F5B942] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Prominent Exit Fullscreen Button */}
        <div className="flex items-center gap-2 shrink-0">
          {fullscreen ? (
            <button
              type="button"
              onClick={handleExitFull}
              className="px-3.5 py-1.5 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" />
              Exit Fullscreen
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
              Fullscreen
            </button>
          )}
        </div>
      </div>

      {/* Top Docked Horizontal Toolbar if User Selected Top */}
      {dockPosition === 'top' && renderHorizontalToolbar()}

      {/* Upload / Status Strip */}
      {(uploading || statusMsg) && (
        <div className="px-3 py-1 bg-[#131D31] border-b border-[#253553] flex items-center justify-between text-xs font-semibold text-[#10B981] shrink-0">
          <div className="flex items-center gap-2">
            {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5B942]" />}
            <span>{statusMsg}</span>
          </div>
          <button type="button" onClick={() => setStatusMsg(null)} className="text-slate-400 text-[11px]">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Canvas + Collapsible Slide Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {slidesDrawerOpen && (
          <aside className="w-52 bg-[#131D31] border-r border-[#253553] p-2.5 flex flex-col gap-2 overflow-y-auto shrink-0 z-20">
            <div className="flex items-center justify-between text-xs font-extrabold pb-1 border-b border-[#253553]">
              <span>Jump to Slide</span>
              <span className="text-[#F5B942]">P.{currentPage}</span>
            </div>
            {slides.map((sl, idx) => {
              const active = sl.pageNumber === currentPage;
              return (
                <div
                  key={`${sl.pageNumber}_${idx}`}
                  onClick={() => onChangePage(sl.pageNumber)}
                  className={`rounded-xl border p-1.5 space-y-1 cursor-pointer ${
                    active ? 'bg-[#F5B942]/15 border-[#F5B942]' : 'bg-[#0B1220] border-[#253553]'
                  }`}
                >
                  <div className="aspect-video rounded-lg bg-[#070C16] overflow-hidden flex items-center justify-center">
                    {sl.imageDataUrl ? (
                      <img src={sl.imageDataUrl} alt={sl.title} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[10px] font-bold text-slate-400">Page {sl.pageNumber}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="font-bold truncate">P.{sl.pageNumber}</span>
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleReorderSlide(idx, -1)}
                        className="p-0.5 hover:text-[#F5B942]"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReorderSlide(idx, 1)}
                        className="p-0.5 hover:text-[#F5B942]"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      {slides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSlide(sl.pageNumber)}
                          className="p-0.5 text-[#F43F5E]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </aside>
        )}

        {/* Infinite Canvas Stage */}
        <div ref={containerRef} className="flex-1 min-w-0 h-full relative bg-[#0B1220] overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`w-full h-full touch-none block ${
              tool === 'hand' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
            }`}
          />

          {/* Curtain / Spotlight Focus Shade */}
          {curtainEnabled && (
            <div
              className="absolute left-0 right-0 bottom-0 bg-[#0B1220] border-t-4 border-[#F5B942] z-10 flex flex-col items-center justify-start pt-2"
              style={{ top: `${curtainRatio * 100}%` }}
            >
              <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-[#131D31] border border-[#253553] text-xs font-bold text-[#F5B942]">
                <span>Focus Curtain Shade</span>
                <button
                  type="button"
                  onClick={() => setCurtainRatio((r) => Math.max(0.15, r - 0.1))}
                  className="px-2 py-0.5 rounded bg-[#0B1220]"
                >
                  Move Up
                </button>
                <button
                  type="button"
                  onClick={() => setCurtainRatio((r) => Math.min(0.85, r + 0.1))}
                  className="px-2 py-0.5 rounded bg-[#0B1220]"
                >
                  Reveal More
                </button>
              </div>
            </div>
          )}

          {/* Inline Text / Sticky Input Box */}
          {pendingTextPos && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-80 bg-[#131D31] border-2 border-[#F5B942] rounded-2xl p-4 space-y-3 shadow-2xl">
              <p className="text-xs font-extrabold text-[#F5B942]">
                {pendingTextPos.kind === 'sticky' ? 'Add Sticky Note / Key Rule' : 'Add Board Text Box'}
              </p>
              <textarea
                rows={3}
                autoFocus
                value={pendingTextVal}
                onChange={(e) => setPendingTextVal(e.target.value)}
                placeholder="Type rule, formula, or answer note..."
                className="w-full p-2.5 rounded-xl bg-[#0B1220] border border-[#253553] text-xs text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleAddTextOrSticky}
                  className="flex-1 py-2 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold"
                >
                  Place on Board
                </button>
                <button
                  type="button"
                  onClick={() => setPendingTextPos(null)}
                  className="px-3 py-2 rounded-xl bg-[#0B1220] border border-[#253553] text-xs font-bold text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Instant Explanation Pop-Up Push Modal */}
          {pushPopupOpen && onPushExplanation && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-80 bg-[#131D31] border-2 border-[#10B981] rounded-2xl p-4 space-y-3 shadow-2xl">
              <p className="text-xs font-extrabold text-[#10B981]">
                Push Instant Explanation to Students
              </p>
              <textarea
                rows={3}
                value={pushPopupText}
                onChange={(e) => setPushPopupText(e.target.value)}
                placeholder="e.g., Rule: Since is used for point of time, For for period of time."
                className="w-full p-2.5 rounded-xl bg-[#0B1220] border border-[#253553] text-xs text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onPushExplanation(pushPopupText.trim());
                    setPushPopupOpen(false);
                  }}
                  className="flex-1 py-2 rounded-xl bg-[#10B981] text-[#0B1220] text-xs font-extrabold inline-flex items-center justify-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  Push Live
                </button>
                <button
                  type="button"
                  onClick={() => setPushPopupOpen(false)}
                  className="px-3 py-2 rounded-xl bg-[#0B1220] border border-[#253553] text-xs font-bold text-slate-300"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Docked Horizontal Toolbar if User Selected Bottom */}
      {dockPosition === 'bottom' && renderHorizontalToolbar()}
    </div>
  );
}
