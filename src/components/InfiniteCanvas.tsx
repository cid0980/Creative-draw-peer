import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { nanoid } from 'nanoid';
import { Check, Trash2, X } from 'lucide-solid';
import {
  buildConnectorGeometry,
  buildFreehandPath,
  findNearestEdgeAnchor,
  hitTestElement,
  resolveConnectorEndpoints,
  resolveInkColor,
  resolveStrokeWidth,
} from '../utils/geometry';
import { getStampDefinition } from '../utils/stamps';
import {
  getStrokeBounds,
  recognizeAutoShape,
  recognizeHandwrittenLetters,
  recognizeHandwrittenMathOrDigits,
} from '../utils/recognizer';
import { TextContainerItem } from './TextContainerItem';
import { ShapeContainerItem } from './ShapeContainerItem';
import type { PenRecognitionMode } from './BottomDock';
import type { WorkspaceController } from '../store/workspace';
import type {
  ConnectorAnchor,
  ConnectorElement,
  InkColorKey,
  InkElement,
  ShapeElement,
  ShapeVariant,
  StrokePoint,
  StrokeWeight,
  TextElement,
  ToolType,
} from '../types';

interface InfiniteCanvasProps {
  workspace: WorkspaceController;
  activeTool: () => ToolType;
  onSelectTool: (tool: ToolType) => void;
  activeColor: () => InkColorKey;
  activeWeight: () => StrokeWeight;
  shapeVariant: () => ShapeVariant;
  penMode: () => PenRecognitionMode;
  isDark: () => boolean;
}

