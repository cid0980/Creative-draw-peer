import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { nanoid } from 'nanoid';
import { Trash2 } from 'lucide-solid';
import {
  buildConnectorGeometry,
  buildFreehandPath,
  findNearestEdgeAnchor,
  hitTestElement,
  resolveConnectorEndpoints,
  resolveInkColor,
  resolveStrokeWidth,
} from '../utils/geometry';
import { TextContainerItem } from './TextContainerItem';
import { ShapeContainerItem } from './ShapeContainerItem';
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

export function InfiniteCanvas(props: InfiniteCanvasProps) {
  let rootRef: HTMLDivElement | undefined;

  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [editingId, setEditingId] = createSignal<string | null>(null);

  // Active ephemeral drawing states
  const [activePoints, setActivePoints] = createSignal<StrokePoint[]>([]);
  const [draftShape, setDraftShape] = createSignal<DraftShape | null>(null);
  const [draftConnector, setDraftConnector] = createSignal<DraftConnector | null>(null);
  const [hoverSnapPoint, setHoverSnapPoint] = createSignal<{ x: number; y: number } | null>(
    null
  );

  // Spacebar pan override on desktop
  const [spacePressed, setSpacePressed] = createSignal(false);

  // Multi-touch pointer tracking for 2-finger pinch-zoom/pan simultaneously with 1-finger tool
  const activePointers = new Map<number, { x: number; y: number }>();
  let pinchPrevDist = 0;
  let pinchPrevCenter: { x: number; y: number } | null = null;

  // Interaction mode for primary pointer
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

  // Filtered element lists for clean layered rendering
  const inkElements = createMemo(() =>
    props.workspace.elementsList().filter((e): e is InkElement => e.type === 'ink')
  );
  const connectorElements = createMemo(() =>
    props.workspace
      .elementsList()
      .filter((e): e is ConnectorElement => e.type === 'connector')
  );
  const shapeElements = createMemo(() =>
    props.workspace.elementsList().filter((e): e is ShapeElement => e.type === 'shape')
  );
  const textElements = createMemo(() =>
    props.workspace.elementsList().filter((e): e is TextElement => e.type === 'text')
  );

  // Mobile Keyboard Protection (Section 6):
  // "Focusing a text box on screens narrower than 768px automatically pans the camera upward
  // so the active text box remains centered in the upper 45% of the screen above the on-screen keyboard."
  const handleFocusMobileProtect = (el: { x: number; y: number; width: number; height: number }) => {
    if (window.innerWidth >= 768) return;
    const cam = props.workspace.camera;
    const targetScreenX = window.innerWidth * 0.5;
    const targetScreenY = window.innerHeight * 0.28; // Safely centered within upper 45% of screen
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

  const startElementDrag = (id: string, e: PointerEvent) => {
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
    rootRef?.setPointerCapture(e.pointerId);
  };

  const startElementResize = (id: string, e: PointerEvent) => {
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
    rootRef?.setPointerCapture(e.pointerId);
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

    // Two-finger pinch-zoom & pan gesture takes priority immediately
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

    // Middle mouse button or Spacebar + drag -> Pan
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

    // Blur active text editing when clicking empty canvas
    if (editingId()) {
      const activeEl = document.activeElement as HTMLElement | null;
      activeEl?.blur();
      setEditingId(null);
    }

    if (tool === 'pen') {
      setSelectedId(null);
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
      // 16px screen-space edge snap radius converted to world coordinates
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
      // Check if user clicked on an ink stroke or connector to select it, else pan infinite canvas!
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

    // Two-finger pinch-zoom + pan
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

      // Anchor zoom around pinch midpoint + pan by center delta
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

    // Show subtle 16px edge snap preview indicator when Connector tool is active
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
      const pt: StrokePoint = {
        x: world.x,
        y: world.y,
        pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.5,
      };
      const updated = [...activePoints(), pt];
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
        width: Math.max(96, Math.round(mode.origW + dx)),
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
      if (pts.length > 0) {
        const inkEl: InkElement = {
          id: nanoid(10),
          type: 'ink',
          points: pts,
          colorKey: props.activeColor(),
          weight: props.activeWeight(),
          createdAt: Date.now(),
        };
        props.workspace.upsertElement(inkEl);
      }
      setActivePoints([]);
      props.workspace.broadcastStrokePreview({
        pageId: props.workspace.activePageId(),
        points: [],
        colorKey: props.activeColor(),
        weight: props.activeWeight(),
        active: false,
      });
      mode = { kind: 'none' };
      return;
    }

    if (mode.kind === 'shape' && e.pointerId === mode.pointerId) {
      const draft = draftShape();
      setDraftShape(null);
      if (draft) {
        const finalW = draft.width < 24 ? 156 : Math.round(draft.width);
        const finalH = draft.height < 24 ? 76 : Math.round(draft.height);
        const finalX = draft.width < 24 ? Math.round(draft.startX - finalW / 2) : Math.round(draft.x);
        const finalY = draft.height < 24 ? Math.round(draft.startY - finalH / 2) : Math.round(draft.y);

        const shapeId = nanoid(10);
        const shapeEl: ShapeElement = {
          id: shapeId,
          type: 'shape',
          variant: props.shapeVariant(),
          x: finalX,
          y: finalY,
          width: finalW,
          height: finalH,
          label: '',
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

  // Trackpad pan & Ctrl/Wheel zoom
  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    const cam = props.workspace.camera;

    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 40) {
      // Smooth zoom anchored at cursor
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
      // Two-finger trackpad pan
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

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    onCleanup(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    });
  });

  // Seamless radial-gradient dot grid transformed with the camera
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

  // Selected non-container (ink or connector) delete pill position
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
      const { x1, y1, x2, y2 } = resolveConnectorEndpoints(el, props.workspace.elementsMap());
      return { x: (x1 + x2) / 2 - 16, y: Math.min(y1, y2) - 36 };
    }

    return null;
  });

  return (
    <div
      id="canvas-root"
      ref={rootRef}
      class="relative h-screen w-screen overflow-hidden"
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
      {/* World-Space Transformed SVG Layer for Connectors, Freehand Ink, and Draft Previews */}
      <svg
        class="pointer-events-none absolute top-0 left-0 h-full w-full"
        style={{ overflow: 'visible' }}
      >
        <g
          transform={`translate(${props.workspace.camera.x}, ${props.workspace.camera.y}) scale(${props.workspace.camera.zoom})`}
        >
          {/* Committed Smart Flowchart Connectors */}
          <For each={connectorElements()}>
            {(conn) => {
              const geom = createMemo(() => {
                const pts = resolveConnectorEndpoints(conn, props.workspace.elementsMap());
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

          {/* Committed Perfect-Freehand Ink Strokes */}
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

          {/* Remote Peer Ephemeral Active Stroke Preview */}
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
              const path = () => buildFreehandPath(preview().points, preview().weight);
              const fill = () => resolveInkColor(preview().colorKey, props.isDark());
              return <path d={path()} fill={fill()} fill-opacity="0.82" />;
            }}
          </Show>

          {/* Local Ephemeral Active Freehand Stroke */}
          <Show when={activePoints().length > 0}>
            <path
              d={buildFreehandPath(activePoints(), props.activeWeight())}
              fill={resolveInkColor(props.activeColor(), props.isDark())}
            />
          </Show>

          {/* Draft Flowchart Shape Preview */}
          <Show when={draftShape()}>
            {(ds) => (
              <rect
                x={ds().x}
                y={ds().y}
                width={Math.max(4, ds().width)}
                height={Math.max(4, ds().height)}
                rx={props.shapeVariant() === 'pill' ? Math.min(ds().width, ds().height) / 2 : 8}
                fill="none"
                stroke="var(--accent-local)"
                stroke-width={2 / props.workspace.camera.zoom}
                stroke-dasharray="5 4"
              />
            )}
          </Show>

          {/* Draft Smart Connector Preview */}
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

          {/* 16px Edge-Snap Anchor Highlight Ring */}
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

      {/* World-Space Transformed HTML Layer for Interactive Flowchart Shapes & Movable Text Containers */}
      <div
        class="pointer-events-none absolute top-0 left-0 origin-top-left"
        style={{
          transform: `translate3d(${props.workspace.camera.x}px, ${props.workspace.camera.y}px, 0) scale(${props.workspace.camera.zoom})`,
        }}
      >
        <For each={shapeElements()}>
          {(shape) => (
            <ShapeContainerItem
              element={shape}
              isSelected={() => selectedId() === shape.id}
              isEditing={() => editingId() === shape.id}
              activeTool={props.activeTool}
              isDark={props.isDark}
              zoom={() => props.workspace.camera.zoom}
              onSelect={(id, enterEdit) => {
                setSelectedId(id);
                setEditingId(enterEdit ? id : null);
              }}
              onChangeLabel={(id, label) =>
                props.workspace.updateElementFields(id, { label })
              }
              onStartDrag={startElementDrag}
              onStartResize={startElementResize}
              onDelete={(id) => {
                props.workspace.deleteElement(id);
                setSelectedId(null);
                setEditingId(null);
              }}
              onFocusMobileProtect={handleFocusMobileProtect}
            />
          )}
        </For>

        <For each={textElements()}>
          {(txt) => (
            <TextContainerItem
              element={txt}
              isSelected={() => selectedId() === txt.id}
              isEditing={() => editingId() === txt.id}
              activeTool={props.activeTool}
              isDark={props.isDark}
              zoom={() => props.workspace.camera.zoom}
              onSelect={(id, enterEdit) => {
                setSelectedId(id);
                setEditingId(enterEdit ? id : null);
              }}
              onChangeText={(id, text, autoHeight) =>
                props.workspace.updateElementFields(
                  id,
                  autoHeight ? { text, height: autoHeight } : { text }
                )
              }
              onStartDrag={startElementDrag}
              onStartResize={startElementResize}
              onDelete={(id) => {
                props.workspace.deleteElement(id);
                setSelectedId(null);
                setEditingId(null);
              }}
              onFocusMobileProtect={handleFocusMobileProtect}
            />
          )}
        </For>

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
