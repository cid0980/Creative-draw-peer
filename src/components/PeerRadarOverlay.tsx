import { createMemo, Show } from 'solid-js';
import type { CameraState, PeerCameraPayload, PeerCursorPayload } from '../types';

interface PeerRadarOverlayProps {
  activePageId: () => string;
  camera: CameraState;
  peerCursor: () => PeerCursorPayload | null;
  peerCamera: () => PeerCameraPayload | null;
  isFollowingPeer: () => boolean;
  onSnapToPeer: () => void;
}

export function PeerRadarOverlay(props: PeerRadarOverlayProps) {
  // Determine peer's world coordinates on the current page
  const peerWorldPos = createMemo<{ x: number; y: number; activeCursor: boolean } | null>(() => {
    const cur = props.peerCursor();
    if (cur && cur.active && cur.pageId === props.activePageId()) {
      return { x: cur.x, y: cur.y, activeCursor: true };
    }
    const camPayload = props.peerCamera();
    if (camPayload && camPayload.pageId === props.activePageId()) {
      const cx =
        (camPayload.viewportWidth / 2 - camPayload.camera.x) / camPayload.camera.zoom;
      const cy =
        (camPayload.viewportHeight / 2 - camPayload.camera.y) / camPayload.camera.zoom;
      return { x: cx, y: cy, activeCursor: false };
    }
    return null;
  });

  const screenPos = createMemo(() => {
    const world = peerWorldPos();
    if (!world) return null;
    return {
      sx: world.x * props.camera.zoom + props.camera.x,
      sy: world.y * props.camera.zoom + props.camera.y,
      activeCursor: world.activeCursor,
    };
  });

  const isOnScreen = createMemo(() => {
    const sp = screenPos();
    if (!sp) return false;
    const margin = 20;
    return (
      sp.sx >= margin &&
      sp.sx <= window.innerWidth - margin &&
      sp.sy >= margin &&
      sp.sy <= window.innerHeight - margin
    );
  });

  const radarEdgeIndicator = createMemo(() => {
    const sp = screenPos();
    if (!sp || isOnScreen() || props.isFollowingPeer()) return null;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w / 2;
    const cy = h / 2;
    const dx = sp.sx - cx;
    const dy = sp.sy - cy;
    const angle = Math.atan2(dy, dx);

    const padX = 44;
    const padTop = 64;
    const padBottom = 88;

    const maxRx = w / 2 - padX;
    const maxRyTop = cy - padTop;
    const maxRyBottom = h - padBottom - cy;

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const tx = Math.abs(cos) > 0.0001 ? maxRx / Math.abs(cos) : Infinity;
    const ty =
      Math.abs(sin) > 0.0001
        ? (sin < 0 ? maxRyTop : maxRyBottom) / Math.abs(sin)
        : Infinity;

    const t = Math.min(tx, ty);
    const ex = cx + cos * t;
    const ey = cy + sin * t;
    const deg = (angle * 180) / Math.PI;

    return { x: ex, y: ey, deg };
  });

  return (
    <>
      {/* Live Remote Peer Pointer Arrow + 11px Peer Badge */}
      <Show when={screenPos() && screenPos()!.activeCursor && isOnScreen()}>
        <div
          class="pointer-events-none fixed top-0 left-0 z-25"
          style={{
            transform: `translate3d(${screenPos()!.sx.toFixed(1)}px, ${screenPos()!.sy.toFixed(1)}px, 0)`,
            transition: 'transform 45ms linear',
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            style={{ display: 'block' }}
          >
            <path
              d="M2 2L15.5 7.2L9.4 9.6L7 15.7L2 2Z"
              fill="var(--accent-peer)"
              stroke="#FFFFFF"
              stroke-width="1.25"
              stroke-linejoin="round"
            />
          </svg>
          <span
            class="ml-3 -mt-1 inline-block rounded px-1.5 py-0.5 font-medium text-white"
            style={{
              'font-size': '11px',
              'line-height': '1.2',
              'background-color': 'var(--accent-peer)',
            }}
          >
            Peer
          </span>
        </div>
      </Show>

      {/* Off-Screen Directional Radar Arrow when unfollowed on the same page */}
      <Show when={radarEdgeIndicator()}>
        {(indicator) => (
          <button
            type="button"
            onClick={props.onSnapToPeer}
            title="Jump to remote peer location"
            aria-label="Jump to remote peer location"
            class="studio-island fixed top-0 left-0 z-25 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 cursor-pointer"
            style={{
              transform: `translate3d(${(indicator().x - 32).toFixed(1)}px, ${(indicator().y - 14).toFixed(1)}px, 0)`,
              color: 'var(--accent-peer)',
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              style={{
                transform: `rotate(${indicator().deg.toFixed(1)}deg)`,
                'flex-shrink': '0',
              }}
            >
              <path
                d="M2.5 7H11.5M11.5 7L7.5 3M11.5 7L7.5 11"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                fill="none"
              />
            </svg>
            <span style={{ 'font-size': '11px', 'font-weight': '600' }}>Peer</span>
          </button>
        )}
      </Show>
    </>
  );
}