interface DraftShape {
  startX: number;
  startY: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DraftConnector {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  startAnchor: ConnectorAnchor | null;
  endAnchor: ConnectorAnchor | null;
}

interface LiveRecognitionPreview {
  kind: 'smart-math' | 'smart-text';
  primaryText: string;
  altText: string | null;
  solved: boolean;
  box: { minX: number; minY: number; maxX: number; maxY: number; centerX: number; centerY: number };
}

export function InfiniteCanvas(props: InfiniteCanvasProps) {
  let rootRef: HTMLDivElement | undefined;

  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [editingId, setEditingId] = createSignal<string | null>(null);

  const [activePoints, setActivePoints] = createSignal<StrokePoint[]>([]);
  const [draftShape, setDraftShape] = createSignal<DraftShape | null>(null);
  const [draftConnector, setDraftConnector] = createSignal<DraftConnector | null>(null);
  const [hoverSnapPoint, setHoverSnapPoint] = createSignal<{ x: number; y: number } | null>(
    null
  );
  const [livePreview, setLivePreview] = createSignal<LiveRecognitionPreview | null>(null);

  const [spacePressed, setSpacePressed] = createSignal(false);

  // Track pointer movement timestamp to detect "hold-to-snap" (~320ms pause at stroke end)
  let lastPointerMoveTs = 0;

  // Smart-Math & Smart-Text multi-stroke grouping buffer with Live Preview Pill
  let pendingRecognitionStrokes: Array<{ id: string; points: StrokePoint[] }> = [];
  let pendingRecognitionKind: 'smart-math' | 'smart-text' | null = null;
  let recognitionCommitTimer: number | null = null;

  const clearPendingRecognitionTimer = () => {
    if (recognitionCommitTimer !== null) {
      window.clearTimeout(recognitionCommitTimer);
      recognitionCommitTimer = null;
    }
  };

  const recomputeLiveRecognitionPreview = () => {
    const existingMap = props.workspace.elementsMap();
    const stillPresent = pendingRecognitionStrokes.filter((item) => existingMap[item.id]);
    if (stillPresent.length === 0 || !pendingRecognitionKind) {
      setLivePreview(null);
      return;
    }

    if (pendingRecognitionKind === 'smart-math') {
      const res = recognizeHandwrittenMathOrDigits(stillPresent.map((s) => s.points));
      if (!res || !res.fullText) {
        setLivePreview(null);
        return;
      }
      setLivePreview({
        kind: 'smart-math',
        primaryText: res.fullText,
        altText: res.altFullText,
        solved: res.solvedAnswer !== null,
        box: res.box,
      });
      return;
    }

    if (pendingRecognitionKind === 'smart-text') {
      const res = recognizeHandwrittenLetters(stillPresent.map((s) => s.points));
      if (!res || !res.text) {
        setLivePreview(null);
        return;
      }
      setLivePreview({
        kind: 'smart-text',
        primaryText: res.text,
        altText: res.altText,
        solved: false,
        box: res.box,
      });
    }
  };

  const keepPendingInkWithoutConverting = () => {
    clearPendingRecognitionTimer();
    pendingRecognitionStrokes = [];
    pendingRecognitionKind = null;
    setLivePreview(null);
  };

  const flushPendingRecognitionStrokes = (overrideText?: string) => {
    clearPendingRecognitionTimer();
    setLivePreview(null);
    if (pendingRecognitionStrokes.length === 0 || !pendingRecognitionKind) return;

    const batchStrokes = [...pendingRecognitionStrokes];
    const kind = pendingRecognitionKind;
    pendingRecognitionStrokes = [];
    pendingRecognitionKind = null;

    const existingMap = props.workspace.elementsMap();
    const stillPresent = batchStrokes.filter((item) => existingMap[item.id]);
    if (stillPresent.length === 0) return;

    if (kind === 'smart-math') {
      const recognized = recognizeHandwrittenMathOrDigits(
        stillPresent.map((s) => s.points)
      );
      const chosenText = overrideText ?? recognized?.fullText ?? '';
      if (!recognized || !chosenText) return;

      const hasSolvedAnswer =
        recognized.solvedAnswer !== null || /=\s*-?[0-9]/.test(chosenText);

      props.workspace.deleteElementsBatch(stillPresent.map((s) => s.id));
      const textWidth = Math.max(
        120,
        Math.min(480, chosenText.length * 14 + 36)
      );
      const textEl: TextElement = {
        id: nanoid(10),
        type: 'text',
        x: Math.round(recognized.box.minX),
        y: Math.round(recognized.box.centerY - 22),
        width: textWidth,
        height: 48,
        text: chosenText,
        colorKey: hasSolvedAnswer ? 'cobalt' : props.activeColor(),
        weight: 'bold',
        createdAt: Date.now(),
      };
      props.workspace.upsertElement(textEl);
      return;
    }

    if (kind === 'smart-text') {
      const recognized = recognizeHandwrittenLetters(
        stillPresent.map((s) => s.points)
      );
      const chosenText = overrideText ?? recognized?.text ?? '';
      if (!recognized || !chosenText) return;

      props.workspace.deleteElementsBatch(stillPresent.map((s) => s.id));
      const textWidth = Math.max(
        120,
        Math.min(520, chosenText.length * 13 + 40)
      );
      const textEl: TextElement = {
        id: nanoid(10),
        type: 'text',
        x: Math.round(recognized.box.minX),
        y: Math.round(recognized.box.centerY - 22),
        width: textWidth,
        height: 48,
        text: chosenText,
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        createdAt: Date.now(),
      };
      props.workspace.upsertElement(textEl);
    }
  };

  // Flush pending strokes immediately if user changes tool or penMode
  createEffect(() => {
    const t = props.activeTool();
    const pm = props.penMode();
    if (
      t !== 'pen' ||
      (pm !== 'smart-math' && pm !== 'smart-text') ||
      (pendingRecognitionKind && pendingRecognitionKind !== pm)
    ) {
      if (pendingRecognitionStrokes.length > 0) {
        flushPendingRecognitionStrokes();
      }
    }
  });

  onCleanup(() => clearPendingRecognitionTimer());

  const activePointers = new Map<number, { x: number; y: number }>();
  let pinchPrevDist = 0;
  let pinchPrevCenter: { x: number; y: number } | null = null;

  type InteractionMode =
    | { kind: 'none' }
    | { kind: 'pan'; startClientX: number; startClientY: number; camX: number; camY: number }
    | { kind: 'ink'; pointerId: number }
    | { kind: 'shape'; pointerId: number; startWX: number; startWY: number }
    | {
        kind: 'connector';
        pointerId: number;
        startWX: number;
        startWY: number;
        startAnchor: ConnectorAnchor | null;
      }
    | { kind: 'erase'; pointerId: number }
    | {
        kind: 'drag-element';
        pointerId: number;
        elementId: string;
        startWX: number;
        startWY: number;
        origX: number;
        origY: number;
      }
    | {
        kind: 'resize-element';
        pointerId: number;
        elementId: string;
        startWX: number;
        startWY: number;
        origW: number;
        origH: number;
      };

  let mode: InteractionMode = { kind: 'none' };

  const screenToWorld = (clientX: number, clientY: number) => {
    const cam = props.workspace.camera;
    return {
      x: (clientX - cam.x) / cam.zoom,
      y: (clientY - cam.y) / cam.zoom,
    };
  };

  // Stable ID-array memos so `<For each={shapeIds()}>` and `<For each={textIds()}>`
  // NEVER unmount or recreate `<textarea>` DOM nodes when their x/y/text fields update!
  const shapeIds = createMemo<string[]>((prev = []) => {
    const map = props.workspace.elementsMap();
    const next = props.workspace.elementIds().filter((id) => map[id]?.type === 'shape');
    if (prev.length === next.length && prev.every((v, i) => v === next[i])) {
      return prev;
    }
    return next;
  });

  const textIds = createMemo<string[]>((prev = []) => {
    const map = props.workspace.elementsMap();
    const next = props.workspace.elementIds().filter((id) => map[id]?.type === 'text');
    if (prev.length === next.length && prev.every((v, i) => v === next[i])) {
      return prev;
    }
    return next;
  });

  const inkElements = createMemo(() =>
    props.workspace.elementsList().filter((e): e is InkElement => e.type === 'ink')
  );
  const connectorElements = createMemo(() =>
    props.workspace
      .elementsList()
      .filter((e): e is ConnectorElement => e.type === 'connector')
  );

  // Mobile Keyboard Protection (< 768px) — uses visualViewport height so text stays clearly visible above keyboard
  const handleFocusMobileProtect = (el: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => {
    if (window.innerWidth >= 768) return;
    const adjustToVisibleArea = () => {
      const cam = props.workspace.camera;
      const visibleH = window.visualViewport
        ? window.visualViewport.height
        : window.innerHeight * 0.52;
      const targetScreenX = window.innerWidth * 0.5;
      const targetScreenY = Math.max(88, visibleH * 0.36);
      const centerWX = el.x + el.width / 2;
      const centerWY = el.y + el.height / 2;
      props.workspace.setCameraImmediate(
        {
          x: targetScreenX - centerWX * cam.zoom,
          y: targetScreenY - centerWY * cam.zoom,
        },
        true
      );
    };
    adjustToVisibleArea();
    window.setTimeout(adjustToVisibleArea, 260);
  };

  const blurActiveTextElement = () => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT')) {
      activeEl.blur();
    }
    if (editingId()) {
      setEditingId(null);
    }
  };

