import { batch, createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { joinRoom } from 'trystero/mqtt';
import { nanoid } from 'nanoid';
import type {
  CameraState,
  CanvasElement,
  NetworkHealth,
  PageMeta,
  PeerCameraPayload,
  PeerCursorPayload,
  PeerStrokePreviewPayload,
} from '../types';

const APP_ID = 'tactile-studio-p2p-whiteboard-v1';
const LOCAL_ORIGIN = 'local-studio-edit';
const REMOTE_ORIGIN = 'remote-p2p-sync';

const HEARTBEAT_INTERVAL_MS = 3000;
const PONG_TIMEOUT_MS = 6000;
const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000];

export interface WorkspaceController {
  roomId: string;
  pages: () => PageMeta[];
  activePageId: () => string;
  activePageIndex: () => number;
  setActivePageByIndex: (index: number, broadcast?: boolean) => void;
  createNewPage: () => void;
  elementsList: () => CanvasElement[];
  elementsMap: () => Record<string, CanvasElement>;
  upsertElement: (el: CanvasElement) => void;
  updateElementFields: (id: string, partial: Partial<CanvasElement>) => void;
  deleteElement: (id: string) => void;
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
  peerCursor: () => PeerCursorPayload | null;
  peerStrokePreview: () => PeerStrokePreviewPayload | null;
  peerCamera: () => PeerCameraPayload | null;
  broadcastCursor: (x: number, y: number, active: boolean) => void;
  broadcastStrokePreview: (preview: PeerStrokePreviewPayload) => void;
  broadcastViewport: () => void;
  dispose: () => void;
}

