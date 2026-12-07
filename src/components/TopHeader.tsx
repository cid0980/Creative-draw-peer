import { createSignal, For, Show } from 'solid-js';
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  RotateCw,
  Settings,
  Share2,
  Sun,
  X,
} from 'lucide-solid';
import { buildInviteShareLink, sanitizeRoomId } from '../utils/room';
import type {
  ConnectionDiagnosticsResult,
  NetworkHealth,
  RelayHealthDetail,
} from '../types';

interface TopHeaderProps {
  roomId: () => string;
  onChangeRoomId: (nextRoomId: string) => void;
  networkHealth: () => NetworkHealth;
  rttMs: () => number | null;
  peerCount: () => number;
  openRelayCount: () => number;
  relayDetails: () => RelayHealthDetail[];
  onForceReconnect: () => void;
  onRunDiagnostics: () => Promise<ConnectionDiagnosticsResult>;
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

  const [testingConn, setTestingConn] = createSignal(false);
  const [diagResult, setDiagResult] =
    createSignal<ConnectionDiagnosticsResult | null>(null);
  const [reconnectingSpin, setReconnectingSpin] = createSignal(false);

  let copyResetTimer: number | null = null;

  const statusMeta = () => {
    const state = props.networkHealth();
    switch (state) {
      case 'connected':
        return {
          label: 'Connected',
          shortLabel: 'Live',
          dotColor: '#10B981', // Emerald
          pulse: false,
        };
      case 'weak':
        return {
          label: 'Weak Signal',
          shortLabel: 'Weak',
          dotColor: '#F59E0B', // Amber
          pulse: false,
        };
      case 'waiting':
        return {
          label: 'Ready (1/2)',
          shortLabel: 'Ready',
          dotColor: '#3B82F6', // Blue: Online on relays, waiting for peer to join
          pulse: false,
        };
      case 'reconnecting':
        return {
          label: 'Reconnecting',
          shortLabel: 'Sync',
          dotColor: '#F43F5E', // Rose
          pulse: true,
        };
      case 'offline':
      default:
        return {
          label: 'Offline',
          shortLabel: 'Offline',
          dotColor: '#71717A', // Zinc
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

  const handleQuickReconnect = () => {
    setReconnectingSpin(true);
    props.onForceReconnect();
    window.setTimeout(() => setReconnectingSpin(false), 1200);
  };

  const handleRunTestConnection = async () => {
    if (testingConn()) return;
    setTestingConn(true);
    try {
      const res = await props.onRunDiagnostics();
      setDiagResult(res);
    } finally {
      setTestingConn(false);
    }
  };

  const handleHardReloadApp = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update()));
      }
    } catch {
      // Ignore
    }
    window.location.reload();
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
      // Ignore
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
    setDiagResult(null);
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
    setDiagResult(null);
    setSettingsOpen(false);
  };

  const zoomPercent = () => Math.round(props.zoom() * 100);

  return (
    <>
      {/* Responsive Non-Overlapping Top Spatial Bar */}
      <header
        class="pointer-events-none fixed top-0 right-0 left-0 z-30 flex items-center justify-between gap-1.5 px-2 pt-2 sm:gap-2 sm:px-3 sm:pt-3"
        style={{ 'padding-top': 'max(10px, env(safe-area-inset-top, 10px))' }}
      >
        {/* Left Island: Status + Refresh/Reconnect + Room ID + Copy + Settings */}
        <div
          class="studio-island pointer-events-auto flex min-w-0 shrink items-center gap-1 rounded-xl px-2 py-1 sm:gap-1.5 sm:px-2.5"
          style={{ 'min-height': '40px', 'max-width': '55vw' }}
        >
          <button
            type="button"
            class="flex items-center gap-1.5 bg-transparent border-0 p-0.5 cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
            onClick={openSettings}
            title="Tap to inspect connection status and test network"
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
          </button>

          <Show when={props.rttMs() !== null && props.peerCount() > 0}>
            <span
              class="studio-mono hidden md:inline text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {props.rttMs()}ms
            </span>
          </Show>

          {/* Instant One-Tap Reconnect / Refresh Signal Button */}
          <button
            type="button"
            class="studio-btn h-6 w-6 sm:h-7 sm:w-7"
            onClick={handleQuickReconnect}
            title="Reconnect P2P room and refresh peer signal"
            aria-label="Reconnect P2P room"
          >
            <RefreshCw
              size={13}
              strokeWidth={1.75}
              style={{
                transform:
                  reconnectingSpin() || props.networkHealth() === 'reconnecting'
                    ? 'rotate(360deg)'
                    : 'none',
                transition: 'transform 700ms ease',
              }}
            />
          </button>

          <div class="studio-divider" />

          <button
            type="button"
            class="studio-mono min-w-0 truncate text-left text-[11px] sm:text-[12px] font-medium cursor-pointer bg-transparent border-0 p-0"
            style={{ color: 'var(--text-primary)', 'max-width': '76px' }}
            onClick={openSettings}
            title="Tap to open Room Settings and Connectivity Test"
          >
            {props.roomId()}
          </button>

          <button
            type="button"
            class="studio-btn h-6 w-6 sm:h-7 sm:w-7"
            onClick={handleCopyInviteLink}
            title={copied() ? 'Invite link copied' : 'Copy room invite link'}
            aria-label="Copy room invite link"
          >
            <Show
              when={copied()}
              fallback={<Copy size={13} strokeWidth={1.75} />}
            >
              <Check size={13} strokeWidth={1.75} style={{ color: '#10B981' }} />
            </Show>
          </button>

          <button
            type="button"
            class="studio-btn h-6 w-6 sm:h-7 sm:w-7"
            data-active={settingsOpen()}
            onClick={openSettings}
            title="Settings, Test Connection and Reconnect Options"
            aria-label="Room Settings"
          >
            <Settings size={14} strokeWidth={1.75} />
          </button>
        </div>

        {/* Right Island: Pages + Fullscreen + Theme + Install */}
        <div
          class="studio-island pointer-events-auto flex shrink-0 items-center gap-0.5 sm:gap-1 rounded-xl px-1.5 py-1 sm:px-2"
          style={{ 'min-height': '40px' }}
        >
          <Show when={props.canInstallPwa()}>
            <button
              type="button"
              class="studio-btn h-7 gap-1 px-1.5 sm:px-2 text-[11px] font-semibold"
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
            class="studio-btn h-7 w-6 sm:w-7"
            disabled={props.pageIndex() <= 0}
            onClick={props.onPrevPage}
            title="Previous page"
            aria-label="Previous page"
          >
            <ChevronLeft size={15} strokeWidth={1.75} />
          </button>

          <span class="studio-mono px-0.5 sm:px-1 text-[11px] sm:text-[12px] font-medium whitespace-nowrap">
            <span class="hidden sm:inline">Page </span>
            {props.pageIndex() + 1}/{props.totalPages()}
          </span>

          <button
            type="button"
            class="studio-btn h-7 w-6 sm:w-7"
            disabled={props.pageIndex() >= props.totalPages() - 1}
            onClick={props.onNextPage}
            title="Next page"
            aria-label="Next page"
          >
            <ChevronRight size={15} strokeWidth={1.75} />
          </button>

          <button
            type="button"
            class="studio-btn h-7 w-6 sm:w-7"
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
            class="studio-btn h-7 w-6 sm:w-7"
            onClick={handleToggleFullscreen}
            title="Fullscreen mode (hides Android bottom bar)"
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
            class="studio-btn h-7 w-6 sm:w-7"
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

      {/* Settings, Connectivity Test & Reconnect Control Center */}
      <Show when={settingsOpen()}>
        <div
          class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 backdrop-blur-[2px] px-3 pt-14 pb-24"
          onPointerDown={() => setSettingsOpen(false)}
        >
          <div
            class="studio-modal w-full max-w-[380px] rounded-2xl p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div class="mb-3 flex items-center justify-between gap-2">
              <span class="text-[13px] font-semibold">
                Connection, Room & App Controls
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

            {/* Live Connection Status & Reconnect / Diagnostics Section */}
            <div
              class="mb-3.5 rounded-xl p-3"
              style={{
                'background-color': 'var(--bg-canvas)',
                border: 'var(--border-hairline)',
              }}
            >
              <div class="mb-1.5 flex items-center gap-2">
                <Radio
                  size={14}
                  strokeWidth={1.75}
                  class="shrink-0"
                  style={{ color: statusMeta().dotColor }}
                />
                <span class="text-[12px] font-semibold">
                  {props.peerCount() > 0
                    ? `Peer Connected (${props.rttMs() ?? '--'} ms)`
                    : props.openRelayCount() > 0
                    ? `Signaling Ready (${props.openRelayCount()} relays open)`
                    : 'No Signaling Relays Connected'}
                </span>
              </div>

              <div
                class="mb-3 text-[11px] leading-relaxed"
                style={{ color: 'var(--text-muted)' }}
              >
                {props.peerCount() > 0
                  ? 'Direct WebRTC P2P data channel is active and syncing live.'
                  : props.openRelayCount() > 0
                  ? 'Your device is online and listening on room #' +
                    props.roomId() +
                    '. Waiting for another person to open the same room link.'
                  : 'Tap Reconnect Room or Test Connection to establish relay links.'}
              </div>

              {/* Action Buttons: Clean 2-row grid so text NEVER wraps or overflows */}
              <div class="flex flex-col gap-2">
                <button
                  type="button"
                  class="studio-btn min-h-[36px] w-full gap-2 rounded-lg px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap"
                  style={{
                    'background-color': 'var(--accent-local)',
                    color: '#FFFFFF',
                  }}
                  disabled={testingConn()}
                  onClick={handleRunTestConnection}
                >
                  <Activity size={14} strokeWidth={1.75} class="shrink-0" />
                  <span>
                    {testingConn() ? 'Testing Connection...' : 'Test Connection'}
                  </span>
                </button>

                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="studio-btn min-h-[36px] w-full gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap"
                    style={{ border: 'var(--border-hairline)' }}
                    onClick={handleQuickReconnect}
                  >
                    <RefreshCw size={13} strokeWidth={1.75} class="shrink-0" />
                    <span>Reconnect Room</span>
                  </button>

                  <button
                    type="button"
                    class="studio-btn min-h-[36px] w-full gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap"
                    style={{ border: 'var(--border-hairline)' }}
                    onClick={handleHardReloadApp}
                    title="Update PWA Service Worker and reload page"
                  >
                    <RotateCw size={13} strokeWidth={1.75} class="shrink-0" />
                    <span>Refresh App</span>
                  </button>
                </div>
              </div>

              {/* Detailed Test Connection Diagnostic Report */}
              <Show when={diagResult()}>
                {(res) => (
                  <div
                    class="mt-3 flex flex-col gap-2 border-t pt-2.5 text-[11px]"
                    style={{ 'border-color': 'var(--divider-color)' }}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="shrink-0">Internet Status</span>
                      <span class="studio-mono flex shrink-0 items-center gap-1 font-semibold whitespace-nowrap">
                        <Show
                          when={res().online}
                          fallback={
                            <>
                              <CircleX
                                size={12}
                                strokeWidth={1.75}
                                style={{ color: '#F43F5E' }}
                              />
                              <span>Offline</span>
                            </>
                          }
                        >
                          <CircleCheck
                            size={12}
                            strokeWidth={1.75}
                            style={{ color: '#10B981' }}
                          />
                          <span>Online</span>
                        </Show>
                      </span>
                    </div>

                    <div class="flex items-center justify-between gap-2">
                      <span class="min-w-0 truncate">WebRTC STUN Traversal</span>
                      <span class="studio-mono flex shrink-0 items-center gap-1 font-semibold whitespace-nowrap">
                        <Show
                          when={res().stunCandidateOk}
                          fallback={
                            <>
                              <CircleX
                                size={12}
                                strokeWidth={1.75}
                                style={{ color: '#F59E0B' }}
                              />
                              <span>Restricted</span>
                            </>
                          }
                        >
                          <CircleCheck
                            size={12}
                            strokeWidth={1.75}
                            style={{ color: '#10B981' }}
                          />
                          <span>
                            OK ({res().stunLatencyMs ?? '--'}ms)
                          </span>
                        </Show>
                      </span>
                    </div>

                    <For each={res().relays}>
                      {(r) => (
                        <div class="flex items-center justify-between gap-2">
                          <span class="capitalize shrink-0">{r.strategy} Relays</span>
                          <span class="studio-mono shrink-0 font-medium whitespace-nowrap">
                            {r.connectedCount} / {r.totalCount} connected
                          </span>
                        </div>
                      )}
                    </For>

                    <div class="flex items-center justify-between gap-2">
                      <span class="min-w-0 truncate">
                        Peers in #{props.roomId()}
                      </span>
                      <span class="studio-mono shrink-0 text-right font-semibold whitespace-nowrap">
                        {res().activePeers > 0
                          ? `${res().activePeers} connected (${res().peerRttMs ?? '--'}ms)`
                          : '0 peers (waiting)'}
                      </span>
                    </div>
                  </div>
                )}
              </Show>
            </div>

            {/* One-Time Persistent Invite Link */}
            <div class="mb-3.5">
              <div
                class="mb-1.5 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                One-Time Share Link (auto-reconnects on Web & PWA)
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
                  class="studio-btn min-h-[34px] shrink-0 gap-1.5 px-3 text-[11px] font-semibold whitespace-nowrap"
                  style={{
                    'background-color': 'var(--bg-control-active)',
                    color: 'var(--accent-local)',
                  }}
                  onClick={handleNativeShare}
                >
                  <Share2 size={13} strokeWidth={1.75} class="shrink-0" />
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
                  class="studio-btn min-h-[34px] shrink-0 px-3.5 text-[12px] font-semibold whitespace-nowrap"
                  style={{
                    'background-color': 'var(--accent-local)',
                    color: '#FFFFFF',
                  }}
                >
                  Join
                </button>
                <button
                  type="button"
                  class="studio-btn h-[34px] w-[34px] shrink-0"
                  style={{ border: 'var(--border-hairline)' }}
                  onClick={handleGenerateRandomRoom}
                  title="Generate new random room"
                  aria-label="Generate new random room"
                >
                  <RefreshCw size={14} strokeWidth={1.75} />
                </button>
              </div>
            </form>

            {/* Fullscreen & Install PWA Controls */}
            <div class="flex flex-col gap-2 pt-0.5">
              <button
                type="button"
                class="studio-btn min-h-[36px] w-full gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium whitespace-nowrap"
                style={{ border: 'var(--border-hairline)' }}
                onClick={() => {
                  handleToggleFullscreen();
                  setSettingsOpen(false);
                }}
              >
                <Maximize2 size={13} strokeWidth={1.75} class="shrink-0" />
                <span>Hide System Bars (Fullscreen)</span>
              </button>

              <Show when={props.canInstallPwa()}>
                <button
                  type="button"
                  class="studio-btn min-h-[36px] w-full gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap"
                  style={{
                    'background-color': 'var(--accent-local)',
                    color: '#FFFFFF',
                  }}
                  onClick={() => {
                    props.onInstallPwa();
                    setSettingsOpen(false);
                  }}
                >
                  <Download size={13} strokeWidth={1.75} class="shrink-0" />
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