  const startElementDrag = (id: string, e: PointerEvent) => {
    e.preventDefault();
    blurActiveTextElement();
    const el = props.workspace.elementsMap()[id];
    if (!el || (el.type !== 'shape' && el.type !== 'text')) return;
    const w = screenToWorld(e.clientX, e.clientY);
    mode = {
      kind: 'drag-element',
      pointerId: e.pointerId,
      elementId: id,
      startWX: w.x,
      startWY: w.y,
      origX: el.x,
      origY: el.y,
    };
    try {
      rootRef?.setPointerCapture(e.pointerId);
    } catch {
      // Fallback: window pointermove/up still tracks pointerId cleanly
    }
  };

  const startElementResize = (id: string, e: PointerEvent) => {
    e.preventDefault();
    blurActiveTextElement();
    const el = props.workspace.elementsMap()[id];
    if (!el || (el.type !== 'shape' && el.type !== 'text')) return;
    const w = screenToWorld(e.clientX, e.clientY);
    mode = {
      kind: 'resize-element',
      pointerId: e.pointerId,
      elementId: id,
      startWX: w.x,
      startWY: w.y,
      origW: el.width,
      origH: el.height,
    };
    try {
      rootRef?.setPointerCapture(e.pointerId);
    } catch {
      // Fallback: window pointermove/up still tracks pointerId cleanly
    }
  };