export function createWorkspace(roomId: string): WorkspaceController {
  const ydoc = new Y.Doc();
  const yPages = ydoc.getArray<PageMeta>('pages');
  const yElements = ydoc.getMap<Y.Map<CanvasElement>>('elements');

  // Local-First CRDT Storage via IndexedDB
  const idbPersistence = new IndexeddbPersistence(`studio_room_${roomId}`, ydoc);

  const [pages, setPages] = createSignal<PageMeta[]>([]);
  const [activePageId, setActivePageId] = createSignal<string>('page-1');
  const [elementsList, setElementsList] = createSignal<CanvasElement[]>([]);
  const [elementsMap, setElementsMap] = createSignal<Record<string, CanvasElement>>({});
  const [canUndo, setCanUndo] = createSignal(false);

  // Camera store (clamped 0.2 to 4.0)
  const [camera, setCameraStore] = createStore<CameraState>({
    x: 0,
    y: 0,
    zoom: 1,
  });

  // Synchronized Follow Mode (isFollowingPeer = true by default)
  const [isFollowingPeer, setIsFollowingPeerSignal] = createSignal<boolean>(true);

  // Network and Remote Peer state
  const [networkHealth, setNetworkHealth] = createSignal<NetworkHealth>('offline');
  const [rttMs, setRttMs] = createSignal<number | null>(null);
  const [peerCount, setPeerCount] = createSignal<number>(0);
  const [peerCursor, setPeerCursor] = createSignal<PeerCursorPayload | null>(null);
  const [peerStrokePreview, setPeerStrokePreview] =
    createSignal<PeerStrokePreviewPayload | null>(null);
  const [peerCamera, setPeerCamera] = createSignal<PeerCameraPayload | null>(null);

  // Per-page Y.UndoManager tracking local edits only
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
      // Deduplicate deterministic 'page-1' if both peers initialized offline before first sync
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

    // Deduplicate by id when reading in case of concurrent creation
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
    batch(() => {
      setElementsMap(mapObj);
      setElementsList(list);
    });
  }

  // Initialize immediately so local render happens in <50ms even before IDB resolves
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

  // BroadcastChannel fallback so two tabs on the same browser ALSO sync instantaneously
  // in addition to Trystero WebRTC (handy for instant single-device multi-tab testing)
  let localBroadcast: BroadcastChannel | null = null;
  const tabInstanceId = nanoid(8);
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      localBroadcast = new BroadcastChannel(`tactile_studio_${roomId}`);
    }
  } catch {
    localBroadcast = null;
  }

  // Smooth Follow-Mode Lerp Loop (lerp 0.25)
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

    // Center alignment adjustment across differing screen dimensions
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

  // Trystero Room + Heartbeat + Exponential Backoff Reconnect State
  let room: ReturnType<typeof joinRoom> | null = null;
  let sendYjsSync: ((data: Uint8Array, target?: string) => Promise<void[]>) | null = null;
  let sendCursorAction:
    | ((data: PeerCursorPayload, target?: string) => Promise<void[]>)
    | null = null;
  let sendPreviewAction:
    | ((data: PeerStrokePreviewPayload, target?: string) => Promise<void[]>)
    | null = null;
  let sendCameraAction:
    | ((data: PeerCameraPayload, target?: string) => Promise<void[]>)
    | null = null;
  let sendPingAction: ((ts: number, target?: string) => Promise<void[]>) | null = null;

  const connectedPeers = new Map<string, { lastPongAt: number; rtt: number }>();
  let hadConnectedPeerInSession = false;
  let backoffAttempt = 0;
  let reconnectTimer: number | null = null;
  let isReconnecting = false;
  let disposed = false;

  function evaluateHealthState(): void {
    if (isReconnecting) {
      setNetworkHealth('reconnecting');
      return;
    }

    if (connectedPeers.size === 0) {
      setPeerCount(0);
      setRttMs(null);
      setNetworkHealth(hadConnectedPeerInSession && !navigator.onLine ? 'reconnecting' : 'offline');
      return;
    }

    setPeerCount(connectedPeers.size);
    let worstRtt = 0;
    let oldestPongDelta = 0;
    const now = Date.now();

    connectedPeers.forEach((info) => {
      if (info.rtt > worstRtt) worstRtt = info.rtt;
      const delta = now - info.lastPongAt;
      if (delta > oldestPongDelta) oldestPongDelta = delta;
    });

    setRttMs(Math.round(worstRtt));

    if (oldestPongDelta >= PONG_TIMEOUT_MS) {
      triggerExponentialReconnect();
      return;
    }

    if (worstRtt >= 300) {
      setNetworkHealth('weak');
    } else {
      setNetworkHealth('connected');
    }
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
      try {
        room?.leave();
      } catch {
        // Ignore cleanup errors on dead WebRTC channels
      }
      connectedPeers.clear();
      isReconnecting = false;
      connectTrysteroRoom();
    }, delay);
  }

  function connectTrysteroRoom(): void {
    if (disposed) return;

    try {
      room = joinRoom({ appId: APP_ID }, roomId);

      // Action names must be <= 12 bytes in Trystero
      const [txYjsSync, rxYjsSync] = room.makeAction<Uint8Array>('yjs-sync');
      const [txStateVec, rxStateVec] = room.makeAction<Uint8Array>('yjs-sv');
      const [txCursor, rxCursor] = room.makeAction<PeerCursorPayload>('cursor');
      const [txPreview, rxPreview] = room.makeAction<PeerStrokePreviewPayload>('preview');
      const [txCamera, rxCamera] = room.makeAction<PeerCameraPayload>('camera');
      const [txPing, rxPing] = room.makeAction<number>('hb-ping');
      const [txPong, rxPong] = room.makeAction<number>('hb-pong');

      sendYjsSync = txYjsSync;
      sendCursorAction = txCursor;
      sendPreviewAction = txPreview;
      sendCameraAction = txCamera;
      sendPingAction = txPing;

      rxYjsSync((binaryPayload, peerId) => {
        const bytes =
          binaryPayload instanceof Uint8Array
            ? binaryPayload
            : new Uint8Array(binaryPayload as ArrayBuffer);
        Y.applyUpdate(ydoc, bytes, REMOTE_ORIGIN);
        const peerInfo = connectedPeers.get(peerId);
        if (peerInfo) {
          peerInfo.lastPongAt = Date.now();
        }
      });

      // Full Y.encodeStateVector diff exchange on connect / reconnect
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
        const existing = connectedPeers.get(peerId);
        if (existing) {
          existing.lastPongAt = Date.now();
        }
      });

      rxPong((sentTimestamp, peerId) => {
        const now = Date.now();
        const measuredRtt = Math.max(1, now - sentTimestamp);
        connectedPeers.set(peerId, {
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
        connectedPeers.set(peerId, {
          lastPongAt: Date.now(),
          rtt: 45,
        });
        evaluateHealthState();

        // Exchange full Y.encodeStateVector diff immediately on connect/reconnect
        const sv = Y.encodeStateVector(ydoc);
        txStateVec(sv, peerId).catch(() => {});
        // Also push current state update and camera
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
        connectedPeers.delete(peerId);
        if (connectedPeers.size === 0) {
          setPeerCursor(null);
          setPeerStrokePreview(null);
        }
        evaluateHealthState();
      });
    } catch {
      triggerExponentialReconnect();
    }
  }

  connectTrysteroRoom();

  // Setup local BroadcastChannel mirror so same-browser multi-tab syncs with zero latency too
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

  // Forward local Yjs binary delta updates to Trystero & BroadcastChannel
  const handleYjsUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE_ORIGIN) return;
    if (sendYjsSync) {
      sendYjsSync(update).catch(() => {});
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'yjs-sync',
      update,
    });
  };
  ydoc.on('update', handleYjsUpdate);

  // 3000ms Heartbeat Ping/Pong + 6000ms Timeout Detector
  const heartbeatTimer = window.setInterval(() => {
    const now = Date.now();
    if (sendPingAction && connectedPeers.size > 0) {
      sendPingAction(now).catch(() => {});
    }
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'hb-ping',
      ts: now,
    });
    evaluateHealthState();
  }, HEARTBEAT_INTERVAL_MS);

  const handleOnline = () => {
    if (hadConnectedPeerInSession && connectedPeers.size === 0) {
      backoffAttempt = 0;
      triggerExponentialReconnect();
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

  // Adaptive Throttling: 50ms (20Hz) normally, relaxed to 120ms on Weak Signal (RTT >= 300ms)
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
    sendCursorAction?.(payload).catch(() => {});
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

    sendPreviewAction?.(preview).catch(() => {});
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
    sendCameraAction?.(payload).catch(() => {});
    localBroadcast?.postMessage({
      sender: tabInstanceId,
      type: 'camera',
      payload,
    });
  }

  // Page & Element Mutations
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

    // Spec Section 5:
    // "Free-Roam & One-Tap Snap-Back: Manually panning or pinching sets isFollowingPeer(false)
    // immediately and displays a floating pill above the dock with a Crosshair icon and label
    // Return to Peer View."
    // Note: if there is an active remote peer camera, manual pan/pinch unfollows peer so user can free-roam;
    // simultaneously if peer is following us, we still broadcast our viewport when we draw or if peer isn't driving.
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
    try {
      room?.leave();
    } catch {
      // Ignore
    }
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
    elementsList,
    elementsMap,
    upsertElement,
    updateElementFields,
    deleteElement,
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
    peerCursor,
    peerStrokePreview,
    peerCamera,
    broadcastCursor,
    broadcastStrokePreview,
    broadcastViewport: () => broadcastViewport(false),
    dispose,
  };
}
