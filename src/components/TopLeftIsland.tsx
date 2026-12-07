import { createSignal, Show } from 'solid-js';
import { Check, Copy } from 'lucide-solid';
import type { NetworkHealth } from '../types';

interface TopLeftIslandProps {
  roomId: string;
  networkHealth: () => NetworkHealth;
  rttMs: () => number | null;
  peerCount: () => number;
}

export function TopLeftIsland(props: TopLeftIslandProps) {
  const [copied, setCopied] = createSignal(false);
  let copyResetTimer: number | null = null;

  const statusMeta = () => {
    const state = props.networkHealth();
    switch (state) {
      case 'connected':
        return {
          label: 'Connected',
          dotColor: '#10B981', // Emerald-500
          pulse: false,
        };
      case 'weak':
        return {
          label: 'Weak Signal',
          dotColor: '#F59E0B', // Amber-500
          pulse: false,
        };
      case 'reconnecting':
        return {
          label: 'Reconnecting',
          dotColor: '#F43F5E', // Rose-500
          pulse: true,
        };
      case 'offline':
      default:
        return {
          label: 'Offline',
          dotColor: '#71717A', // Zinc-500
          pulse: false,
        };
    }
  };

  const handleCopyRoomLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#${props.roomId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Fallback textarea copy for restricted contexts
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
    if (copyResetTimer !== null) {
      window.clearTimeout(copyResetTimer);
    }
    copyResetTimer = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
  };

  return (
    <div
      class="studio-island fixed top-3 left-3 z-30 flex items-center gap-2.5 rounded-xl px-3 py-1.5"
      style={{ 'min-height': '40px' }}
    >
      <div class="flex items-center gap-2">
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
        <span class="whitespace-nowrap text-[12px] font-medium tracking-[-0.01em]">
          {statusMeta().label}
        </span>
        <Show when={props.rttMs() !== null && props.networkHealth() !== 'offline'}>
          <span
            class="studio-mono hidden sm:inline text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {props.rttMs()}ms
          </span>
        </Show>
      </div>

      <div class="studio-divider" />

      <div class="flex items-center gap-1.5">
        <span
          class="studio-mono select-all text-[12px] font-medium tracking-tight"
          title="Persistent Room ID"
        >
          {props.roomId}
        </span>
        <button
          type="button"
          class="studio-btn h-7 w-7"
          onClick={handleCopyRoomLink}
          title={copied() ? 'Room link copied' : 'Copy room invite link'}
          aria-label={copied() ? 'Room link copied' : 'Copy room invite link'}
        >
          <Show
            when={copied()}
            fallback={<Copy size={15} strokeWidth={1.75} />}
          >
            <Check size={15} strokeWidth={1.75} style={{ color: '#10B981' }} />
          </Show>
        </button>
      </div>
    </div>
  );
}