  const eraseAtPoint = (wx: number, wy: number) => {
    const tolerance = 10 / props.workspace.camera.zoom;
    const list = props.workspace.elementsList();
    const map = props.workspace.elementsMap();
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i];
      if (hitTestElement(wx, wy, el, map, tolerance)) {
        props.workspace.deleteElement(el.id);
        if (selectedId() === el.id) {
          setSelectedId(null);
          setEditingId(null);
        }
        break;
      }
    }
  };

  const cancelActiveDrafts = () => {
    if (mode.kind === 'ink') {
      setActivePoints([]);
      props.workspace.broadcastStrokePreview({
        pageId: props.workspace.activePageId(),
        points: [],
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        active: false,
      });
    }
    setDraftShape(null);
    setDraftConnector(null);
    mode = { kind: 'none' };
  };

  const handlePointerDown = (e: PointerEvent) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      cancelActiveDrafts();
      const pts = Array.from(activePointers.values());
      pinchPrevDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchPrevCenter = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
      return;
    }

    if (activePointers.size > 2) return;

    if (e.button === 1 || (e.button === 0 && spacePressed())) {
      e.preventDefault();
      mode = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        camX: props.workspace.camera.x,
        camY: props.workspace.camera.y,
      };
      rootRef?.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;

    const world = screenToWorld(e.clientX, e.clientY);
    const tool = props.activeTool();

    if (editingId()) {
      const activeEl = document.activeElement as HTMLElement | null;
      activeEl?.blur();
      setEditingId(null);
    }

    if (tool === 'pen') {
      const pm = props.penMode();
      if (
        (pm === 'smart-math' || pm === 'smart-text') &&
        pendingRecognitionStrokes.length > 0
      ) {
        clearPendingRecognitionTimer();
        const prevBox = getStrokeBounds(
          pendingRecognitionStrokes.flatMap((s) => s.points)
        );
        const farVertically =
          Math.abs(world.y - prevBox.centerY) >
          Math.max(pm === 'smart-math' ? 145 : 100, prevBox.height * 2.4);
        const farLeft = world.x < prevBox.minX - 85;
        if (farVertically || farLeft) {
          flushPendingRecognitionStrokes();
        }
      }

      setSelectedId(null);
      lastPointerMoveTs = Date.now();
      const firstPt: StrokePoint = {
        x: world.x,
        y: world.y,
        pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.5,
      };
      setActivePoints([firstPt]);
      mode = { kind: 'ink', pointerId: e.pointerId };
      rootRef?.setPointerCapture(e.pointerId);
      props.workspace.broadcastStrokePreview({
        pageId: props.workspace.activePageId(),
        points: [firstPt],
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        active: true,
      });
      return;
    }

    if (tool === 'shape') {
      setSelectedId(null);
      mode = {
        kind: 'shape',
        pointerId: e.pointerId,
        startWX: world.x,
        startWY: world.y,
      };
      setDraftShape({
        startX: world.x,
        startY: world.y,
        x: world.x,
        y: world.y,
        width: 0,
        height: 0,
      });
      rootRef?.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'connector') {
      setSelectedId(null);
      const snapRadiusWorld = 16 / props.workspace.camera.zoom;
      const snap = findNearestEdgeAnchor(
        world.x,
        world.y,
        props.workspace.elementsList(),
        snapRadiusWorld
      );
      const sx = snap ? snap.x : world.x;
      const sy = snap ? snap.y : world.y;

      mode = {
        kind: 'connector',
        pointerId: e.pointerId,
        startWX: sx,
        startWY: sy,
        startAnchor: snap ? snap.anchor : null,
      };
      setDraftConnector({
        startX: sx,
        startY: sy,
        endX: sx,
        endY: sy,
        startAnchor: snap ? snap.anchor : null,
        endAnchor: null,
      });
      rootRef?.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'text') {
      const id = nanoid(10);
      const newText: TextElement = {
        id,
        type: 'text',
        x: Math.round(world.x),
        y: Math.round(world.y - 14),
        width: 220,
        height: 48,
        text: '',
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        createdAt: Date.now(),
      };
      props.workspace.upsertElement(newText);
      setSelectedId(id);
      setEditingId(id);
      props.onSelectTool('select');
      requestAnimationFrame(() => {
        const textareas = rootRef?.querySelectorAll('textarea');
        if (textareas && textareas.length > 0) {
          const last = textareas[textareas.length - 1] as HTMLTextAreaElement;
          last.focus();
        }
      });
      return;
    }

    if (tool === 'eraser') {
      mode = { kind: 'erase', pointerId: e.pointerId };
      eraseAtPoint(world.x, world.y);
      rootRef?.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'select') {
      const tolerance = 8 / props.workspace.camera.zoom;
      const list = props.workspace.elementsList();
      const map = props.workspace.elementsMap();
      let hitId: string | null = null;
      for (let i = list.length - 1; i >= 0; i--) {
        const el = list[i];
        if (hitTestElement(world.x, world.y, el, map, tolerance)) {
          hitId = el.id;
          break;
        }
      }

      if (hitId) {
        setSelectedId(hitId);
        const hitEl = map[hitId];
        if (hitEl && (hitEl.type === 'shape' || hitEl.type === 'text')) {
          startElementDrag(hitId, e);
        }
      } else {
        setSelectedId(null);
        mode = {
          kind: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          camX: props.workspace.camera.x,
          camY: props.workspace.camera.y,
        };
        rootRef?.setPointerCapture(e.pointerId);
      }
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.size === 2 && pinchPrevCenter) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const center = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };

      const cam = props.workspace.camera;
      const scaleFactor = pinchPrevDist > 10 ? dist / pinchPrevDist : 1;
      const nextZoom = Math.max(0.2, Math.min(4.0, cam.zoom * scaleFactor));

      const worldMidX = (pinchPrevCenter.x - cam.x) / cam.zoom;
      const worldMidY = (pinchPrevCenter.y - cam.y) / cam.zoom;

      const nextX = center.x - worldMidX * nextZoom;
      const nextY = center.y - worldMidY * nextZoom;

      props.workspace.setCameraImmediate(
        { x: nextX, y: nextY, zoom: nextZoom },
        true
      );

      pinchPrevDist = dist;
      pinchPrevCenter = center;
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);
    props.workspace.broadcastCursor(world.x, world.y, true);

    if (props.activeTool() === 'connector') {
      const snapRadiusWorld = 16 / props.workspace.camera.zoom;
      const excludeId =
        mode.kind === 'connector' && mode.startAnchor
          ? mode.startAnchor.elementId
          : undefined;
      const snap = findNearestEdgeAnchor(
        world.x,
        world.y,
        props.workspace.elementsList(),
        snapRadiusWorld,
        excludeId
      );
      setHoverSnapPoint(snap ? { x: snap.x, y: snap.y } : null);
    } else if (hoverSnapPoint()) {
      setHoverSnapPoint(null);
    }

    if (mode.kind === 'none') return;

    if (mode.kind === 'pan') {
      const dx = e.clientX - mode.startClientX;
      const dy = e.clientY - mode.startClientY;
      props.workspace.setCameraImmediate(
        { x: mode.camX + dx, y: mode.camY + dy },
        true
      );
      return;
    }

    if (mode.kind === 'ink' && e.pointerId === mode.pointerId) {
      const prevList = activePoints();
      const prevPt = prevList[prevList.length - 1];
      if (!prevPt || Math.hypot(world.x - prevPt.x, world.y - prevPt.y) > 1.5) {
        lastPointerMoveTs = Date.now();
      }

      const pt: StrokePoint = {
        x: world.x,
        y: world.y,
        pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.5,
      };
      const updated = [...prevList, pt];
      setActivePoints(updated);
      props.workspace.broadcastStrokePreview({
        pageId: props.workspace.activePageId(),
        points: updated,
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        active: true,
      });
      return;
    }

    if (mode.kind === 'shape' && e.pointerId === mode.pointerId) {
      const x = Math.min(mode.startWX, world.x);
      const y = Math.min(mode.startWY, world.y);
      const width = Math.abs(world.x - mode.startWX);
      const height = Math.abs(world.y - mode.startWY);
      setDraftShape({
        startX: mode.startWX,
        startY: mode.startWY,
        x,
        y,
        width,
        height,
      });
      return;
    }

    if (mode.kind === 'connector' && e.pointerId === mode.pointerId) {
      const snapRadiusWorld = 16 / props.workspace.camera.zoom;
      const excludeId = mode.startAnchor ? mode.startAnchor.elementId : undefined;
      const snap = findNearestEdgeAnchor(
        world.x,
        world.y,
        props.workspace.elementsList(),
        snapRadiusWorld,
        excludeId
      );
      setDraftConnector({
        startX: mode.startWX,
        startY: mode.startWY,
        endX: snap ? snap.x : world.x,
        endY: snap ? snap.y : world.y,
        startAnchor: mode.startAnchor,
        endAnchor: snap ? snap.anchor : null,
      });
      return;
    }

    if (mode.kind === 'erase' && e.pointerId === mode.pointerId) {
      eraseAtPoint(world.x, world.y);
      return;
    }

    if (mode.kind === 'drag-element' && e.pointerId === mode.pointerId) {
      const dx = world.x - mode.startWX;
      const dy = world.y - mode.startWY;
      props.workspace.updateElementFields(mode.elementId, {
        x: Math.round(mode.origX + dx),
        y: Math.round(mode.origY + dy),
      });
      return;
    }

    if (mode.kind === 'resize-element' && e.pointerId === mode.pointerId) {
      const dx = world.x - mode.startWX;
      const dy = world.y - mode.startWY;
      props.workspace.updateElementFields(mode.elementId, {
        width: Math.max(64, Math.round(mode.origW + dx)),
        height: Math.max(44, Math.round(mode.origH + dy)),
      });
    }
  };

  const handlePointerUpOrCancel = (e: PointerEvent) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      pinchPrevDist = 0;
      pinchPrevCenter = null;
    }

    if (mode.kind === 'ink' && e.pointerId === mode.pointerId) {
      const pts = activePoints();
      const heldAtEnd = Date.now() - lastPointerMoveTs >= 320;
      const currentPenMode = props.penMode();

      setActivePoints([]);
      props.workspace.broadcastStrokePreview({
        pageId: props.workspace.activePageId(),
        points: [],
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        active: false,
      });
      mode = { kind: 'none' };

      if (pts.length === 0) return;

      // 1. Check Auto-Shape Recognition (active when penMode === 'auto-shape' OR user pauses 320ms at end of stroke!)
      if (currentPenMode === 'auto-shape' || (currentPenMode === 'freehand' && heldAtEnd)) {
        const recognized = recognizeAutoShape(
          pts,
          currentPenMode === 'auto-shape' ? true : heldAtEnd
        );
        if (recognized) {
          if (recognized.kind === 'shape') {
            const shapeEl: ShapeElement = {
              id: nanoid(10),
              type: 'shape',
              variant: recognized.variant,
              x: recognized.x,
              y: recognized.y,
              width: recognized.width,
              height: recognized.height,
              label: '',
              colorKey: props.activeColor(),
              weight: props.activeWeight(),
              createdAt: Date.now(),
            };
            props.workspace.upsertElement(shapeEl);
            return;
          }
          if (recognized.kind === 'line') {
            const connEl: ConnectorElement = {
              id: nanoid(10),
              type: 'connector',
              startX: Math.round(recognized.x1),
              startY: Math.round(recognized.y1),
              endX: Math.round(recognized.x2),
              endY: Math.round(recognized.y2),
              startAnchor: null,
              endAnchor: null,
              colorKey: props.activeColor(),
              weight: props.activeWeight(),
              createdAt: Date.now(),
            };
            props.workspace.upsertElement(connEl);
            return;
          }
        }
      }

      // 2. Commit normal stroke
      const strokeId = nanoid(10);
      const inkEl: InkElement = {
        id: strokeId,
        type: 'ink',
        points: pts,
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        createdAt: Date.now(),
      };
      props.workspace.upsertElement(inkEl);

      // 3. If in Smart-Math or Smart-Text Handwriting mode, buffer stroke, update Live Preview Pill, and schedule calm auto-apply
      if (currentPenMode === 'smart-math' || currentPenMode === 'smart-text') {
        pendingRecognitionKind = currentPenMode;
        pendingRecognitionStrokes.push({ id: strokeId, points: pts });
        recomputeLiveRecognitionPreview();
        clearPendingRecognitionTimer();
        recognitionCommitTimer = window.setTimeout(
          () => {
            flushPendingRecognitionStrokes();
          },
          currentPenMode === 'smart-text' ? 2400 : 2300
        );
      }

      return;
    }

    if (mode.kind === 'shape' && e.pointerId === mode.pointerId) {
      const draft = draftShape();
      setDraftShape(null);
      if (draft) {
        const def = getStampDefinition(props.shapeVariant());
        const isTap = draft.width < 20 && draft.height < 20;
        const finalW = isTap ? def.defaultWidth : Math.max(48, Math.round(draft.width));
        const finalH = isTap ? def.defaultHeight : Math.max(44, Math.round(draft.height));
        const finalX = isTap
          ? Math.round(draft.startX - finalW / 2)
          : Math.round(draft.x);
        const finalY = isTap
          ? Math.round(draft.startY - finalH / 2)
          : Math.round(draft.y);

        const shapeId = nanoid(10);
        const shapeEl: ShapeElement = {
          id: shapeId,
          type: 'shape',
          variant: props.shapeVariant(),
          x: finalX,
          y: finalY,
          width: finalW,
          height: finalH,
          label: def.defaultLabel,
          colorKey: props.activeColor(),
          weight: props.activeWeight(),
          createdAt: Date.now(),
        };
        props.workspace.upsertElement(shapeEl);
        setSelectedId(shapeId);
        props.onSelectTool('select');
      }
      mode = { kind: 'none' };
      return;
    }

    if (mode.kind === 'connector' && e.pointerId === mode.pointerId) {
      const draft = draftConnector();
      setDraftConnector(null);
      if (draft && Math.hypot(draft.endX - draft.startX, draft.endY - draft.startY) > 10) {
        const connEl: ConnectorElement = {
          id: nanoid(10),
          type: 'connector',
          startX: Math.round(draft.startX),
          startY: Math.round(draft.startY),
          endX: Math.round(draft.endX),
          endY: Math.round(draft.endY),
          startAnchor: draft.startAnchor,
          endAnchor: draft.endAnchor,
          colorKey: props.activeColor(),
          weight: props.activeWeight(),
          createdAt: Date.now(),
        };
        props.workspace.upsertElement(connEl);
      }
      mode = { kind: 'none' };
      return;
    }

    if (
      mode.kind === 'pan' ||
      mode.kind === 'erase' ||
      mode.kind === 'drag-element' ||
      mode.kind === 'resize-element'
    ) {
      mode = { kind: 'none' };
    }
  };

  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    const cam = props.workspace.camera;

    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 40) {
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextZoom = Math.max(0.2, Math.min(4.0, cam.zoom * factor));
      const wx = (e.clientX - cam.x) / cam.zoom;
      const wy = (e.clientY - cam.y) / cam.zoom;
      props.workspace.setCameraImmediate(
        {
          x: e.clientX - wx * nextZoom,
          y: e.clientY - wy * nextZoom,
          zoom: nextZoom,
        },
        true
      );
    } else {
      props.workspace.setCameraImmediate(
        {
          x: cam.x - e.deltaX,
          y: cam.y - e.deltaY,
        },
        true
      );
    }
  };

  onMount(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT');

      if (e.code === 'Space' && !isTyping) {
        setSpacePressed(true);
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isTyping) {
        e.preventDefault();
        props.workspace.undo();
        return;
      }

      if (isTyping) {
        if (e.key === 'Escape') {
          target.blur();
          setEditingId(null);
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId()) {
        e.preventDefault();
        props.workspace.deleteElement(selectedId()!);
        setSelectedId(null);
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'v':
          props.onSelectTool('select');
          break;
        case 'p':
          props.onSelectTool('pen');
          break;
        case 's':
          props.onSelectTool('shape');
          break;
        case 'c':
          props.onSelectTool('connector');
          break;
        case 't':
          props.onSelectTool('text');
          break;
        case 'e':
          props.onSelectTool('eraser');
          break;
        case 'escape':
          setSelectedId(null);
          setEditingId(null);
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    const onGlobalPointerMove = (e: PointerEvent) => {
      if (
        (mode.kind === 'drag-element' || mode.kind === 'resize-element') &&
        e.pointerId === mode.pointerId &&
        e.target !== rootRef &&
        !rootRef?.contains(e.target as Node | null)
      ) {
        handlePointerMove(e);
      }
    };

    const onGlobalPointerUp = (e: PointerEvent) => {
      if (
        (mode.kind === 'drag-element' || mode.kind === 'resize-element') &&
        e.pointerId === mode.pointerId
      ) {
        handlePointerUpOrCancel(e);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', onGlobalPointerMove);
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerUp);
    onCleanup(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onGlobalPointerMove);
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);
    });
  });

  const gridStyle = () => {
    const cam = props.workspace.camera;
    const spacing = 24 * cam.zoom;
    const dotRadius = Math.max(0.9, Math.min(2.2, 1.25 * cam.zoom));
    return {
      'background-image': `radial-gradient(circle, var(--dot-grid) ${dotRadius.toFixed(2)}px, transparent ${dotRadius.toFixed(2)}px)`,
      'background-size': `${spacing.toFixed(2)}px ${spacing.toFixed(2)}px`,
      'background-position': `${cam.x.toFixed(2)}px ${cam.y.toFixed(2)}px`,
    };
  };

  const cursorStyle = () => {
    if (spacePressed()) return 'grab';
    switch (props.activeTool()) {
      case 'pen':
      case 'shape':
      case 'connector':
        return 'crosshair';
      case 'text':
        return 'text';
      case 'eraser':
        return 'cell';
      case 'select':
      default:
        return 'default';
    }
  };

  const selectedVectorDeletePos = createMemo(() => {
    const id = selectedId();
    if (!id) return null;
    const el = props.workspace.elementsMap()[id];
    if (!el || el.type === 'shape' || el.type === 'text') return null;

    if (el.type === 'ink' && el.points.length > 0) {
      let minX = Infinity;
      let minY = Infinity;
      for (const p of el.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
      }
      return { x: minX, y: minY - 36 };
    }

    if (el.type === 'connector') {
      const { x1, y1, x2, y2 } = resolveConnectorEndpoints(
        el,
        props.workspace.elementsMap()
      );
      return { x: (x1 + x2) / 2 - 16, y: Math.min(y1, y2) - 36 };
    }

    return null;
  });

  return (
    <div
      id="canvas-root"
      ref={rootRef}
      class="relative overflow-hidden"
      style={{
        ...gridStyle(),
        cursor: cursorStyle(),
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onPointerLeave={() => props.workspace.broadcastCursor(0, 0, false)}
      onWheel={handleWheel}
    >
      {/* World-Space Transformed SVG Layer */}
      <svg
        class="pointer-events-none absolute top-0 left-0 h-full w-full"
        style={{ overflow: 'visible' }}
      >
        <g
          transform={`translate(${props.workspace.camera.x}, ${props.workspace.camera.y}) scale(${props.workspace.camera.zoom})`}
        >
          {/* Smart Connectors */}
          <For each={connectorElements()}>
            {(conn) => {
              const geom = createMemo(() => {
                const pts = resolveConnectorEndpoints(
                  conn,
                  props.workspace.elementsMap()
                );
                return {
                  pts,
                  ...buildConnectorGeometry(
                    pts.x1,
                    pts.y1,
                    pts.x2,
                    pts.y2,
                    conn.startAnchor?.side,
                    conn.endAnchor?.side
                  ),
                };
              });
              const color = () => resolveInkColor(conn.colorKey, props.isDark());
              const sw = () => resolveStrokeWidth(conn.weight);
              const isSel = () => selectedId() === conn.id;

              return (
                <g>
                  <Show when={isSel()}>
                    <path
                      d={geom().path}
                      fill="none"
                      stroke="var(--accent-local)"
                      stroke-width={sw() + 5}
                      stroke-opacity="0.25"
                      stroke-linecap="round"
                    />
                  </Show>
                  <path
                    d={geom().path}
                    fill="none"
                    stroke={color()}
                    stroke-width={sw()}
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                  <Show when={geom().arrowHead}>
                    <path
                      d={geom().arrowHead}
                      fill="none"
                      stroke={color()}
                      stroke-width={sw()}
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </Show>
                </g>
              );
            }}
          </For>

          {/* Perfect-Freehand Ink Strokes */}
          <For each={inkElements()}>
            {(stroke) => {
              const pathData = createMemo(() =>
                buildFreehandPath(stroke.points, stroke.weight)
              );
              const fill = () => resolveInkColor(stroke.colorKey, props.isDark());
              const isSel = () => selectedId() === stroke.id;
              return (
                <g>
                  <Show when={isSel()}>
                    <path
                      d={pathData()}
                      fill="none"
                      stroke="var(--accent-local)"
                      stroke-width="4"
                      stroke-opacity="0.35"
                    />
                  </Show>
                  <path d={pathData()} fill={fill()} />
                </g>
              );
            }}
          </For>

          {/* Remote Peer Ephemeral Stroke Preview */}
          <Show
            when={
              props.workspace.peerStrokePreview() &&
              props.workspace.peerStrokePreview()!.pageId ===
                props.workspace.activePageId() &&
              props.workspace.peerStrokePreview()!.points.length > 0
            }
          >
            {(_) => {
              const preview = () => props.workspace.peerStrokePreview()!;
              const path = () =>
                buildFreehandPath(preview().points, preview().weight);
              const fill = () => resolveInkColor(preview().colorKey, props.isDark());
              return <path d={path()} fill={fill()} fill-opacity="0.82" />;
            }}
          </Show>

          {/* Local Ephemeral Stroke */}
          <Show when={activePoints().length > 0}>
            <path
              d={buildFreehandPath(activePoints(), props.activeWeight())}
              fill={resolveInkColor(props.activeColor(), props.isDark())}
            />
          </Show>

          {/* Draft Shape Bounding Preview */}
          <Show when={draftShape()}>
            {(ds) => (
              <rect
                x={ds().x}
                y={ds().y}
                width={Math.max(4, ds().width)}
                height={Math.max(4, ds().height)}
                rx="8"
                fill="none"
                stroke="var(--accent-local)"
                stroke-width={2 / props.workspace.camera.zoom}
                stroke-dasharray="5 4"
              />
            )}
          </Show>

          {/* Draft Connector Preview */}
          <Show when={draftConnector()}>
            {(dc) => {
              const g = () =>
                buildConnectorGeometry(
                  dc().startX,
                  dc().startY,
                  dc().endX,
                  dc().endY,
                  dc().startAnchor?.side,
                  dc().endAnchor?.side
                );
              return (
                <g>
                  <path
                    d={g().path}
                    fill="none"
                    stroke="var(--accent-local)"
                    stroke-width={resolveStrokeWidth(props.activeWeight())}
                    stroke-dasharray="6 4"
                    stroke-linecap="round"
                  />
                  <Show when={g().arrowHead}>
                    <path
                      d={g().arrowHead}
                      fill="none"
                      stroke="var(--accent-local)"
                      stroke-width={resolveStrokeWidth(props.activeWeight())}
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </Show>
                  <Show when={dc().endAnchor}>
                    <circle
                      cx={dc().endX}
                      cy={dc().endY}
                      r={5 / props.workspace.camera.zoom}
                      fill="var(--accent-local)"
                    />
                  </Show>
                </g>
              );
            }}
          </Show>

          {/* 16px Edge-Snap Highlight */}
          <Show when={hoverSnapPoint()}>
            {(pt) => (
              <circle
                cx={pt().x}
                cy={pt().y}
                r={5.5 / props.workspace.camera.zoom}
                fill="var(--bg-canvas)"
                stroke="var(--accent-local)"
                stroke-width={2 / props.workspace.camera.zoom}
              />
            )}
          </Show>
        </g>
      </svg>

      {/* World-Space Transformed HTML Layer (Stably keyed by string ID so textareas never lose focus!) */}
      <div
        class="pointer-events-none absolute top-0 left-0 origin-top-left"
        style={{
          transform: `translate3d(${props.workspace.camera.x}px, ${props.workspace.camera.y}px, 0) scale(${props.workspace.camera.zoom})`,
        }}
      >
        <For each={shapeIds()}>
          {(id) => (
            <ShapeContainerItem
              element={() =>
                props.workspace.elementsMap()[id] as ShapeElement | undefined
              }
              isSelected={() => selectedId() === id}
              isEditing={() => editingId() === id}
              activeTool={props.activeTool}
              isDark={props.isDark}
              zoom={() => props.workspace.camera.zoom}
              onSelect={(selId, enterEdit) => {
                setSelectedId(selId);
                setEditingId(enterEdit ? selId : null);
              }}
              onChangeLabel={(selId, label) =>
                props.workspace.updateElementFields(selId, { label })
              }
              onStartDrag={startElementDrag}
              onStartResize={startElementResize}
              onDelete={(selId) => {
                props.workspace.deleteElement(selId);
                setSelectedId(null);
                setEditingId(null);
              }}
              onFocusMobileProtect={handleFocusMobileProtect}
            />
          )}
        </For>

        <For each={textIds()}>
          {(id) => (
            <TextContainerItem
              element={() =>
                props.workspace.elementsMap()[id] as TextElement | undefined
              }
              isSelected={() => selectedId() === id}
              isEditing={() => editingId() === id}
              activeTool={props.activeTool}
              isDark={props.isDark}
              zoom={() => props.workspace.camera.zoom}
              onSelect={(selId, enterEdit) => {
                setSelectedId(selId);
                setEditingId(enterEdit ? selId : null);
              }}
              onChangeText={(selId, text, autoHeight) =>
                props.workspace.updateElementFields(
                  selId,
                  autoHeight ? { text, height: autoHeight } : { text }
                )
              }
              onStartDrag={startElementDrag}
              onStartResize={startElementResize}
              onDelete={(selId) => {
                props.workspace.deleteElement(selId);
                setSelectedId(null);
                setEditingId(null);
              }}
              onFocusMobileProtect={handleFocusMobileProtect}
            />
          )}
        </For>

        {/* Live Floating Handwriting Recognition Preview Pill */}
        <Show when={livePreview()}>
          {(preview) => (
            <div
              class="studio-island pointer-events-auto absolute flex items-center gap-1.5 rounded-full px-2.5 py-1 shadow-lg"
              style={{
                transform: `translate3d(${Math.round(
                  preview().box.minX
                )}px, ${Math.round(preview().box.minY - 12)}px, 0) scale(${Math.min(
                  1.35,
                  Math.max(0.72, 1 / props.workspace.camera.zoom)
                )})`,
                'transform-origin': 'bottom left',
                'z-index': '45',
                border: preview().solved
                  ? '1px solid rgba(37, 99, 235, 0.45)'
                  : 'var(--border-hairline)',
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {/* Primary Candidate - One-Tap Apply */}
              <button
                type="button"
                class="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors"
                style={{
                  background: 'var(--accent-local)',
                  color: '#FFFFFF',
                  'font-family':
                    preview().kind === 'smart-math'
                      ? "'JetBrains Mono', monospace"
                      : "'Plus Jakarta Sans', sans-serif",
                }}
                onClick={() => flushPendingRecognitionStrokes(preview().primaryText)}
                title="Apply recognized text now"
              >
                <Check size={12} strokeWidth={2.25} />
                <span class="max-w-[220px] truncate">{preview().primaryText}</span>
              </button>

              {/* Top-2 Alternative Candidate (when available) */}
              <Show when={preview().altText}>
                {(alt) => (
                  <button
                    type="button"
                    class="rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors"
                    style={{
                      background: 'var(--bg-control-hover)',
                      color: 'var(--text-primary)',
                      border: 'var(--border-hairline)',
                      'font-family':
                        preview().kind === 'smart-math'
                          ? "'JetBrains Mono', monospace"
                          : "'Plus Jakarta Sans', sans-serif",
                    }}
                    onClick={() => flushPendingRecognitionStrokes(alt())}
                    title="Use second-best match instead"
                  >
                    <span class="opacity-60">or </span>
                    <span class="max-w-[160px] truncate">{alt()}</span>
                  </button>
                )}
              </Show>

              {/* Keep Raw Ink without Converting */}
              <button
                type="button"
                class="studio-btn h-6 w-6 rounded-full"
                style={{ color: 'var(--text-muted)' }}
                onClick={keepPendingInkWithoutConverting}
                title="Keep raw ink strokes"
                aria-label="Keep raw ink strokes"
              >
                <X size={12} strokeWidth={2} />
              </button>
            </div>
          )}
        </Show>

        {/* Delete Button for selected Ink Stroke or Connector */}
        <Show when={selectedVectorDeletePos()}>
          {(pos) => (
            <div
              class="studio-island pointer-events-auto absolute flex items-center rounded-md p-1"
              style={{
                transform: `translate3d(${pos().x}px, ${pos().y}px, 0) scale(${Math.min(
                  1.4,
                  Math.max(0.75, 1 / props.workspace.camera.zoom)
                )})`,
                'transform-origin': 'bottom left',
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                class="studio-btn h-6 w-6"
                style={{ color: '#E11D48' }}
                onClick={() => {
                  if (selectedId()) {
                    props.workspace.deleteElement(selectedId()!);
                    setSelectedId(null);
                  }
                }}
                title="Delete element"
                aria-label="Delete element"
              >
                <Trash2 size={13} strokeWidth={1.75} />
              </button>
            </div>
          )}
        </Show>
      </div>
    </div>
  );
}
