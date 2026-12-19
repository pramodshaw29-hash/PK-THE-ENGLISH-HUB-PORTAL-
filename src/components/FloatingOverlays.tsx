import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  Ban,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Maximize2,
  MessageSquareText,
  Minimize2,
  PieChart,
  Pin,
  Play,
  RotateCcw,
  Send,
  Sliders,
  Square,
  Timer,
  Trash2,
  Trophy,
  Unlock,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { clampOverlayRect, saveOverlayRect, type OverlayId } from '../lib/boardThemes';
import { filterProfanity, formatSeconds } from '../lib/utils';
import type {
  ChatMessage,
  FastestResponder,
  LeaderboardEntry,
  OverlayRect,
  PollCounts,
  PollOption,
  PortalChatMessage,
  QuizSession,
} from '../types';

interface DraggableResizablePanelProps {
  id: OverlayId;
  rect: OverlayRect;
  onChangeRect: (next: OverlayRect) => void;
  title: string;
  accentClass?: string;
  headerExtras?: ReactNode;
  onClose?: () => void;
  minWidth?: number;
  minHeight?: number;
  zIndexClass?: string;
  children: ReactNode;
  compactHeader?: boolean;
}

export function DraggableResizablePanel({
  id,
  rect,
  onChangeRect,
  title,
  accentClass = 'border-[#F5B942]',
  headerExtras,
  onClose,
  minWidth = 220,
  minHeight = 96,
  zIndexClass = 'z-[950]',
  children,
  compactHeader = false,
}: DraggableResizablePanelProps) {
  const dragRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    base: OverlayRect;
  } | null>(null);

  const clamped = clampOverlayRect(rect, minWidth, minHeight);

  const startDrag = (mode: 'move' | 'resize', e: ReactPointerEvent) => {
    if (rect.locked) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      base: clamped,
    };
  };

  const handleMove = (e: ReactPointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    e.stopPropagation();
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (st.mode === 'move') {
      const next = clampOverlayRect(
        { ...st.base, x: st.base.x + dx, y: st.base.y + dy },
        minWidth,
        minHeight
      );
      onChangeRect(next);
    } else {
      const next = clampOverlayRect(
        { ...st.base, width: st.base.width + dx, height: st.base.height + dy },
        minWidth,
        minHeight
      );
      onChangeRect(next);
    }
  };

  const handleUp = (e: ReactPointerEvent) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
    saveOverlayRect(id, clamped);
  };

  const toggleLock = () => {
    const next = { ...clamped, locked: !clamped.locked };
    onChangeRect(next);
    saveOverlayRect(id, next);
  };

  return (
    <div
      className={`fixed ${zIndexClass} bg-[#0D192B] border ${accentClass} rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#F8FAFC] select-none`}
      style={{
        left: clamped.x,
        top: clamped.y,
        width: clamped.width,
        height: clamped.height,
        boxShadow: '0 12px 38px rgba(0,0,0,0.55), 0 0 14px rgba(34,211,238,0.16)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Solid Draggable Header */}
      <div
        onPointerDown={(e) => startDrag('move', e)}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        className={`bg-[#0B1526] border-b border-[#1E3350] px-2.5 flex items-center justify-between gap-2 shrink-0 ${
          compactHeader ? 'py-1' : 'py-2'
        } ${clamped.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing touch-none'}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-extrabold text-[#22D3EE] truncate">{title}</span>
          {headerExtras}
        </div>
        <div className="flex items-center gap-1 shrink-0" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={toggleLock}
            title={clamped.locked ? 'Unlock Position' : 'Lock Position'}
            className={`w-6 h-6 rounded-lg flex items-center justify-center border cursor-pointer ${
              clamped.locked
                ? 'bg-[#06B6D4] border-[#22D3EE] text-[#08111F]'
                : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
            }`}
          >
            {clamped.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close Overlay"
              className="w-6 h-6 rounded-lg bg-[#132238] border border-[#1E3350] text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col relative">{children}</div>

      {/* Bottom-Right Stretch Resize Handle */}
      {!clamped.locked && (
        <div
          onPointerDown={(e) => startDrag('resize', e)}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          title="Drag to Resize"
          className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize touch-none flex items-end justify-end p-0.5 text-[#22D3EE] bg-[#0B1526] rounded-tl-lg border-t border-l border-[#1E3350]"
        >
          <span className="text-[10px] leading-none font-black">↘</span>
        </div>
      )}
    </div>
  );
}

/* ===========================
   1. FLOATING CHAT OVERLAY (EXACTLY 2 TABS: YT Chat | Portal Chat)
   =========================== */
interface FloatingChatOverlayProps {
  rect: OverlayRect;
  onChangeRect: (r: OverlayRect) => void;
  onClose: () => void;
  session: QuizSession | null;
  ytChatMessages: ChatMessage[];
  portalMessages: Array<PortalChatMessage & { id: string }>;
  isAdmin: boolean;
  onSendPortalMessage: (text: string) => Promise<void>;
  onDeletePortalMessage: (id: string) => void;
  onDeleteYtMessage: (id: string) => void;
  onMuteUser: (userId: string, name: string) => void;
  onBlockUser: (userId: string, name: string, source: 'portal' | 'yt_chat') => void;
  onTogglePortalChatVotePickup: (enabled: boolean) => void;
}

export function FloatingChatOverlay({
  rect,
  onChangeRect,
  onClose,
  session,
  ytChatMessages,
  portalMessages,
  isAdmin,
  onSendPortalMessage,
  onDeletePortalMessage,
  onDeleteYtMessage,
  onMuteUser,
  onBlockUser,
  onTogglePortalChatVotePickup,
}: FloatingChatOverlayProps) {
  const [tab, setTab] = useState<'yt' | 'portal'>('yt');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [miniMode, setMiniMode] = useState(false);
  const fullRectRef = useRef<OverlayRect | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const deletedIds = session?.deletedChatMessageIds || [];
  const mutedUsers = session?.mutedUsers || [];
  const blockedWords = session?.profanityList || ['spam', 'scam', 'abuse'];
  const pickupEnabled = session?.portalChatVotePickup !== false;

  const isCompact = miniMode || rect.width <= 245 || rect.height <= 200;

  const visibleYt = ytChatMessages
    .filter(
      (m) =>
        !deletedIds.includes(m.id) &&
        !mutedUsers.includes(m.authorChannelId) &&
        !mutedUsers.includes(m.author)
    )
    .slice(-50);

  const visiblePortal = portalMessages
    .filter(
      (m) =>
        !deletedIds.includes(m.id) &&
        !mutedUsers.includes(m.userId) &&
        !mutedUsers.includes(m.displayName)
    )
    .slice(-50);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [tab, visibleYt.length, visiblePortal.length, isCompact]);

  const handleToggleMini = () => {
    if (!miniMode) {
      fullRectRef.current = rect;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
      const next = clampOverlayRect(
        {
          ...rect,
          width: 216,
          height: 152,
          x: Math.max(8, vw - 226),
          y: Math.max(62, vh - 260),
        },
        170,
        112
      );
      setMiniMode(true);
      onChangeRect(next);
      saveOverlayRect('chat', next);
    } else {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
      const prev = fullRectRef.current;
      const next = clampOverlayRect(
        prev && prev.width > 260 && prev.height > 230
          ? prev
          : {
              ...rect,
              width: Math.min(vw - 24, 340),
              height: Math.min(vh - 180, 420),
              x: Math.max(8, vw - Math.min(vw - 24, 340) - 14),
              y: 74,
            },
        170,
        112
      );
      setMiniMode(false);
      onChangeRect(next);
      saveOverlayRect('chat', next);
    }
  };

  const handleSend = async () => {
    const clean = input.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      await onSendPortalMessage(clean);
      setInput('');
    } finally {
      setSending(false);
    }
  };

  return (
    <DraggableResizablePanel
      id="chat"
      rect={rect}
      onChangeRect={onChangeRect}
      title={isCompact ? 'Mini Chat' : 'Live Classroom Chat'}
      accentClass="border-[#22D3EE]"
      minWidth={170}
      minHeight={112}
      zIndexClass="z-[950]"
      compactHeader={isCompact}
      onClose={onClose}
      headerExtras={
        <button
          type="button"
          onClick={handleToggleMini}
          title={miniMode ? 'Expand Chat Box' : 'Shrink to Very Small Mini Chat'}
          className="px-1.5 py-0.5 rounded-md bg-[#0C2D48] border border-[#22D3EE]/70 text-[#67E8F9] hover:text-white text-[9px] font-black inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
        >
          {miniMode ? <Maximize2 className="w-2.5 h-2.5" /> : <Minimize2 className="w-2.5 h-2.5" />}
          {miniMode ? 'Full' : 'Mini'}
        </button>
      }
    >
      {/* Exactly 2 Tabs: YT Chat | Portal Chat (Ultra-slim in Mini mode) */}
      <div
        className={`bg-[#0B1526] border-b border-[#1E3350] shrink-0 ${
          isCompact ? 'px-1.5 py-1 space-y-1' : 'p-2 space-y-1.5'
        }`}
      >
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setTab('yt')}
            className={`${
              isCompact ? 'py-0.5 text-[9px] rounded-md' : 'py-1.5 text-[11px] rounded-xl'
            } font-extrabold cursor-pointer border inline-flex items-center justify-center gap-1 whitespace-nowrap ${
              tab === 'yt'
                ? 'bg-[#DC2626] border-[#F87171] text-white shadow-[0_0_10px_rgba(239,68,68,0.45)]'
                : 'bg-[#132238] border-[#1E3350] text-[#FCA5A5]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
            {isCompact ? `YT (${visibleYt.length})` : `YT Chat (${visibleYt.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('portal')}
            className={`${
              isCompact ? 'py-0.5 text-[9px] rounded-md' : 'py-1.5 text-[11px] rounded-xl'
            } font-extrabold cursor-pointer border inline-flex items-center justify-center gap-1 whitespace-nowrap ${
              tab === 'portal'
                ? 'text-[#08111F] border-[#67E8F9] shadow-[0_0_10px_rgba(34,211,238,0.45)]'
                : 'bg-[#132238] border-[#1E3350] text-[#67E8F9]'
            }`}
            style={
              tab === 'portal'
                ? { background: 'linear-gradient(90deg, #06B6D4 0%, #38BDF8 55%, #FBBF24 100%)' }
                : undefined
            }
          >
            {!isCompact && <MessageSquareText className="w-3 h-3" />}
            {isCompact ? `Web (${visiblePortal.length})` : `Portal Chat (${visiblePortal.length})`}
          </button>
        </div>

        {!isCompact && session?.pinnedAnnouncement && (
          <div className="px-2 py-1 rounded-lg bg-[#F5B942] text-[#0B1220] text-[10px] font-extrabold flex items-center gap-1.5">
            <Pin className="w-3 h-3 shrink-0" />
            <span className="truncate">{session.pinnedAnnouncement}</span>
          </div>
        )}

        {!isCompact && isAdmin && tab === 'portal' && (
          <label className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-300 cursor-pointer pt-0.5">
            <span>Pick up A/B/C/D typed in Portal Chat</span>
            <input
              type="checkbox"
              checked={pickupEnabled}
              onChange={(e) => onTogglePortalChatVotePickup(e.target.checked)}
              className="accent-[#10B981] w-3.5 h-3.5"
            />
          </label>
        )}
      </div>

      {/* Scrollable Feed */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto bg-[#08111F] ${
          isCompact ? 'p-1 space-y-1' : 'p-2 space-y-1.5'
        }`}
      >
        {tab === 'yt' ? (
          visibleYt.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-2 gap-1">
              <MessageSquareText className={isCompact ? 'w-4 h-4 text-[#EF4444]' : 'w-6 h-6 text-[#EF4444]'} />
              <p className={`${isCompact ? 'text-[9px]' : 'text-[11px]'} font-bold text-slate-200`}>
                {isCompact ? 'No YT msgs yet' : 'No YT comments loaded yet'}
              </p>
              {!isCompact && (
                <p className="text-[10px] text-slate-400">
                  Real YouTube comments appear here automatically from the Part-1 poller.
                </p>
              )}
            </div>
          ) : (
            visibleYt.map((msg) =>
              isCompact ? (
                <div
                  key={msg.id}
                  className="rounded-md bg-[#111E33] border border-[#1E3350] px-1.5 py-0.5 text-[10px] leading-tight truncate"
                  title={`${msg.author}: ${filterProfanity(msg.text, blockedWords)}`}
                >
                  <span className="font-black text-[#FB7185]">{msg.author.split(' ')[0]}: </span>
                  <span className="text-slate-100">{filterProfanity(msg.text, blockedWords)}</span>
                  {msg.parsedOption && (
                    <span className="ml-1 px-1 rounded bg-[#10B981] text-[#08111F] text-[8px] font-black">
                      {msg.parsedOption}
                    </span>
                  )}
                </div>
              ) : (
                <div
                  key={msg.id}
                  className="rounded-xl bg-[#131D31] border border-[#253553] p-2 flex items-start gap-2"
                >
                  {msg.avatarUrl ? (
                    <img
                      src={msg.avatarUrl}
                      alt={msg.author}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover border border-[#EF4444]/60 shrink-0"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-[#EF4444]/20 text-[#EF4444] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                      {msg.author.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[10px] font-extrabold truncate">{msg.author}</span>
                        <span className="px-1 py-0.2 rounded bg-[#EF4444] text-white text-[8px] font-extrabold shrink-0">
                          YT
                        </span>
                        {msg.parsedOption && (
                          <span className="px-1 rounded bg-[#10B981] text-[#0B1220] text-[8px] font-extrabold shrink-0">
                            {msg.parsedOption}
                          </span>
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onDeleteYtMessage(msg.id)}
                            className="p-0.5 text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMuteUser(msg.authorChannelId || msg.author, msg.author)}
                            className="p-0.5 text-slate-400 hover:text-amber-400 cursor-pointer"
                          >
                            <VolumeX className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-200 break-words leading-snug">
                      {filterProfanity(msg.text, blockedWords)}
                    </p>
                  </div>
                </div>
              )
            )
          )
        ) : visiblePortal.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-2 gap-1">
            <MessageSquareText className={isCompact ? 'w-4 h-4 text-[#F5B942]' : 'w-6 h-6 text-[#F5B942]'} />
            <p className={`${isCompact ? 'text-[9px]' : 'text-[11px]'} font-bold text-slate-200`}>
              {isCompact ? 'Chat ready' : 'Portal Chat Ready'}
            </p>
            {!isCompact && (
              <p className="text-[10px] text-slate-400">Student messages & answers appear live here.</p>
            )}
          </div>
        ) : (
          visiblePortal.map((msg) => {
            const isOwner = msg.role === 'owner';
            if (isCompact) {
              return (
                <div
                  key={msg.id}
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] leading-tight truncate ${
                    isOwner
                      ? 'bg-[#1F1A10] border-[#F59E0B]/70'
                      : 'bg-[#111E33] border-[#1E3350]'
                  }`}
                  title={`${msg.displayName}: ${filterProfanity(msg.text, blockedWords)}`}
                >
                  <span className={`font-black ${isOwner ? 'text-[#FBBF24]' : 'text-[#34D399]'}`}>
                    {isOwner ? '👑' : ''}
                    {msg.displayName.split(' ')[0]}:{' '}
                  </span>
                  <span className="text-slate-100">{filterProfanity(msg.text, blockedWords)}</span>
                </div>
              );
            }
            return (
              <div
                key={msg.id}
                className={`rounded-xl p-2 flex items-start gap-2 border ${
                  isOwner ? 'bg-[#1A2740] border-[#F5B942]' : 'bg-[#131D31] border-[#253553]'
                }`}
              >
                {msg.photoURL ? (
                  <img
                    src={msg.photoURL}
                    alt={msg.displayName}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-lg object-cover border border-[#253553] shrink-0"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-lg bg-[#0B1220] text-[#F5B942] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                    {msg.displayName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[10px] font-extrabold truncate">{msg.displayName}</span>
                      {isOwner ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-[#08111F] text-[8px] font-black shrink-0 inline-flex items-center gap-0.5"
                          style={{ background: 'linear-gradient(90deg, #FBBF24 0%, #F59E0B 100%)' }}
                        >
                          👑 P.K. SIR
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-[#064E3B] border border-[#10B981] text-[#34D399] text-[8px] font-extrabold shrink-0">
                          Web
                        </span>
                      )}
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onDeletePortalMessage(msg.id)}
                          className="p-0.5 text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                        {!isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => onMuteUser(msg.userId, msg.displayName)}
                              className="p-0.5 text-slate-400 hover:text-amber-400 cursor-pointer"
                            >
                              <VolumeX className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onBlockUser(msg.userId, msg.displayName, 'portal')}
                              className="p-0.5 text-slate-400 hover:text-[#EF4444] cursor-pointer"
                            >
                              <Ban className="w-2.5 h-2.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-200 break-words leading-snug">
                    {filterProfanity(msg.text, blockedWords)}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Send Bar (Ultra-compact in Mini mode) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className={`bg-[#131D31] border-t border-[#253553] flex gap-1 shrink-0 ${
          isCompact ? 'p-1 pr-5' : 'p-2 pr-6'
        }`}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={isCompact ? 'Reply...' : 'Message students...'}
          className={`flex-1 min-w-0 rounded-lg bg-[#0B1220] border border-[#253553] text-white focus:outline-none focus:border-[#22D3EE] ${
            isCompact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1.5 text-xs'
          }`}
        />
        <button
          type="submit"
          disabled={!input.trim() || sending}
          className={`rounded-lg bg-[#F5B942] text-[#0B1220] font-extrabold inline-flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0 ${
            isCompact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1.5 text-xs gap-1'
          }`}
        >
          <Send className={isCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        </button>
      </form>
    </DraggableResizablePanel>
  );
}

/* ===========================
   2. FLOATING STRETCHABLE POLL CONTROL OVERLAY
   =========================== */
interface FloatingPollControlOverlayProps {
  rect: OverlayRect;
  onChangeRect: (r: OverlayRect) => void;
  session: QuizSession | null;
  currentQuestionNo: number;
  remainingSecCeil: number;
  activeKeyOption: PollOption;
  onStartPoll: () => void;
  onStopPoll: () => void;
  onPrevQuestion: () => void;
  onNextQuestion: () => void;
  onChangeTimer: (sec: number) => void;
  onChangePoints: (pts: number) => void;
  onChangeAnswerKey: (opt: PollOption) => void;
  onTogglePortalChatVotePickup: (enabled: boolean) => void;
  chatOpen: boolean;
  onToggleChat: () => void;
  lbOpen: boolean;
  onToggleLb: () => void;
}

export function FloatingPollControlOverlay({
  rect,
  onChangeRect,
  session,
  currentQuestionNo,
  remainingSecCeil,
  activeKeyOption,
  onStartPoll,
  onStopPoll,
  onPrevQuestion,
  onNextQuestion,
  onChangeTimer,
  onChangePoints,
  onChangeAnswerKey,
  onTogglePortalChatVotePickup,
  chatOpen,
  onToggleChat,
  lbOpen,
  onToggleLb,
}: FloatingPollControlOverlayProps) {
  const [editOpen, setEditOpen] = useState(false);
  const isPollOn = Boolean(session?.isPollActive);

  // Ensure height expands gently when inline Edit Poll editor is opened
  const effectiveRect: OverlayRect = editOpen
    ? { ...rect, height: Math.max(rect.height, 210) }
    : rect;

  return (
    <DraggableResizablePanel
      id="pollControl"
      rect={effectiveRect}
      onChangeRect={onChangeRect}
      title={`Poll Control · Q.${currentQuestionNo} ${isPollOn ? `(${remainingSecCeil}s)` : '(OFF)'}`}
      accentClass={isPollOn ? 'border-[#EF4444]' : 'border-[#F5B942]'}
      minWidth={280}
      minHeight={editOpen ? 190 : 88}
      zIndexClass="z-[940]"
      compactHeader
    >
      <div className="p-2 flex flex-col gap-2 h-full overflow-y-auto bg-[#131D31] pr-5">
        {/* Main Row: Poll ON/OFF + Prev/Next + 3 Crisp Side Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!isPollOn ? (
            <button
              type="button"
              onClick={onStartPoll}
              className="px-3 py-1.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Poll ON
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopPoll}
              className="px-3 py-1.5 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Poll OFF ({remainingSecCeil}s)
            </button>
          )}

          <div className="flex items-center gap-1 bg-[#0B1220] border border-[#253553] rounded-xl p-0.5 shrink-0">
            <button
              type="button"
              disabled={currentQuestionNo <= 1}
              onClick={onPrevQuestion}
              title="Previous Question"
              className="w-7 h-7 rounded-lg hover:bg-[#1A2740] flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-1.5 text-xs font-extrabold text-[#F5B942] tabular-nums">
              Q.{currentQuestionNo}
            </span>
            <button
              type="button"
              onClick={onNextQuestion}
              title="Next Question (Decoupled from PDF Slide)"
              className="w-7 h-7 rounded-lg hover:bg-[#1A2740] flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 3 Crisp Side Buttons */}
          <button
            type="button"
            onClick={() => setEditOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 border cursor-pointer shrink-0 ${
              editOpen
                ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                : 'bg-[#0B1220] border-[#253553] text-white'
            }`}
          >
            <Sliders className="w-3 h-3" />
            Edit Poll
          </button>

          <button
            type="button"
            onClick={onToggleLb}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 border cursor-pointer shrink-0 ${
              lbOpen
                ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                : 'bg-[#0B1220] border-[#253553] text-[#F5B942]'
            }`}
          >
            <Trophy className="w-3 h-3" />
            Leaderboard
          </button>

          <button
            type="button"
            onClick={onToggleChat}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 border cursor-pointer shrink-0 ${
              chatOpen
                ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B1220]'
                : 'bg-[#0B1220] border-[#253553] text-[#38BDF8]'
            }`}
          >
            <MessageSquareText className="w-3 h-3" />
            Chat
          </button>
        </div>

        {/* Inline Quick Editor for Timer, Points, A/B/C/D Key */}
        {editOpen && (
          <div className="bg-[#0B1220] border border-[#253553] rounded-xl p-2 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#F5B942]" />
                <select
                  value={session?.timerSeconds || 30}
                  onChange={(e) => onChangeTimer(Number(e.target.value))}
                  className="bg-[#131D31] border border-[#253553] rounded-lg px-1.5 py-1 text-[11px] font-bold"
                >
                  {[10, 15, 20, 30, 45, 60, 90].map((s) => (
                    <option key={s} value={s}>
                      {s}s
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-slate-400 font-bold">PTS:</span>
                <select
                  value={session?.pointsPerQuestion || 50}
                  onChange={(e) => onChangePoints(Number(e.target.value))}
                  className="bg-[#131D31] border border-[#253553] rounded-lg px-1.5 py-1 text-[11px] font-bold"
                >
                  {[10, 20, 25, 50, 100].map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-slate-400 font-bold">Key:</span>
                {(['A', 'B', 'C', 'D'] as PollOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => onChangeAnswerKey(opt)}
                    className={`w-6 h-6 rounded-lg font-extrabold cursor-pointer ${
                      activeKeyOption === opt
                        ? 'bg-[#10B981] text-[#0B1220]'
                        : 'bg-[#131D31] border border-[#253553] text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-300 cursor-pointer">
              <span>Also pick up A/B/C/D typed in Portal Chat</span>
              <input
                type="checkbox"
                checked={session?.portalChatVotePickup !== false}
                onChange={(e) => onTogglePortalChatVotePickup(e.target.checked)}
                className="accent-[#10B981] w-3.5 h-3.5"
              />
            </label>
          </div>
        )}
      </div>
    </DraggableResizablePanel>
  );
}

/* ===========================
   3A. ULTRA-COLORFUL ANIMATED POLL RESULTS GRAPH (BAR + DONUT + SOURCE SPLIT)
   =========================== */
const GRAPH_OPT_META: Record<
  PollOption,
  {
    gradBar: string;
    gradCard: string;
    stroke: string;
    glow: string;
    text: string;
    badge: string;
  }
> = {
  A: {
    gradBar: 'linear-gradient(180deg, #38BDF8 0%, #2563EB 58%, #1D4ED8 100%)',
    gradCard: 'linear-gradient(135deg, #0C254A 0%, #1E3A8A 100%)',
    stroke: '#38BDF8',
    glow: '0 0 18px rgba(56,189,248,0.55)',
    text: '#7DD3FC',
    badge: 'linear-gradient(90deg, #2563EB 0%, #38BDF8 100%)',
  },
  B: {
    gradBar: 'linear-gradient(180deg, #5EEAD4 0%, #10B981 55%, #0F766E 100%)',
    gradCard: 'linear-gradient(135deg, #06302B 0%, #0F766E 100%)',
    stroke: '#10B981',
    glow: '0 0 18px rgba(16,185,129,0.55)',
    text: '#6EE7B7',
    badge: 'linear-gradient(90deg, #059669 0%, #34D399 100%)',
  },
  C: {
    gradBar: 'linear-gradient(180deg, #FDE047 0%, #F59E0B 55%, #EA580C 100%)',
    gradCard: 'linear-gradient(135deg, #3A2208 0%, #9A3412 100%)',
    stroke: '#F59E0B',
    glow: '0 0 18px rgba(245,158,11,0.55)',
    text: '#FCD34D',
    badge: 'linear-gradient(90deg, #F59E0B 0%, #FB923C 100%)',
  },
  D: {
    gradBar: 'linear-gradient(180deg, #F472B6 0%, #A855F7 55%, #7C3AED 100%)',
    gradCard: 'linear-gradient(135deg, #2E1049 0%, #7E22CE 100%)',
    stroke: '#C084FC',
    glow: '0 0 18px rgba(192,132,252,0.55)',
    text: '#E879F9',
    badge: 'linear-gradient(90deg, #A855F7 0%, #EC4899 100%)',
  },
};

const CORRECT_GRAPH_META = {
  gradBar: 'linear-gradient(180deg, #BEF264 0%, #22C55E 50%, #15803D 100%)',
  gradCard: 'linear-gradient(135deg, #052E16 0%, #166534 100%)',
  stroke: '#4ADE80',
  glow: '0 0 22px rgba(74,222,128,0.72)',
  text: '#BEF264',
  badge: 'linear-gradient(90deg, #16A34A 0%, #4ADE80 55%, #A3E635 100%)',
};

interface PollResultsGraphProps {
  counts: PollCounts;
  correctOption?: string;
  compact?: boolean;
  defaultView?: 'bars' | 'donut';
}

export function PollResultsGraph({
  counts,
  correctOption = '',
  compact = false,
  defaultView = 'bars',
}: PollResultsGraphProps) {
  const [view, setView] = useState<'bars' | 'donut'>(defaultView);
  const total = Math.max(0, counts.total || counts.A + counts.B + counts.C + counts.D);
  const correctKey = correctOption.trim().toUpperCase();
  const webVotes = Math.max(0, counts.portal || 0);
  const ytVotes = Math.max(0, counts.ytChat || 0);
  const sourceTotal = Math.max(1, webVotes + ytVotes);
  const webPct = webVotes + ytVotes > 0 ? Math.round((webVotes / sourceTotal) * 100) : 50;
  const ytPct = webVotes + ytVotes > 0 ? 100 - webPct : 50;

  const opts: PollOption[] = ['A', 'B', 'C', 'D'];
  const maxPct = Math.max(
    1,
    ...opts.map((o) => (total > 0 ? Math.round(((counts[o] || 0) / total) * 100) : 0))
  );

  // SVG Donut ring geometry
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  let runningPct = 0;
  const segments = opts.map((opt) => {
    const cnt = counts[opt] || 0;
    const pct = total > 0 ? (cnt / total) * 100 : 0;
    const segLen = (pct / 100) * circumference;
    const offset = -((runningPct / 100) * circumference);
    runningPct += pct;
    const isCorrect = correctKey === opt;
    return {
      opt,
      cnt,
      pct: Math.round(pct),
      isCorrect,
      segLen,
      offset,
      meta: isCorrect ? CORRECT_GRAPH_META : GRAPH_OPT_META[opt],
    };
  });

  const barAreaHeight = compact ? 108 : 156;

  return (
    <div
      className={`rounded-2xl border border-[#22D3EE]/50 ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-3'
      } relative overflow-hidden`}
      style={{
        background:
          'radial-gradient(circle at 15% 10%, rgba(56,189,248,0.16), transparent 45%), radial-gradient(circle at 85% 90%, rgba(236,72,153,0.16), transparent 48%), #0A1426',
      }}
    >
      {/* Top View Switcher + Key Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-[#08111F] border border-[#1E3350] rounded-xl p-0.5">
          <button
            type="button"
            onClick={() => setView('bars')}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 cursor-pointer transition-all ${
              view === 'bars'
                ? 'text-white shadow-[0_0_12px_rgba(139,92,246,0.5)]'
                : 'text-[#94A3B8] hover:text-white'
            }`}
            style={
              view === 'bars'
                ? { background: 'linear-gradient(90deg, #2563EB 0%, #8B5CF6 55%, #EC4899 100%)' }
                : undefined
            }
          >
            <BarChart3 className="w-3 h-3" />
            Bar Graph
          </button>
          <button
            type="button"
            onClick={() => setView('donut')}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 cursor-pointer transition-all ${
              view === 'donut'
                ? 'text-[#08111F] shadow-[0_0_12px_rgba(34,211,238,0.5)]'
                : 'text-[#94A3B8] hover:text-white'
            }`}
            style={
              view === 'donut'
                ? { background: 'linear-gradient(90deg, #06B6D4 0%, #34D399 60%, #FACC15 100%)' }
                : undefined
            }
          >
            <PieChart className="w-3 h-3" />
            Donut
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[10px] font-black tabular-nums">
          <span className="px-2 py-0.5 rounded-full bg-[#1E1938] border border-[#A855F7]/60 text-[#FBBF24]">
            {total} Votes
          </span>
          {correctKey && (
            <span
              className="px-2 py-0.5 rounded-full text-[#052E16]"
              style={{ background: CORRECT_GRAPH_META.badge }}
            >
              ✓ Key {correctKey}
            </span>
          )}
        </div>
      </div>

      {view === 'bars' ? (
        /* ULTRA-COLORFUL VERTICAL NEON COLUMN GRAPH */
        <div className="relative pt-5 pb-1">
          {/* Dashed Gridlines */}
          <div
            className="relative w-full flex items-end justify-around gap-2 sm:gap-3 px-1 sm:px-3"
            style={{ height: `${barAreaHeight}px` }}
          >
            {[100, 75, 50, 25, 0].map((lvl) => (
              <div
                key={lvl}
                className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[#243B5E]/70 flex items-center"
                style={{ bottom: `${lvl}%` }}
              >
                <span className="text-[8px] font-bold text-[#64748B] -mt-3 bg-[#0A1426]/80 px-0.5 tabular-nums">
                  {lvl}%
                </span>
              </div>
            ))}

            {opts.map((opt) => {
              const cnt = counts[opt] || 0;
              const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
              const isCorrect = correctKey === opt;
              const meta = isCorrect ? CORRECT_GRAPH_META : GRAPH_OPT_META[opt];
              // Scale nicely so non-zero bars always pop vibrantly
              const visualHeight =
                total === 0 ? 10 : Math.max(pct === 0 ? 6 : 16, Math.round((pct / Math.max(maxPct, 50)) * 88));

              return (
                <div
                  key={opt}
                  className="relative z-10 flex-1 max-w-[82px] h-full flex flex-col items-center justify-end gap-1"
                >
                  {/* Floating Crown & Percentage Pill */}
                  <div className="flex flex-col items-center gap-0.5">
                    {isCorrect && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[8px] font-black text-[#052E16] shadow-lg inline-flex items-center gap-0.5 whitespace-nowrap"
                        style={{ background: CORRECT_GRAPH_META.badge }}
                      >
                        👑 ✓
                      </span>
                    )}
                    <span
                      className="px-1.5 py-0.5 rounded-lg text-[10px] font-black tabular-nums border whitespace-nowrap"
                      style={{
                        color: meta.text,
                        borderColor: meta.stroke,
                        background: 'rgba(8, 17, 31, 0.9)',
                        boxShadow: cnt > 0 ? meta.glow : undefined,
                      }}
                    >
                      {pct}%
                    </span>
                  </div>

                  {/* Glowing Gradient Bar Pillar */}
                  <div
                    className={`w-full max-w-[54px] rounded-t-2xl border-t-2 border-x transition-all duration-700 ease-out relative overflow-hidden ${
                      isCorrect ? 'animate-pulse' : ''
                    }`}
                    style={{
                      height: `${visualHeight}%`,
                      background: meta.gradBar,
                      borderColor: isCorrect ? '#ECFCCB' : 'rgba(255,255,255,0.45)',
                      boxShadow: cnt > 0 || isCorrect ? meta.glow : 'none',
                      opacity: total === 0 && !isCorrect ? 0.45 : 1,
                    }}
                  >
                    {/* Specular Gloss Highlight */}
                    <div
                      className="absolute inset-y-0 left-1 w-2 rounded-full pointer-events-none"
                      style={{
                        background: 'linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 85%)',
                      }}
                    />
                    {/* Vote Count inside taller bars */}
                    {visualHeight >= 30 && (
                      <span className="absolute bottom-1.5 left-0 right-0 text-center text-[10px] font-black text-white drop-shadow tabular-nums">
                        {cnt}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Glowing Pedestal Labels A / B / C / D */}
          <div className="mt-1.5 flex items-center justify-around gap-2 sm:gap-3 px-1 sm:px-3 border-t-2 border-[#22D3EE]/40 pt-1.5">
            {opts.map((opt) => {
              const cnt = counts[opt] || 0;
              const isCorrect = correctKey === opt;
              const meta = isCorrect ? CORRECT_GRAPH_META : GRAPH_OPT_META[opt];
              return (
                <div key={opt} className="flex-1 max-w-[82px] flex flex-col items-center gap-0.5">
                  <span
                    className="w-full max-w-[54px] py-0.5 rounded-lg text-center text-[11px] font-black text-white shadow-md"
                    style={{
                      background: meta.badge,
                      boxShadow: isCorrect ? CORRECT_GRAPH_META.glow : undefined,
                      color: isCorrect ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {isCorrect ? `✓ ${opt}` : opt}
                  </span>
                  <span className="text-[9px] font-bold text-[#94A3B8] tabular-nums">
                    {cnt} {cnt === 1 ? 'vote' : 'votes'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ULTRA-COLORFUL GLOWING SVG DONUT RING + HORIZONTAL BARS */
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center py-1">
          <div className="sm:col-span-5 flex items-center justify-center relative">
            <svg viewBox="0 0 140 140" className={compact ? 'w-28 h-28' : 'w-36 h-36'}>
              {/* Background ring */}
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="#1E293B"
                strokeWidth="18"
              />
              {/* Colored segments */}
              {total > 0 ? (
                segments.map(
                  (seg) =>
                    seg.cnt > 0 && (
                      <circle
                        key={seg.opt}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke={seg.meta.stroke}
                        strokeWidth={seg.isCorrect ? '20' : '17'}
                        strokeDasharray={`${seg.segLen} ${circumference}`}
                        strokeDashoffset={seg.offset}
                        transform="rotate(-90 70 70)"
                        className="transition-all duration-700"
                        style={{ filter: `drop-shadow(0 0 6px ${seg.meta.stroke})` }}
                      />
                    )
                )
              ) : (
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="url(#pkEmptyRing)"
                  strokeWidth="12"
                  strokeDasharray="16 10"
                  opacity="0.7"
                />
              )}
              <defs>
                <linearGradient id="pkEmptyRing" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="33%" stopColor="#10B981" />
                  <stop offset="66%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#EC4899" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-black text-white tabular-nums leading-none">{total}</span>
              <span className="text-[9px] font-bold text-[#94A3B8] uppercase tracking-wider mt-0.5">
                {total === 1 ? 'Vote' : 'Votes'}
              </span>
            </div>
          </div>

          <div className="sm:col-span-7 space-y-1.5">
            {segments.map((seg) => (
              <div
                key={seg.opt}
                className={`rounded-xl border px-2.5 py-1.5 space-y-1 ${
                  seg.isCorrect ? 'border-[#4ADE80]' : 'border-white/10'
                }`}
                style={{
                  background: seg.meta.gradCard,
                  boxShadow: seg.isCorrect ? CORRECT_GRAPH_META.glow : undefined,
                }}
              >
                <div className="flex items-center justify-between text-[11px] font-black tabular-nums">
                  <span
                    className="px-1.5 py-0.5 rounded-md text-[10px]"
                    style={{
                      background: seg.meta.badge,
                      color: seg.isCorrect ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {seg.isCorrect ? `👑 ✓ ${seg.opt}` : seg.opt}
                  </span>
                  <span className="text-white">
                    {seg.cnt} ({seg.pct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#08111F]/70 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${seg.pct}%`, background: seg.meta.badge }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Source Split Meter: Web Portal vs YouTube Live Chat */}
      <div className="space-y-1 pt-0.5">
        <div className="flex items-center justify-between text-[10px] font-extrabold tabular-nums">
          <span className="text-[#34D399]">🌐 Web Portal: {webVotes}</span>
          <span className="text-[#FB7185]">📺 YT Chat: {ytVotes}</span>
        </div>
        <div className="w-full h-2 rounded-full bg-[#08111F] overflow-hidden flex border border-[#1E3350]">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${webPct}%`,
              background: 'linear-gradient(90deg, #06B6D4 0%, #10B981 100%)',
            }}
          />
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${ytPct}%`,
              background: 'linear-gradient(90deg, #F97316 0%, #EF4444 100%)',
            }}
          />
        </div>
      </div>
    </div>
  );
}

/* ===========================
   3B. COMBINED FLOATING POLL RESULT + FASTEST FINGER OVERLAY
   =========================== */
interface FloatingPollResultOverlayProps {
  rect: OverlayRect;
  onChangeRect: (r: OverlayRect) => void;
  onClose: () => void;
  questionNo: number;
  revealedCorrect: string;
  counts: PollCounts;
  fastestResponders: FastestResponder[];
}

export function FloatingPollResultOverlay({
  rect,
  onChangeRect,
  onClose,
  questionNo,
  revealedCorrect,
  counts,
  fastestResponders,
}: FloatingPollResultOverlayProps) {
  const correctKey = revealedCorrect.trim().toUpperCase();

  return (
    <DraggableResizablePanel
      id="result"
      rect={rect}
      onChangeRect={onChangeRect}
      title={`Q.${questionNo} Poll Result Graph & Fastest`}
      accentClass="border-[#10B981]"
      minWidth={260}
      minHeight={260}
      zIndexClass="z-[950]"
      onClose={onClose}
    >
      <div className="h-[2px] w-full cyber-rainbow-strip shrink-0" />
      <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#091122]">
        <PollResultsGraph counts={counts} correctOption={correctKey} />

        {/* Shimmering Fastest Finger First Section */}
        <div
          className="rounded-2xl border border-[#F59E0B]/60 p-2.5 space-y-2"
          style={{ background: 'linear-gradient(90deg, #1E1938 0%, #0E2936 100%)' }}
        >
          <p className="text-[11px] font-extrabold text-[#FBBF24] flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#FBBF24]" />
            Fastest Finger First (Q.{questionNo})
          </p>
          {fastestResponders.length === 0 ? (
            <p className="text-[11px] text-[#94A3B8]">No responses recorded for this question yet.</p>
          ) : (
            <div className="space-y-1.5">
              {fastestResponders
                .filter((f) => !correctKey || f.option.toUpperCase() === correctKey)
                .slice(0, 8)
                .map((f, idx) => (
                  <div
                    key={`${f.name}_${idx}`}
                    className="flex items-center justify-between gap-2 bg-[#091122]/85 border border-[#1E3350] rounded-xl px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-md font-black text-[10px] flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? 'bg-[#F59E0B] text-[#08111F]'
                            : idx === 1
                              ? 'bg-[#38BDF8] text-[#08111F]'
                              : idx === 2
                                ? 'bg-[#FB923C] text-[#08111F]'
                                : 'bg-[#132238] text-[#CBD5E1]'
                        }`}
                      >
                        {idx === 0 ? '👑' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                      </span>
                      <span className="font-bold truncate text-white">{f.name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold shrink-0 ${
                          f.source === 'yt_chat'
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-[#064E3B] border border-[#10B981] text-[#34D399]'
                        }`}
                      >
                        {f.source === 'yt_chat' ? 'YT' : 'Web'}
                      </span>
                    </div>
                    <span className="font-black text-[#4ADE80] tabular-nums shrink-0">
                      {formatSeconds(f.responseMs)}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </DraggableResizablePanel>
  );
}

/* ===========================
   4. FLOATING LEADERBOARD OVERLAY
   =========================== */
interface FloatingLeaderboardOverlayProps {
  rect: OverlayRect;
  onChangeRect: (r: OverlayRect) => void;
  onClose: () => void;
  leaderboard: LeaderboardEntry[];
}

export function FloatingLeaderboardOverlay({
  rect,
  onChangeRect,
  onClose,
  leaderboard,
}: FloatingLeaderboardOverlayProps) {
  return (
    <DraggableResizablePanel
      id="leaderboard"
      rect={rect}
      onChangeRect={onChangeRect}
      title={`Live Leaderboard (${leaderboard.length})`}
      accentClass="border-[#F59E0B]"
      minWidth={250}
      minHeight={200}
      zIndexClass="z-[950]"
      onClose={onClose}
    >
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 bg-[#08111F]">
        {leaderboard.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1.5">
            <Trophy className="w-6 h-6 text-[#F5B942]" />
            <p className="text-xs font-bold text-slate-300">No rankings yet.</p>
          </div>
        ) : (
          leaderboard.slice(0, 15).map((entry, idx) => (
            <div
              key={entry.userId}
              className="flex items-center justify-between gap-2 rounded-xl bg-[#131D31] border border-[#253553] px-2.5 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-6 h-6 rounded-lg font-extrabold text-[10px] flex items-center justify-center shrink-0 ${
                    idx === 0
                      ? 'bg-[#F5B942] text-[#0B1220]'
                      : idx === 1
                        ? 'bg-slate-300 text-[#0B1220]'
                        : idx === 2
                          ? 'bg-amber-700 text-white'
                          : 'bg-[#0B1220] text-slate-300'
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-bold truncate">{entry.displayName}</p>
                  <p className="text-[10px] text-slate-400">
                    {entry.source === 'yt_chat' ? 'YT' : entry.source === 'mixed' ? 'Web+YT' : 'Web'} ·{' '}
                    {formatSeconds(entry.avgResponseMs)}
                  </p>
                </div>
              </div>
              <span className="font-extrabold text-[#F5B942] tabular-nums shrink-0">
                {entry.totalPoints}
              </span>
            </div>
          ))
        )}
      </div>
    </DraggableResizablePanel>
  );
}

/* ===========================
   5. QUICK MINI TIMER / STOPWATCH (Non-Poll Classroom Thinking Time)
   =========================== */
interface FloatingMiniTimerProps {
  rect: OverlayRect;
  onChangeRect: (r: OverlayRect) => void;
  onClose: () => void;
}

export function FloatingMiniTimer({ rect, onChangeRect, onClose }: FloatingMiniTimerProps) {
  const [running, setRunning] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');

  return (
    <DraggableResizablePanel
      id="miniTimer"
      rect={rect}
      onChangeRect={onChangeRect}
      title="Thinking Timer"
      accentClass="border-[#10B981]"
      minWidth={170}
      minHeight={102}
      zIndexClass="z-[940]"
      onClose={onClose}
      compactHeader
    >
      <div className="flex-1 flex flex-col items-center justify-center gap-2 p-2 bg-[#0B1220]">
        <div className="flex items-center gap-1.5 text-2xl font-black font-mono text-[#F5B942] tabular-nums">
          <Timer className="w-5 h-5 text-[#10B981]" />
          {mins}:{secs}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className={`px-3 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
              running ? 'bg-[#EF4444] text-white' : 'bg-[#10B981] text-[#0B1220]'
            }`}
          >
            {running ? 'Pause' : 'Start'}
          </button>
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setSeconds(0);
            }}
            className="px-2.5 py-1 rounded-lg bg-[#131D31] border border-[#253553] text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
      </div>
    </DraggableResizablePanel>
  );
}
