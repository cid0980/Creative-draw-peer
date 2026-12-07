import { createSignal, Show } from 'solid-js';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Sun,
  X,
} from 'lucide-solid';
import { buildInviteShareLink, sanitizeRoomId } from '../utils/room';
import type { NetworkHealth } from '../types';

interface TopHeaderProps {
  roomId: () => string;
  onChangeRoomId: (nextRoomId: string) => void;
  networkHealth: () => NetworkHealth;
  rttMs: () => number | null;
  peerCount: () => number;
  pageIndex: () => number;
  totalPages: () => number;
  zoom: () => number;
  onPrevPage: () => void;
  onNextPage: () => void;
  onAddPage: () => void;
  onResetZoom: () => void;
  theme: () => 'light' | 'dark';
  onToggleTheme: () => void;
  canInstallPwa: () => boolean;
  onInstallPwa: () => void;
}

export function TopHeader(props: TopHeaderProps) {
  const [copied, setCopied] = createSignal(false);
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  const [roomInput, setRoomInput] = createSignal('');
  const [isFullscreen, setIsFullscreen] = createSignal(false);

  let copyResetTimer: number | null = null;

  const statusMeta = () => {
    const state = props.networkHealth();
    switch (state) {
      case 'connected':
        return {
          label: 'Connected',
          shortLabel: 'Live',
          dotColor: '#10B981',
          pulse: false,
        };
      case 'weak':
        return {
          label: 'Weak Signal',
          shortLabel: 'Weak',
          dotColor: '#F59E0B',
          pulse: false,
        };
      case 'reconnecting':
        return {
          label: 'Reconnecting',
          shortLabel: 'Sync',
          dotColor: '#F43F5E',
          pulse: true,
        };
      case 'offline':
      default:
        return {
          label: 'Offline',
          shortLabel: 'Solo',
          dotColor: '#71717A',
          pulse: false,
        };
    }
  };

  const handleCopyInviteLink = async () => {
    const shareUrl = buildInviteShareLink(props.roomId());
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const el = document.createElement('textarea');
      el.value = shareUrl;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }

    setCopied(true);
    if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
    copyResetTimer = window.setTimeout(() => setCopied(false), 1500);
  };

  const handleNativeShare = async () => {
    const shareUrl = buildInviteShareLink(props.roomId());
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Tactile Studio Whiteboard Room',
          text: `Join my live whiteboard room (${props.roomId()}):`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    handleCopyInviteLink();
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen({
          navigationUI: 'hide',
        });
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore if browser blocks fullscreen API
    }
  };

  const openSettings = () => {
    setRoomInput(props.roomId());
    setSettingsOpen((prev) => !prev);
  };

  const handleApplyRoomId = (e: Event) => {
    e.preventDefault();
    const cleaned = sanitizeRoomId(roomInput());
    if (!cleaned) return;
    props.onChangeRoomId(cleaned);
    setSettingsOpen(false);
  };

  const handleGenerateRandomRoom = () => {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    let id = '';
    for (let i = 0; i < 10; i++) {
      id += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    setRoomInput(id);
    props.onChangeRoomId(id);
    setSettingsOpen(false);
  };

  const zoomPercent = () => Math.round(props.zoom() * 100);

  return (
    <>
      {/* Responsive Non-Overlapping Top Spatial Bar */}
      <header
        class="pointer-events-none fixed top-0 right-0 left-0 z-30 flex items-center justify-between gap-2 px-2.5 pt-2.5 sm:px-3 sm:pt-3"
        style={{ 'padding-top': 'max(10px, env(safe-area-inset-top, 10px))' }}
      >
        {/* Left Island: Connection Health + Room ID + Copy + Settings */}
        <div
          class="studio-island pointer-events-auto flex min-w-0 shrink items-center gap-1.5 rounded-xl px-2.5 py-1 sm:gap-2 sm:px-3"
          style={{ 'min-height': '40px', 'max-width': '52vw' }}
        >
          <span
            class={statusMeta().pulse ? 'status-pulse-rose' : ''}
            style={{
              width: '8px',
              height: '8px',
              'border-radius': '9999px',
              'background-color': statusMeta().dotColor,
              display: 'inline-block',
              'flex-shrink': '0',
            }}
            aria-hidden="true"
          />
          <span class="hidden sm:inline whitespace-nowrap text-[12px] font-medium">
            {statusMeta().label}
          </span>
          <span class="inline sm:hidden whitespace-nowrap text-[11px] font-medium">
            {statusMeta().shortLabel}
          </span>

          <Show when={props.rttMs() !== null && props.networkHealth() !== 'offline'}>
            <span
              class="studio-mono hidden md:inline text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {props.rttMs()}ms
            </span>
          </Show>

          <div class="studio-divider" />

          <button
            type="button"
            class="studio-mono min-w-0 truncate text-left text-[11px] sm:text-[12px] font-medium cursor-pointer bg-transparent border-0 p-0"
            style={{ color: 'var(--text-primary)', 'max-width': '92px' }}
            onClick={openSettings}
            title="Tap to change Room ID or open Room Settings"
          >
            {props.roomId()}
          </button>

          <button
            type="button"
            class="studio-btn h-7 w-7"
            onClick={handleCopyInviteLink}
            title={copied() ? 'Invite link copied' : 'Copy one-time room invite link'}
            aria-label="Copy room invite link"
          >
            <Show
              when={copied()}
              fallback={<Copy size={14} strokeWidth={1.75} />}
            >
              <Check size={14} strokeWidth={1.75} style={{ color: '#10B981' }} />
            </Show>
          </button>

          <button
            type="button"
            class="studio-btn h-7 w-7"
            data-active={settingsOpen()}
            onClick={openSettings}
            title="Room Settings and Install App"
            aria-label="Room Settings"
          >
            <Settings size={14} strokeWidth={1.75} />
          </button>
        </div>

        {/* Right Island: Pages + Fullscreen + Theme + Quick Install */}
        <div
          class="studio-island pointer-events-auto flex shrink-0 items-center gap-0.5 sm:gap-1 rounded-xl px-1.5 py-1 sm:px-2"
          style={{ 'min-height': '40px' }}
        >
          <Show when={props.canInstallPwa()}>
            <button
              type="button"
              class="studio-btn h-7 gap-1 px-2 text-[11px] font-semibold"
              style={{ color: 'var(--accent-local)' }}
              onClick={props.onInstallPwa}
              title="Install Studio as Fullscreen App"
              aria-label="Install App"
            >
              <Download size={14} strokeWidth={1.75} />
              <span class="hidden md:inline">Install</span>
            </button>
            <div class="studio-divider mx-0.5" />
          </Show>

          <button
            type="button"
            class="studio-btn h-7 w-7"
            disabled={props.pageIndex() <= 0}
            onClick={props.onPrevPage}
            title="Previous page"
            aria-label="Previous page"
          >
            <ChevronLeft size={15} strokeWidth={1.75} />
          </button>

          <span class="studio-mono px-1 text-[11px] sm:text-[12px] font-medium whitespace-nowrap">
            <span class="hidden sm:inline">Page </span>
            {props.pageIndex() + 1}/{props.totalPages()}
          </span>

          <button
            type="button"
            class="studio-btn h-7 w-7"
            disabled={props.pageIndex() >= props.totalPages() - 1}
            onClick={props.onNextPage}
            title="Next page"
            aria-label="Next page"
          >
            <ChevronRight size={15} strokeWidth={1.75} />
          </button>

          <button
            type="button"
            class="studio-btn h-7 w-7"
            onClick={props.onAddPage}
            title="New infinite page"
            aria-label="New infinite page"
          >
            <Plus size={15} strokeWidth={1.75} />
          </button>

          <div class="studio-divider mx-0.5 hidden md:block" />

          <button
            type="button"
            class="studio-btn studio-mono hidden md:inline-flex h-7 px-1.5 text-[11px]"
            onClick={props.onResetZoom}
            title="Reset zoom to 100%"
          >
            {zoomPercent()}%
          </button>

          <div class="studio-divider mx-0.5" />

          <button
            type="button"
            class="studio-btn h-7 w-7"
            onClick={handleToggleFullscreen}
            title={
              isFullscreen()
                ? 'Exit fullscreen'
                : 'Fullscreen mode (hides Android bottom bar)'
            }
            aria-label="Toggle fullscreen"
          >
            <Show
              when={isFullscreen()}
              fallback={<Maximize2 size={14} strokeWidth={1.75} />}
            >
              <Minimize2 size={14} strokeWidth={1.75} />
            </Show>
          </button>

          <button
            type="button"
            class="studio-btn h-7 w-7"
            onClick={props.onToggleTheme}
            title="Toggle light or dark theme"
            aria-label="Toggle theme"
          >
            <Show
              when={props.theme() === 'dark'}
              fallback={<Moon size={14} strokeWidth={1.75} />}
            >
              <Sun size={14} strokeWidth={1.75} />
            </Show>
          </button>
        </div>
      </header>

      {/* Room Pairing, Share Link & PWA Install Settings Modal/Popover */}
      <Show when={settingsOpen()}>
        <div
          class="fixed inset-0 z-40 flex items-start justify-start bg-black/20 p-3 pt-14"
          onPointerDown={() => setSettingsOpen(false)}
        >
          <div
            class="studio-island w-full max-w-sm rounded-2xl p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div class="mb-3 flex items-center justify-between">
              <span class="text-[13px] font-semibold">
                Room Pairing & Studio Settings
              </span>
              <button
                type="button"
                class="studio-btn h-7 w-7"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
              >
                <X size={15} strokeWidth={1.75} />
              </button>
            </div>

            {/* One-Time Persistent Invite Link */}
            <div class="mb-3.5">
              <div
                class="mb-1.5 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                One-Time Share Link (auto-reconnects forever on Web & PWA)
              </div>
              <div class="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={buildInviteShareLink(props.roomId())}
                  class="studio-input min-w-0 flex-1 text-[11px]"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  type="button"
                  class="studio-btn h-8 gap-1.5 px-2.5 text-[11px] font-semibold"
                  style={{
                    'background-color': 'var(--bg-control-active)',
                    color: 'var(--accent-local)',
                  }}
                  onClick={handleNativeShare}
                >
                  <Share2 size={13} strokeWidth={1.75} />
                  <span>Share</span>
                </button>
              </div>
            </div>

            {/* Change / Join Room ID */}
            <form onSubmit={handleApplyRoomId} class="mb-3.5">
              <div
                class="mb-1.5 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                Switch Room ID (or paste friend's invite link)
              </div>
              <div class="flex items-center gap-1.5">
                <input
                  type="text"
                  value={roomInput()}
                  onInput={(e) => setRoomInput(e.currentTarget.value)}
                  placeholder="Enter Room ID or URL"
                  class="studio-input min-w-0 flex-1"
                />
                <button
                  type="submit"
                  class="studio-btn h-8 px-3 text-[12px] font-semibold"
                  style={{
                    'background-color': 'var(--accent-local)',
                    color: '#FFFFFF',
                  }}
                >
                  Join
                </button>
                <button
                  type="button"
                  class="studio-btn h-8 w-8"
                  onClick={handleGenerateRandomRoom}
                  title="Generate new random room"
                  aria-label="Generate new random room"
                >
                  <RefreshCw size={14} strokeWidth={1.75} />
                </button>
              </div>
            </form>

            {/* Fullscreen & Install PWA Controls */}
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                class="studio-btn h-8 gap-1.5 px-2.5 text-[12px]"
                style={{ border: 'var(--border-hairline)' }}
                onClick={() => {
                  handleToggleFullscreen();
                  setSettingsOpen(false);
                }}
              >
                <Maximize2 size={13} strokeWidth={1.75} />
                <span>Hide System Bars (Fullscreen)</span>
              </button>

              <Show when={props.canInstallPwa()}>
                <button
                  type="button"
                  class="studio-btn h-8 gap-1.5 px-3 text-[12px] font-semibold"
                  style={{
                    'background-color': 'var(--accent-local)',
                    color: '#FFFFFF',
                  }}
                  onClick={() => {
                    props.onInstallPwa();
                    setSettingsOpen(false);
                  }}
                >
                  <Download size={13} strokeWidth={1.75} />
                  <span>Install App</span>
                </button>
              </Show>
            </div>
          </div>
        </div>
      </Show>
    </>
  );
}
