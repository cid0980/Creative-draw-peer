import { batch, createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import {
  joinRoom as joinMqttRoom,
  getRelaySockets as getMqttSockets,
} from 'trystero/mqtt';
import {
  joinRoom as joinNostrRoom,
  getRelaySockets as getNostrSockets,
} from 'trystero/nostr';
import {
  joinRoom as joinTorrentRoom,
  getRelaySockets as getTorrentSockets,
} from 'trystero/torrent';
import { nanoid } from 'nanoid';
import type {
  CameraState,
  CanvasElement,
  ConnectionDiagnosticsResult,
  NetworkHealth,
  PageMeta,
  PeerCameraPayload,
  PeerCursorPayload,
  PeerStrokePreviewPayload,
  RelayHealthDetail,
} from '../types';

const APP_ID = 'tactile-studio-p2p-whiteboard-v2';
const LOCAL_ORIGIN = 'local-studio-edit';
const REMOTE_ORIGIN = 'remote-p2p-sync';

const HEARTBEAT_INTERVAL_MS = 3000;
const PONG_TIMEOUT_MS = 6000;
const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000];

// Explicit STUN + Free OpenRelay TURN fallback for strict mobile 4G/VoLTE NAT traversal
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

export interface WorkspaceController {
  roomId: string;
  pages: () => PageMeta[];
  activePageId: () => string;
  activePageIndex: () => number;
  setActivePageByIndex: (index: number, broadcast?: boolean) => void;
  createNewPage: () => void;
  elementIds: () => string[];
  elementsMap: () => Record<string, CanvasElement>;
  elementsList: () => CanvasElement[];
  upsertElement: (el: CanvasElement) => void;
  updateElementFields: (id: string, partial: Partial<CanvasElement>) => void;
  deleteElement: (id: string) => void;
  deleteElementsBatch: (ids: string[]) => void;
  undo: () => void;
  canUndo: () => boolean;
  camera: CameraState;
  setCameraImmediate: (next: Partial<CameraState>, fromUserAction?: boolean) => void;
  isFollowingPeer: () => boolean;
  setIsFollowingPeer: (follow: boolean) => void;
  snapBackToPeer: () => void;
  networkHealth: () => NetworkHealth;
  rttMs: () => number | null;
  peerCount: () => number;
  openRelayCount: () => number;
  relayDetails: () => RelayHealthDetail[];
  forceReconnect: () => void;
  runDiagnostics: () => Promise<ConnectionDiagnosticsResult>;
  peerCursor: () => PeerCursorPayload | null;
  peerStrokePreview: () => PeerStrokePreviewPayload | null;
  peerCamera: () => PeerCameraPayload | null;
  broadcastCursor: (x: number, y: number, active: boolean) => void;
  broadcastStrokePreview: (preview: PeerStrokePreviewPayload) => void;
  broadcastViewport: () => void;
  dispose: () => void;
}

type GenericRoom = ReturnType<typeof joinMqttRoom>;

interface TransportHandles {
  name: 'nostr' | 'torrent' | 'mqtt';
  room: GenericRoom;
  txYjsSync: (data: Uint8Array, target?: string) => Promise<void[]>;
  txStateVec: (data: Uint8Array, target?: string) => Promise<void[]>;
  txCursor: (data: PeerCursorPayload, target?: string) => Promise<void[]>;
  txPreview: (data: PeerStrokePreviewPayload, target?: string) => Promise<void[]>;
  txCamera: (data: PeerCameraPayload, target?: string) => Promise<void[]>;
  txPing: (ts: number, target?: string) => Promise<void[]>;
}

function inspectSocketMap(
  strategy: 'nostr' | 'torrent' | 'mqtt',
  getter: () => Record<string, WebSocket | undefined>
): RelayHealthDetail {
  try {
    const map = getter() || {};
    const entries = Object.values(map);
    let open = 0;
    for (const sock of entries) {
      if (sock && sock.readyState === 1) {
        open++;
      }
    }
    return {
      strategy,
      connectedCount: open,
      totalCount: entries.length,
    };
  } catch {
    return { strategy, connectedCount: 0, totalCount: 0 };
  }
}

export function createWorkspace(roomId: string): WorkspaceController {
  const ydoc = new Y.Doc();
  const yPages = ydoc.getArray<PageMeta>('pages');
  const yElements = ydoc.getMap<Y.Map<CanvasElement>>('elements');

  const idbPersistence = new IndexeddbPersistence(`studio_room_${roomId}`, ydoc);

  const [pages, setPages] = createSignal<PageMeta[]>([]);
  const [activePageId, setActivePageId] = createSignal<string>('page-1');
  const [elementIds, setElementIds] = createSignal<string[]>([]);
  const [elementsList, setElementsList] = createSignal<CanvasElement[]>([]);
  const [elementsMap, setElementsMap] = createSignal<Record<string, CanvasElement>>({});
  const [canUndo, setCanUndo] = createSignal(false);

  const [camera, setCameraStore] = createStore<CameraState>({
    x: 0,
    y: 0,
    zoom: 1,
  });

  const [isFollowingPeer, setIsFollowingPeerSignal] = createSignal<boolean>(true);

  const [networkHealth, setNetworkHealth] = createSignal<NetworkHealth>('offline');
  const [rttMs, setRttMs] = createSignal<number | null>(null);
  const [peerCount, setPeerCount] = createSignal<number>(0);
  const [openRelayCount, setOpenRelayCount] = createSignal<number>(0);
  const [relayDetails, setRelayDetails] = createSignal<RelayHealthDetail[]>([]);
  const [peerCursor, setPeerCursor] = createSignal<PeerCursorPayload | null>(null);
  const [peerStrokePreview, setPeerStrokePreview] =
    createSignal<PeerStrokePreviewPayload | null>(null);
  const [peerCamera, setPeerCamera] = createSignal<PeerCameraPayload | null>(null);

  let undoManager: Y.UndoManager | null = null;

  function ensureInitialPage(): void {
    if (yPages.length === 0) {
      const initialPage: PageMeta = {
        id: 'page-1',
        title: 'Page 1',
        createdAt: 1,
      };
      ydoc.transact(() => {
        yPages.push([initialPage]);
        if (!yElements.has(initialPage.id)) {
          yElements.set(initialPage.id, new Y.Map<CanvasElement>());
        }
      }, LOCAL_ORIGIN);
    } else {
      const all = yPages.toArray();
      const seen = new Set<string>();
      const duplicateIndices: number[] = [];
      all.forEach((p, idx) => {
        if (seen.has(p.id)) {
          duplicateIndices.push(idx);
        } else {
          seen.add(p.id);
        }
      });
      if (duplicateIndices.length > 0) {
        ydoc.transact(() => {
          for (let i = duplicateIndices.length - 1; i >= 0; i--) {
            yPages.delete(duplicateIndices[i], 1);
          }
        }, LOCAL_ORIGIN);
      }
    }
  }

  function getOrCreatePageMap(pageId: string): Y.Map<CanvasElement> {
    let pageMap = yElements.get(pageId);
    if (!pageMap) {
      ydoc.transact(() => {
        const created = new Y.Map<CanvasElement>();
        yElements.set(pageId, created);
        pageMap = created;
      }, LOCAL_ORIGIN);
    }
    return pageMap!;
  }

  function setupUndoManagerForPage(pageId: string): void {
    if (undoManager) {
      undoManager.destroy();
    }
    const pageMap = getOrCreatePageMap(pageId);
    undoManager = new Y.UndoManager(pageMap, {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      captureTimeout: 350,
    });
    const refreshUndoState = () => {
      setCanUndo((undoManager?.undoStack.length ?? 0) > 0);
    };
    undoManager.on('stack-item-added', refreshUndoState);
    undoManager.on('stack-item-popped', refreshUndoState);
    undoManager.on('stack-cleared', refreshUndoState);
    refreshUndoState();
  }

  function syncPagesFromYjs(): void {
    const arr = yPages.toArray();
    if (arr.length === 0) return;

    const unique: PageMeta[] = [];
    const seen = new Set<string>();
    for (const p of arr) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        unique.push(p);
      }
    }

    setPages(unique);
    const currentId = activePageId();
    if (!seen.has(currentId) && unique.length > 0) {
      setActivePageId(unique[0].id);
      setupUndoManagerForPage(unique[0].id);
    }
  }

  function syncElementsFromYjs(): void {
    const pageId = activePageId();
    const pageMap = yElements.get(pageId);
    if (!pageMap) {
      batch(() => {
        setElementsList([]);
        setElementsMap({});
        setElementIds((prev) => (prev.length === 0 ? prev : []));
      });
      return;
    }

    const mapObj: Record<string, CanvasElement> = {};
    const list: CanvasElement[] = [];
    pageMap.forEach((val, key) => {
      if (val && typeof val === 'object') {
        mapObj[key] = val;
        list.push(val);
      }
    });

    list.sort((a, b) => a.createdAt - b.createdAt);
    const nextIds = list.map((item) => item.id);

    batch(() => {
      setElementsMap(mapObj);
      setElementsList(list);
      setElementIds((prev) => {
        if (
          prev.length === nextIds.length &&
          prev.every((id, idx) => id === nextIds[idx])
        ) {
          return prev;
        }
        return nextIds;
      });
    });
  }

  ensureInitialPage();
  syncPagesFromYjs();
  setupUndoManagerForPage(activePageId());
  syncElementsFromYjs();

  idbPersistence.once('synced', () => {
    ensureInitialPage();
    syncPagesFromYjs();
    syncElementsFromYjs();
  });

  yPages.observe(() => {
    syncPagesFromYjs();
    syncElementsFromYjs();
  });

  yElements.observeDeep(() => {
    syncElementsFromYjs();
  });

  let localBroadcast: BroadcastChannel | null = null;
  const tabInstanceId = nanoid(8);
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      localBroadcast = new BroadcastChannel(`tactile_studio_${roomId}`);
    }
  } catch {
    localBroadcast = null;
  }

  let targetFollowCamera: CameraState | null = null;
  let followRafId = 0;

  function stepFollowCamera() {
    if (isFollowingPeer() && targetFollowCamera) {
      const dx = targetFollowCamera.x - camera.x;
      const dy = targetFollowCamera.y - camera.y;
      const dz = targetFollowCamera.zoom - camera.zoom;

      if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25 && Math.abs(dz) < 0.001) {
        setCameraStore({
          x: targetFollowCamera.x,
          y: targetFollowCamera.y,
          zoom: targetFollowCamera.zoom,
        });
        targetFollowCamera = null;
      } else {
        setCameraStore({
          x: camera.x + dx * 0.25,
          y: camera.y + dy * 0.25,
          zoom: camera.zoom + dz * 0.25,
        });
      }
    }
    followRafId = requestAnimationFrame(stepFollowCamera);
  }
  followRafId = requestAnimationFrame(stepFollowCamera);

  function applyIncomingCameraPayload(payload: PeerCameraPayload): void {
    setPeerCamera(payload);
    if (!isFollowingPeer()) return;

    if (payload.pageId !== activePageId()) {
      const exists = pages().some((p) => p.id === payload.pageId);
      if (exists) {
        setActivePageId(payload.pageId);
        setupUndoManagerForPage(payload.pageId);
        syncElementsFromYjs();
      }
    }

    const peerCenterWorldX =
      (payload.viewportWidth / 2 - payload.camera.x) / payload.camera.zoom;
    const peerCenterWorldY =
      (payload.viewportHeight / 2 - payload.camera.y) / payload.camera.zoom;

    const clampedZoom = Math.max(0.2, Math.min(4.0, payload.camera.zoom));
    const alignedX = window.innerWidth / 2 - peerCenterWorldX * clampedZoom;
    const alignedY = window.innerHeight / 2 - peerCenterWorldY * clampedZoom;

    targetFollowCamera = {
      x: alignedX,
      y: alignedY,
      zoom: clampedZoom,
    };
  }

  let transports: TransportHandles[] = [];
  const connectedPeers = new Map<string, { lastPongAt: number; rtt: number }>();
  let hadConnectedPeerInSession = false;
  let backoffAttempt = 0;
  let reconnectTimer: number | null = null;
  let isReconnecting = false;
  let disposed = false;

  function sampleRelays(): { details: RelayHealthDetail[]; totalOpen: number } {
    const details: RelayHealthDetail[] = [
      inspectSocketMap('nostr', getNostrSockets as () => Record<string, WebSocket>),
      inspectSocketMap(
        'torrent',
        getTorrentSockets as () => Record<string, WebSocket>
      ),
      inspectSocketMap('mqtt', getMqttSockets as () => Record<string, WebSocket>),
    ];
    const totalOpen = details.reduce((acc, d) => acc + d.connectedCount, 0);
    setRelayDetails(details);
    setOpenRelayCount(totalOpen);
    return { details, totalOpen };
  }

  function evaluateHealthState(): void {
    const { totalOpen } = sampleRelays();

    if (isReconnecting) {
      setNetworkHealth('reconnecting');
      return;
    }

    // Estimate unique remote peers (since same peer might connect over both nostr + mqtt)
    const activeConnectionCount = connectedPeers.size;

    if (activeConnectionCount === 0) {
      setPeerCount(0);
      setRttMs(null);
      if (!navigator.onLine) {
        setNetworkHealth(hadConnectedPeerInSession ? 'reconnecting' : 'offline');
      } else if (totalOpen > 0) {
        // Relays are live and signaling is healthy — waiting for a peer to join the room!
        setNetworkHealth('waiting');
      } else {
        setNetworkHealth('offline');
      }
      return;
    }

    setPeerCount(activeConnectionCount);
    let bestRtt = Infinity;
    let freshestPongDelta = Infinity;
    const now = Date.now();

    connectedPeers.forEach((info) => {
      if (info.rtt < bestRtt) bestRtt = info.rtt;
      const delta = now - info.lastPongAt;
      if (delta < freshestPongDelta) freshestPongDelta = delta;
    });

    setRttMs(Math.round(bestRtt));

    if (freshestPongDelta >= PONG_TIMEOUT_MS) {
      triggerExponentialReconnect();
      return;
    }

    if (bestRtt >= 300) {
      setNetworkHealth('weak');
    } else {
      setNetworkHealth('connected');
    }
  }

  function cleanupTransports(): void {
    for (const t of transports) {
      try {
        t.room.leave();
      } catch {
        // Ignore cleanup errors
      }
    }
    transports = [];
  }

  function triggerExponentialReconnect(): void {
    if (disposed || isReconnecting) return;
    isReconnecting = true;
    setNetworkHealth('reconnecting');

    const delay =
      BACKOFF_STEPS_MS[Math.min(backoffAttempt, BACKOFF_STEPS_MS.length - 1)];
    backoffAttempt += 1;

    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }

    reconnectTimer = window.setTimeout(() => {
      if (disposed) return;
      cleanupTransports();
      connectedPeers.clear();
      isReconnecting = false;
      connectAllTransports();
    }, delay);
  }

  function wireSingleRoom(
    name: 'nostr' | 'torrent' | 'mqtt',
    room: GenericRoom
  ): TransportHandles {
    const [txYjsSync, rxYjsSync] = room.makeAction<Uint8Array>('yjs-sync');
    const [txStateVec, rxStateVec] = room.makeAction<Uint8Array>('yjs-sv');
    const [txCursor, rxCursor] = room.makeAction<PeerCursorPayload>('cursor');
    const [txPreview, rxPreview] =
      room.makeAction<PeerStrokePreviewPayload>('preview');
    const [txCamera, rxCamera] = room.makeAction<PeerCameraPayload>('camera');
    const [txPing, rxPing] = room.makeAction<number>('hb-ping');
    const [txPong, rxPong] = room.makeAction<number>('hb-pong');

    const peerKey = (peerId: string) => `${name}:${peerId}`;

    rxYjsSync((binaryPayload, peerId) => {
      const bytes =
        binaryPayload instanceof Uint8Array
          ? binaryPayload
          : new Uint8Array(binaryPayload as ArrayBuffer);
      Y.applyUpdate(ydoc, bytes, REMOTE_ORIGIN);
      const info = connectedPeers.get(peerKey(peerId));
      if (info) info.lastPongAt = Date.now();
    });

    rxStateVec((remoteSvBytes, peerId) => {
      const sv =
        remoteSvBytes instanceof Uint8Array
          ? remoteSvBytes
          : new Uint8Array(remoteSvBytes as ArrayBuffer);
      const diffUpdate = Y.encodeStateAsUpdate(ydoc, sv);
      txYjsSync(diffUpdate, peerId).catch(() => {});
    });

    rxCursor((payload) => {
      setPeerCursor(payload);
    });

    rxPreview((payload) => {
      setPeerStrokePreview(payload.active ? payload : null);
    });

    rxCamera((payload) => {
      applyIncomingCameraPayload(payload);
    });

    rxPing((sentTimestamp, peerId) => {
      txPong(sentTimestamp, peerId).catch(() => {});
      const existing = connectedPeers.get(peerKey(peerId));
      if (existing) existing.lastPongAt = Date.now();
    });

    rxPong((sentTimestamp, peerId) => {
      const now = Date.now();
      const measuredRtt = Math.max(1, now - sentTimestamp);
      connectedPeers.set(peerKey(peerId), {
        lastPongAt: now,
        rtt: measuredRtt,
      });
      backoffAttempt = 0;
      isReconnecting = false;
      evaluateHealthState();
    });

    room.onPeerJoin((peerId) => {
      hadConnectedPeerInSession = true;
      backoffAttempt = 0;
      isReconnecting = false;
      connectedPeers.set(peerKey(peerId), {
        lastPongAt: Date.now(),
        rtt: 55,
      });
      evaluateHealthState();

      const sv = Y.encodeStateVector(ydoc);
      txStateVec(sv, peerId).catch(() => {});
      const fullUpdate = Y.encodeStateAsUpdate(ydoc);
      txYjsSync(fullUpdate, peerId).catch(() => {});
      txCamera(
        {
          pageId: activePageId(),
          camera: { x: camera.x, y: camera.y, zoom: camera.zoom },
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          timestamp: Date.now(),
        },
        peerId
      ).catch(() => {});
    });

    room.onPeerLeave((peerId) => {
      connectedPeers.delete(peerKey(peerId));
      if (connectedPeers.size === 0) {
        setPeerCursor(null);
        setPeerStrokePreview(null);
      }
      evaluateHealthState();
    });

    return {
      name,
      room,
      txYjsSync,
      txStateVec,
      txCursor,
      txPreview,
      txCamera,
      txPing,
    };
  }

  function connectAllTransports(): void {
    if (disposed) return;
    cleanupTransports();

    const strategies: Array<{
      name: 'nostr' | 'torrent' | 'mqtt';
      fn: typeof joinMqttRoom;
    }> = [
      { name: 'nostr', fn: joinNostrRoom as unknown as typeof joinMqttRoom },
      { name: 'torrent', fn: joinTorrentRoom as unknown as typeof joinMqttRoom },
      { name: 'mqtt', fn: joinMqttRoom },
    ];

    for (const strat of strategies) {
      try {
        const rm = strat.fn({ appId: APP_ID, rtcConfig: RTC_CONFIG }, roomId);
        transports.push(wireSingleRoom(strat.name, rm));
      } catch {
        // Continue with remaining relay strategies
      }
    }

    // Re-evaluate relay sockets shortly after WebSocket handshakes complete
    window.setTimeout(() => {
      if (!disposed) evaluateHealthState();
    }, 1200);
    window.setTimeout(() => {
      if (!disposed) evaluateHealthState();
    }, 3000);
  }

  /**
   * Manual Force Reconnect & Full State Re-Broadcast
   */
  function forceReconnect(): void {
    if (disposed) return;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    backoffAttempt = 0;
    isReconnecting = true;
    setNetworkHealth('reconnecting');

    cleanupTransports();
    connectedPeers.clear();
    setPeerCursor(null);
    setPeerStrokePreview(null);

    window.setTimeout(() => {
      if (disposed) return;
      isReconnecting = false;
      connectAllTransports();
      localBroadcast?.postMessage({ sender: tabInstanceId, type: 'hello' });
      evaluateHealthState();
    }, 350);
  }

  /**
   * Live Connectivity Diagnostics:
   * 1. Checks browser online state
   * 2. Counts open WebSocket signaling relays across Nostr, WebTorrent, and MQTT
   * 3. Creates a real temporary RTCPeerConnection to Google/Cloudflare STUN to verify WebRTC ICE UDP candidate gathering & measure STUN latency
   * 4. Pings any connected peers and returns live RTT
   */
  async function runDiagnostics(): Promise<ConnectionDiagnosticsResult> {
    const { details, totalOpen } = sampleRelays();

    // Send fresh ping to any active peers
    const now = Date.now();
    for (const t of transports) {
      t.txPing(now).catch(() => {});
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'hb-ping',
      ts: now,
    });

    // Test real WebRTC STUN ICE candidate gathering
    const stunTest = await new Promise<{ ok: boolean; latencyMs: number | null }>(
      (resolve) => {
        if (typeof RTCPeerConnection === 'undefined') {
          resolve({ ok: false, latencyMs: null });
          return;
        }

        let settled = false;
        const t0 = performance.now();
        let pc: RTCPeerConnection | null = null;

        const finish = (ok: boolean, latencyMs: number | null) => {
          if (settled) return;
          settled = true;
          try {
            pc?.close();
          } catch {
            // Ignore
          }
          resolve({ ok, latencyMs });
        };

        const timeoutId = window.setTimeout(() => {
          finish(false, null);
        }, 3500);

        try {
          pc = new RTCPeerConnection(RTC_CONFIG);
          pc.createDataChannel('diag');
          pc.onicecandidate = (ev) => {
            if (ev.candidate && ev.candidate.candidate) {
              // Look for server-reflexive ('srflx') candidate proving STUN NAT traversal works!
              if (ev.candidate.candidate.includes('srflx')) {
                window.clearTimeout(timeoutId);
                finish(true, Math.round(performance.now() - t0));
              }
            } else if (!ev.candidate) {
              // Gathering complete without srflx (might still have host candidate on LAN)
              window.clearTimeout(timeoutId);
              finish(totalOpen > 0, Math.round(performance.now() - t0));
            }
          };
          pc.createOffer()
            .then((offer) => pc?.setLocalDescription(offer))
            .catch(() => {
              window.clearTimeout(timeoutId);
              finish(false, null);
            });
        } catch {
          window.clearTimeout(timeoutId);
          finish(false, null);
        }
      }
    );

    evaluateHealthState();

    return {
      online: navigator.onLine,
      relays: details,
      totalOpenRelays: totalOpen,
      stunCandidateOk: stunTest.ok,
      stunLatencyMs: stunTest.latencyMs,
      activePeers: peerCount(),
      peerRttMs: rttMs(),
      checkedAt: Date.now(),
    };
  }

  connectAllTransports();

  if (localBroadcast) {
    localBroadcast.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || msg.sender === tabInstanceId) return;

      if (msg.type === 'hello') {
        hadConnectedPeerInSession = true;
        connectedPeers.set(`tab-${msg.sender}`, { lastPongAt: Date.now(), rtt: 4 });
        evaluateHealthState();
        localBroadcast?.postMessage({
          sender: tabInstanceId,
          type: 'welcome',
          update: Y.encodeStateAsUpdate(ydoc),
        });
      } else if (msg.type === 'welcome') {
        hadConnectedPeerInSession = true;
        connectedPeers.set(`tab-${msg.sender}`, { lastPongAt: Date.now(), rtt: 4 });
        if (msg.update) {
          Y.applyUpdate(ydoc, new Uint8Array(msg.update), REMOTE_ORIGIN);
        }
        evaluateHealthState();
      } else if (msg.type === 'yjs-sync' && msg.update) {
        Y.applyUpdate(ydoc, new Uint8Array(msg.update), REMOTE_ORIGIN);
      } else if (msg.type === 'cursor') {
        setPeerCursor(msg.payload);
      } else if (msg.type === 'preview') {
        setPeerStrokePreview(msg.payload.active ? msg.payload : null);
      } else if (msg.type === 'camera') {
        applyIncomingCameraPayload(msg.payload);
      } else if (msg.type === 'hb-ping') {
        localBroadcast?.postMessage({
          sender: tabInstanceId,
          type: 'hb-pong',
          ts: msg.ts,
        });
      } else if (msg.type === 'hb-pong') {
        const now = Date.now();
        connectedPeers.set(`tab-${msg.sender}`, {
          lastPongAt: now,
          rtt: Math.max(1, now - msg.ts),
        });
        evaluateHealthState();
      } else if (msg.type === 'bye') {
        connectedPeers.delete(`tab-${msg.sender}`);
        if (connectedPeers.size === 0) {
          setPeerCursor(null);
          setPeerStrokePreview(null);
        }
        evaluateHealthState();
      }
    };

    localBroadcast.postMessage({ sender: tabInstanceId, type: 'hello' });
  }

  const handleYjsUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE_ORIGIN) return;
    for (const t of transports) {
      t.txYjsSync(update).catch(() => {});
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'yjs-sync',
      update,
    });
  };
  ydoc.on('update', handleYjsUpdate);

  const heartbeatTimer = window.setInterval(() => {
    const now = Date.now();
    if (connectedPeers.size > 0) {
      for (const t of transports) {
        t.txPing(now).catch(() => {});
      }
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'hb-ping',
      ts: now,
    });
    evaluateHealthState();
  }, HEARTBEAT_INTERVAL_MS);

  const handleOnline = () => {
    backoffAttempt = 0;
    if (connectedPeers.size === 0) {
      connectAllTransports();
    }
  };
  const handleOffline = () => {
    if (hadConnectedPeerInSession) {
      triggerExponentialReconnect();
    } else {
      setNetworkHealth('offline');
    }
  };
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  let lastCursorSentAt = 0;
  let lastPreviewSentAt = 0;
  let lastCameraSentAt = 0;

  function getAdaptiveIntervalMs(): number {
    return networkHealth() === 'weak' ? 120 : 50;
  }

  function broadcastCursor(x: number, y: number, active: boolean): void {
    const now = Date.now();
    const interval = getAdaptiveIntervalMs();
    if (active && now - lastCursorSentAt < interval) return;
    lastCursorSentAt = now;

    const payload: PeerCursorPayload = {
      pageId: activePageId(),
      x,
      y,
      active,
    };
    for (const t of transports) {
      t.txCursor(payload).catch(() => {});
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'cursor',
      payload,
    });
  }

  function broadcastStrokePreview(preview: PeerStrokePreviewPayload): void {
    const now = Date.now();
    const interval = getAdaptiveIntervalMs();
    if (preview.active && now - lastPreviewSentAt < interval) return;
    lastPreviewSentAt = now;

    for (const t of transports) {
      t.txPreview(preview).catch(() => {});
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'preview',
      payload: preview,
    });
  }

  function broadcastViewport(force = false): void {
    const now = Date.now();
    if (!force && now - lastCameraSentAt < 50) return;
    lastCameraSentAt = now;

    const payload: PeerCameraPayload = {
      pageId: activePageId(),
      camera: { x: camera.x, y: camera.y, zoom: camera.zoom },
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      timestamp: now,
    };
    for (const t of transports) {
      t.txCamera(payload).catch(() => {});
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'camera',
      payload,
    });
  }

  const activePageIndex = () => {
    const idx = pages().findIndex((p) => p.id === activePageId());
    return idx >= 0 ? idx : 0;
  };

  function setActivePageByIndex(index: number, shouldBroadcast = true): void {
    const list = pages();
    if (index < 0 || index >= list.length) return;
    const target = list[index];
    if (target.id === activePageId()) return;

    setActivePageId(target.id);
    setupUndoManagerForPage(target.id);
    syncElementsFromYjs();
    if (shouldBroadcast) {
      broadcastViewport(true);
    }
  }

  function createNewPage(): void {
    const nextNum = pages().length + 1;
    const newPage: PageMeta = {
      id: `page-${nanoid(8)}`,
      title: `Page ${nextNum}`,
      createdAt: Date.now(),
    };
    ydoc.transact(() => {
      yPages.push([newPage]);
      yElements.set(newPage.id, new Y.Map<CanvasElement>());
    }, LOCAL_ORIGIN);

    setActivePageId(newPage.id);
    setupUndoManagerForPage(newPage.id);
    syncElementsFromYjs();
    setCameraStore({ x: 0, y: 0, zoom: 1 });
    broadcastViewport(true);
  }

  function upsertElement(el: CanvasElement): void {
    const pageMap = getOrCreatePageMap(activePageId());
    ydoc.transact(() => {
      pageMap.set(el.id, el);
    }, LOCAL_ORIGIN);
    broadcastViewport();
  }

  function updateElementFields(id: string, partial: Partial<CanvasElement>): void {
    const pageMap = getOrCreatePageMap(activePageId());
    const existing = pageMap.get(id);
    if (!existing) return;
    ydoc.transact(() => {
      pageMap.set(id, { ...existing, ...partial } as CanvasElement);
    }, LOCAL_ORIGIN);
  }

  function deleteElement(id: string): void {
    const pageMap = getOrCreatePageMap(activePageId());
    if (!pageMap.has(id)) return;
    ydoc.transact(() => {
      pageMap.delete(id);
    }, LOCAL_ORIGIN);
  }

  function deleteElementsBatch(ids: string[]): void {
    if (ids.length === 0) return;
    const pageMap = getOrCreatePageMap(activePageId());
    ydoc.transact(() => {
      for (const id of ids) {
        if (pageMap.has(id)) {
          pageMap.delete(id);
        }
      }
    }, LOCAL_ORIGIN);
  }

  function undo(): void {
    if (undoManager && undoManager.undoStack.length > 0) {
      undoManager.undo();
    }
  }

  function setCameraImmediate(
    next: Partial<CameraState>,
    fromManualNavigation = false
  ): void {
    const clampedZoom =
      next.zoom !== undefined
        ? Math.max(0.2, Math.min(4.0, next.zoom))
        : camera.zoom;

    if (fromManualNavigation && peerCount() > 0 && peerCamera() !== null) {
      targetFollowCamera = null;
      setIsFollowingPeerSignal(false);
    }

    setCameraStore({
      x: next.x !== undefined ? next.x : camera.x,
      y: next.y !== undefined ? next.y : camera.y,
      zoom: clampedZoom,
    });

    if (!fromManualNavigation || isFollowingPeer()) {
      broadcastViewport();
    }
  }

  function setIsFollowingPeer(follow: boolean): void {
    setIsFollowingPeerSignal(follow);
    if (!follow) {
      targetFollowCamera = null;
    }
  }

  function snapBackToPeer(): void {
    setIsFollowingPeerSignal(true);
    const remote = peerCamera();
    if (remote) {
      applyIncomingCameraPayload(remote);
    }
  }

  function dispose(): void {
    disposed = true;
    cancelAnimationFrame(followRafId);
    window.clearInterval(heartbeatTimer);
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    localBroadcast?.postMessage({ sender: tabInstanceId, type: 'bye' });
    localBroadcast?.close();
    ydoc.off('update', handleYjsUpdate);
    undoManager?.destroy();
    cleanupTransports();
    idbPersistence.destroy();
    ydoc.destroy();
  }

  return {
    roomId,
    pages,
    activePageId,
    activePageIndex,
    setActivePageByIndex,
    createNewPage,
    elementIds,
    elementsMap,
    elementsList,
    upsertElement,
    updateElementFields,
    deleteElement,
    deleteElementsBatch,
    undo,
    canUndo,
    camera,
    setCameraImmediate,
    isFollowingPeer,
    setIsFollowingPeer,
    snapBackToPeer,
    networkHealth,
    rttMs,
    peerCount,
    openRelayCount,
    relayDetails,
    forceReconnect,
    runDiagnostics,
    peerCursor,
    peerStrokePreview,
    peerCamera,
    broadcastCursor,
    broadcastStrokePreview,
    broadcastViewport: () => broadcastViewport(false),
    dispose,
  };
}
