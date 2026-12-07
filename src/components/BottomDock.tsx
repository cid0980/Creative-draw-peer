import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import {
  ALargeSmall,
  ArrowUpRight,
  Atom,
  Calculator,
  Compass,
  Crosshair,
  Delete,
  Download,
  Eraser,
  FlaskConical,
  GripHorizontal,
  MousePointer2,
  Pen,
  Shapes,
  Sparkles,
  Square,
  Type,
  Undo2,
  X,
} from 'lucide-solid';
import { INK_SWATCHES, resolveInkColor } from '../utils/geometry';
import { STAMP_CATALOG } from '../utils/stamps';
import { evaluateMathExpression } from '../utils/recognizer';
import { StampSvg } from './StampSvg';
import type {
  InkColorKey,
  ShapeVariant,
  StampCategory,
  StrokeWeight,
  ToolType,
} from '../types';

export type PenRecognitionMode = 'freehand' | 'auto-shape' | 'smart-math' | 'smart-text';

interface BottomDockProps {
  activeTool: () => ToolType;
  onSelectTool: (tool: ToolType) => void;
  activeColor: () => InkColorKey;
  onSelectColor: (color: InkColorKey) => void;
  activeWeight: () => StrokeWeight;
  onSelectWeight: (weight: StrokeWeight) => void;
  shapeVariant: () => ShapeVariant;
  onSelectShapeVariant: (variant: ShapeVariant) => void;
  penMode: () => PenRecognitionMode;
  onSelectPenMode: (mode: PenRecognitionMode) => void;
  onInsertEquation: (fullText: string) => void;
  canUndo: () => boolean;
  onUndo: () => void;
  isDark: () => boolean;
  showSnapBack: () => boolean;
  onSnapBack: () => void;
  showInstallBanner: () => boolean;
  onInstallPwa: () => void;
  onDismissInstallBanner: () => void;
}

export function BottomDock(props: BottomDockProps) {
  const [libraryOpen, setLibraryOpen] = createSignal(false);
  const [mathModalOpen, setMathModalOpen] = createSignal(false);
  const [activeCategory, setActiveCategory] = createSignal<StampCategory>('shapes');
  const [mathInput, setMathInput] = createSignal('');
  const [keyboardOffsetPx, setKeyboardOffsetPx] = createSignal(0);
  const [calcDragOffset, setCalcDragOffset] = createSignal({ x: 0, y: 0 });
  let mathInputRef: HTMLInputElement | undefined;
  let calcDragState: {
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null = null;

  const startCalcDrag = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const cur = calcDragOffset();
    calcDragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
    };
  };

  // Track Android / iOS on-screen virtual keyboard height + draggable Calculator card
  onMount(() => {
    const onGlobalMove = (e: PointerEvent) => {
      if (!calcDragState || e.pointerId !== calcDragState.pointerId) return;
      const dx = e.clientX - calcDragState.startX;
      const dy = e.clientY - calcDragState.startY;
      const maxX = Math.max(24, window.innerWidth / 2 - 40);
      const maxY = Math.max(120, window.innerHeight - 280);
      setCalcDragOffset({
        x: Math.max(-maxX, Math.min(maxX, Math.round(calcDragState.origX + dx))),
        y: Math.max(-8, Math.min(maxY, Math.round(calcDragState.origY + dy))),
      });
    };
    const onGlobalUp = (e: PointerEvent) => {
      if (calcDragState && e.pointerId === calcDragState.pointerId) {
        calcDragState = null;
      }
    };
    window.addEventListener('pointermove', onGlobalMove);
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);

    const vv = window.visualViewport;
    if (!vv) {
      onCleanup(() => {
        window.removeEventListener('pointermove', onGlobalMove);
        window.removeEventListener('pointerup', onGlobalUp);
        window.removeEventListener('pointercancel', onGlobalUp);
      });
      return;
    }

    const updateKeyboardOffset = () => {
      const occluded = Math.max(
        0,
        Math.round(window.innerHeight - vv.height - vv.offsetTop)
      );
      setKeyboardOffsetPx(occluded > 40 ? occluded : 0);
    };

    vv.addEventListener('resize', updateKeyboardOffset);
    vv.addEventListener('scroll', updateKeyboardOffset);
    onCleanup(() => {
      window.removeEventListener('pointermove', onGlobalMove);
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
      vv.removeEventListener('resize', updateKeyboardOffset);
      vv.removeEventListener('scroll', updateKeyboardOffset);
    });
  });

  const showContextualSubPill = () => {
    const t = props.activeTool();
    return t === 'pen' || t === 'shape' || t === 'text' || t === 'connector';
  };

  const categoryStamps = createMemo(() =>
    STAMP_CATALOG.filter((s) => s.category === activeCategory())
  );

  const mathPreviewAnswer = createMemo(() => {
    const raw = mathInput().trim();
    if (!raw) return null;
    return evaluateMathExpression(raw);
  });

  const handleInsertCalculatedMath = (e: Event) => {
    e.preventDefault();
    const raw = mathInput().trim().replace(/=+$/, '').trim();
    if (!raw) return;
    const ans = evaluateMathExpression(raw);
    const formatted = ans !== null ? `${raw} = ${ans}` : raw;
    props.onInsertEquation(formatted);
    setMathInput('');
    setMathModalOpen(false);
  };

  const quickMathTokens = ['+', '-', '×', '÷', '√(', '^', '(', ')', 'pi', 'sin(', 'cos(', 'log('];
  const keypadDigits = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.'];

  const tools: Array<{ id: ToolType; label: string; renderIcon: () => any }> = [
    {
      id: 'select',
      label: 'Select and Move (V)',
      renderIcon: () => <MousePointer2 size={18} strokeWidth={1.75} />,
    },
    {
      id: 'pen',
      label: 'Pen and Smart Ink (P)',
      renderIcon: () => <Pen size={18} strokeWidth={1.75} />,
    },
    {
      id: 'shape',
      label: 'Shapes, Math, Physics and Chemistry Library (S)',
      renderIcon: () => <Shapes size={18} strokeWidth={1.75} />,
    },
    {
      id: 'connector',
      label: 'Smart Connector (C)',
      renderIcon: () => <ArrowUpRight size={18} strokeWidth={1.75} />,
    },
    {
      id: 'text',
      label: 'Movable Text Box (T)',
      renderIcon: () => <Type size={18} strokeWidth={1.75} />,
    },
    {
      id: 'eraser',
      label: 'Eraser (E)',
      renderIcon: () => <Eraser size={18} strokeWidth={1.75} />,
    },
  ];

  return (
    <>
      {/* Opaque, Draggable Equation Calculator Card (Stays above keyboard, never bleeds canvas text through!) */}
      <Show when={mathModalOpen()}>
        <div
          class="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3"
          style={{
            'padding-top': 'max(56px, calc(env(safe-area-inset-top, 10px) + 48px))',
          }}
          onPointerDown={() => setMathModalOpen(false)}
        >
          <div
            class="studio-modal pointer-events-auto w-full max-w-[360px] rounded-2xl p-3.5"
            style={{
              transform: `translate3d(${calcDragOffset().x}px, ${calcDragOffset().y}px, 0)`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Single-Line Draggable Header Bar */}
            <div
              class="mb-2.5 flex items-center justify-between gap-2 select-none"
              style={{ cursor: 'grab', 'touch-action': 'none' }}
              onPointerDown={startCalcDrag}
            >
              <div class="flex min-w-0 items-center gap-1.5">
                <GripHorizontal
                  size={14}
                  strokeWidth={1.75}
                  class="shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                />
                <span class="truncate text-[13px] font-semibold">
                  Equation Calculator
                </span>
              </div>

              <div class="flex shrink-0 items-center gap-1.5">
                <Show when={mathPreviewAnswer() !== null}>
                  <span
                    class="studio-mono rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      'background-color': 'var(--bg-control-active)',
                      color: 'var(--accent-local)',
                    }}
                  >
                    = {mathPreviewAnswer()}
                  </span>
                </Show>
                <button
                  type="button"
                  class="studio-btn h-6 w-6"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setMathModalOpen(false)}
                  aria-label="Close calculator"
                >
                  <X size={14} strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <form onSubmit={handleInsertCalculatedMath} class="flex flex-col gap-2">
              <div class="flex items-center gap-1.5">
                <input
                  ref={mathInputRef}
                  type="text"
                  value={mathInput()}
                  onInput={(e) => setMathInput(e.currentTarget.value)}
                  placeholder="Type or tap: 24/3, sqrt(144)"
                  class="studio-input min-w-0 flex-1 text-[14px]"
                />
                <button
                  type="button"
                  class="studio-btn h-9 w-9 shrink-0"
                  style={{ border: 'var(--border-hairline)' }}
                  onClick={() => setMathInput((prev) => prev.slice(0, -1))}
                  title="Backspace"
                  aria-label="Backspace"
                >
                  <Delete size={14} strokeWidth={1.75} />
                </button>
                <button
                  type="submit"
                  class="studio-btn h-9 shrink-0 px-3 text-[12px] font-semibold whitespace-nowrap"
                  style={{
                    'background-color': 'var(--accent-local)',
                    color: '#FFFFFF',
                  }}
                >
                  Place
                </button>
              </div>

              {/* Built-in Touch Number & Operator Pad (usable even without opening system keyboard) */}
              <div class="grid grid-cols-6 gap-1">
                <For each={keypadDigits}>
                  {(d) => (
                    <button
                      type="button"
                      class="studio-btn studio-mono h-8 text-[13px] font-semibold"
                      style={{
                        border: 'var(--border-hairline)',
                        'background-color': 'var(--bg-canvas)',
                      }}
                      onClick={() => setMathInput((prev) => prev + d)}
                    >
                      {d}
                    </button>
                  )}
                </For>
                <button
                  type="button"
                  class="studio-btn studio-mono h-8 text-[11px] font-semibold"
                  style={{
                    border: 'var(--border-hairline)',
                    color: '#E11D48',
                  }}
                  onClick={() => setMathInput('')}
                >
                  CLR
                </button>
              </div>

              {/* Clean 6-Column Operator & Function Grid */}
              <div class="grid grid-cols-6 gap-1">
                <For each={quickMathTokens}>
                  {(tok) => (
                    <button
                      type="button"
                      class="studio-btn studio-mono h-7 px-1 text-[11px] font-medium whitespace-nowrap"
                      style={{ border: 'var(--border-hairline)' }}
                      onClick={() => setMathInput((prev) => prev + tok)}
                    >
                      {tok}
                    </button>
                  )}
                </For>
              </div>
            </form>
          </div>
        </div>
      </Show>

      <div
        class="pointer-events-none fixed right-0 bottom-0 left-0 z-30 flex flex-col items-center px-2"
        style={{
          gap: '8px',
          bottom: `${keyboardOffsetPx()}px`,
          'padding-bottom': 'max(10px, env(safe-area-inset-bottom, 10px))',
          transition: 'bottom 120ms ease-out',
        }}
      >
        {/* Non-intrusive PWA Install Recommendation Pill */}
        <Show when={props.showInstallBanner() && keyboardOffsetPx() === 0}>
          <div class="studio-island pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1.5">
            <Download
              size={14}
              strokeWidth={1.75}
              style={{ color: 'var(--accent-local)' }}
            />
            <span class="text-[11px] font-medium">
              Install Studio for fullscreen offline access
            </span>
            <button
              type="button"
              class="studio-btn h-6 px-2.5 text-[11px] font-semibold"
              style={{
                'background-color': 'var(--accent-local)',
                color: '#FFFFFF',
              }}
              onClick={props.onInstallPwa}
            >
              Install
            </button>
            <button
              type="button"
              class="studio-btn h-6 w-6"
              onClick={props.onDismissInstallBanner}
              aria-label="Dismiss install banner"
            >
              <X size={13} strokeWidth={1.75} />
            </button>
          </div>
        </Show>

        {/* Return to Peer View pill when unfollowed */}
        <Show when={props.showSnapBack()}>
          <button
            type="button"
            class="studio-island pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-2 text-[12px] font-medium cursor-pointer transition-transform active:scale-95"
            style={{ color: 'var(--accent-peer)' }}
            onClick={props.onSnapBack}
          >
            <Crosshair size={15} strokeWidth={1.75} />
            <span>Return to Peer View</span>
          </button>
        </Show>

      {/* Teaching Stamp Library Drawer (Shapes / Math / Physics / Chemistry) */}
      <Show when={props.activeTool() === 'shape' && libraryOpen()}>
        <div class="studio-island pointer-events-auto w-full max-w-md rounded-2xl p-2.5">
          <div class="mb-2 flex items-center justify-between gap-1">
            <div class="flex items-center gap-1 overflow-x-auto no-scrollbar">
              <button
                type="button"
                class="studio-btn h-7 gap-1 px-2.5 text-[11px] font-semibold"
                data-active={activeCategory() === 'shapes'}
                onClick={() => setActiveCategory('shapes')}
              >
                <Square size={13} strokeWidth={1.75} />
                <span>Shapes</span>
              </button>
              <button
                type="button"
                class="studio-btn h-7 gap-1 px-2.5 text-[11px] font-semibold"
                data-active={activeCategory() === 'math'}
                onClick={() => setActiveCategory('math')}
              >
                <Compass size={13} strokeWidth={1.75} />
                <span>Math</span>
              </button>
              <button
                type="button"
                class="studio-btn h-7 gap-1 px-2.5 text-[11px] font-semibold"
                data-active={activeCategory() === 'physics'}
                onClick={() => setActiveCategory('physics')}
              >
                <Atom size={13} strokeWidth={1.75} />
                <span>Physics</span>
              </button>
              <button
                type="button"
                class="studio-btn h-7 gap-1 px-2.5 text-[11px] font-semibold"
                data-active={activeCategory() === 'chemistry'}
                onClick={() => setActiveCategory('chemistry')}
              >
                <FlaskConical size={13} strokeWidth={1.75} />
                <span>Chemistry</span>
              </button>
            </div>

            <button
              type="button"
              class="studio-btn h-7 w-7"
              onClick={() => setLibraryOpen(false)}
              aria-label="Close library"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>

          <div
            class="grid grid-cols-4 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-5"
            style={{ 'max-height': '184px' }}
          >
            <For each={categoryStamps()}>
              {(stamp) => {
                const selected = () => props.shapeVariant() === stamp.variant;
                const previewColor = () =>
                  resolveInkColor(props.activeColor(), props.isDark());
                return (
                  <button
                    type="button"
                    class="studio-btn flex flex-col items-center justify-center gap-1 rounded-xl p-1.5"
                    style={{ 'min-height': '64px' }}
                    data-active={selected()}
                    onClick={() => {
                      props.onSelectShapeVariant(stamp.variant);
                      setLibraryOpen(false);
                    }}
                    title={stamp.name}
                  >
                    <div
                      class="relative"
                      style={{ width: '36px', height: '30px' }}
                    >
                      <StampSvg
                        variant={stamp.variant}
                        width={36}
                        height={30}
                        stroke={previewColor()}
                        strokeWidth={1.75}
                        fill="transparent"
                      />
                    </div>
                    <span class="w-full truncate text-center text-[10px]">
                      {stamp.name}
                    </span>
                  </button>
                );
              }}
            </For>
          </div>
        </div>
      </Show>

      {/* Contextual Sub-Pill 8px above the dock */}
      <Show when={showContextualSubPill()}>
        <div class="studio-island pointer-events-auto flex max-w-[calc(100vw-16px)] items-center gap-1 overflow-x-auto no-scrollbar rounded-full px-2.5 py-1 sm:gap-1.5 sm:px-3 sm:py-1.5">
          {/* 4 Ink Swatches */}
          <div class="flex shrink-0 items-center gap-0.5 sm:gap-1" role="radiogroup" aria-label="Ink color">
            <For each={INK_SWATCHES}>
              {(swatch) => {
                const isSelected = () => props.activeColor() === swatch.key;
                const fill = () => (props.isDark() ? swatch.dark : swatch.light);
                return (
                  <button
                    type="button"
                    onClick={() => props.onSelectColor(swatch.key)}
                    class="relative flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full cursor-pointer bg-transparent border-0 p-0"
                    title={swatch.label}
                    aria-label={swatch.label}
                  >
                    <span
                      style={{
                        width: '14px',
                        height: '14px',
                        'border-radius': '9999px',
                        'background-color': fill(),
                        outline: isSelected()
                          ? '2px solid var(--accent-local)'
                          : '1px solid rgba(128,128,128,0.28)',
                        'outline-offset': '1.5px',
                        display: 'block',
                      }}
                    />
                  </button>
                );
              }}
            </For>
          </div>

          <div class="studio-divider" />

          {/* 2 Stroke Weights */}
          <div class="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              class="studio-btn h-6 px-1.5 sm:h-7 sm:px-2"
              data-active={props.activeWeight() === 'fine'}
              onClick={() => props.onSelectWeight('fine')}
              title="Fine stroke"
            >
              <span
                style={{
                  width: '12px',
                  height: '2px',
                  'border-radius': '9999px',
                  'background-color': 'currentColor',
                  display: 'block',
                }}
              />
            </button>
            <button
              type="button"
              class="studio-btn h-6 px-1.5 sm:h-7 sm:px-2"
              data-active={props.activeWeight() === 'bold'}
              onClick={() => props.onSelectWeight('bold')}
              title="Bold stroke"
            >
              <span
                style={{
                  width: '12px',
                  height: '4.5px',
                  'border-radius': '9999px',
                  'background-color': 'currentColor',
                  display: 'block',
                }}
              />
            </button>
          </div>

          {/* Smart Pen Recognition Mode Selector when Pen is active */}
          <Show when={props.activeTool() === 'pen'}>
            <div class="studio-divider" />
            <div class="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                class="studio-btn h-6 px-1.5 sm:h-7 sm:px-2 text-[11px] whitespace-nowrap"
                data-active={props.penMode() === 'freehand'}
                onClick={() => props.onSelectPenMode('freehand')}
                title="Pure Freehand Ink (pause at stroke end to snap shapes)"
              >
                Ink
              </button>
              <button
                type="button"
                class="studio-btn h-6 gap-1 px-1.5 sm:h-7 sm:px-2 text-[11px] whitespace-nowrap"
                data-active={props.penMode() === 'auto-shape'}
                onClick={() => props.onSelectPenMode('auto-shape')}
                title="Auto-Shape: circles, boxes, triangles snap cleanly"
              >
                <Sparkles size={11} strokeWidth={1.75} class="shrink-0" />
                <span>Shape</span>
              </button>
              <button
                type="button"
                class="studio-btn h-6 gap-1 px-1.5 sm:h-7 sm:px-2 text-[11px] whitespace-nowrap"
                data-active={props.penMode() === 'smart-math'}
                onClick={() => props.onSelectPenMode('smart-math')}
                title="Handwriting to Digits and Live Math Solver (draw 1 -> 1, or 1+1= -> 2)"
              >
                <Calculator size={11} strokeWidth={1.75} class="shrink-0" />
                <span>Math</span>
              </button>
              <button
                type="button"
                class="studio-btn h-6 gap-1 px-1.5 sm:h-7 sm:px-2 text-[11px] whitespace-nowrap"
                data-active={props.penMode() === 'smart-text'}
                onClick={() => props.onSelectPenMode('smart-text')}
                title="Handwriting to Letters and Words (draw A-Z, a-z, words -> clean editable text)"
              >
                <ALargeSmall size={12} strokeWidth={1.75} class="shrink-0" />
                <span>Text</span>
              </button>
            </div>
          </Show>

          {/* Stamp Library Trigger when Shape tool is active */}
          <Show when={props.activeTool() === 'shape'}>
            <div class="studio-divider" />
            <button
              type="button"
              class="studio-btn h-7 gap-1.5 px-2.5 text-[11px] font-semibold"
              data-active={libraryOpen()}
              onClick={() => setLibraryOpen((v) => !v)}
            >
              <Shapes size={13} strokeWidth={1.75} />
              <span>
                {STAMP_CATALOG.find((s) => s.variant === props.shapeVariant())?.name ??
                  'Library'}
              </span>
            </button>
          </Show>
        </div>
      </Show>

      {/* Main Thumb-Friendly Toolbelt (Responsive 40px–44px touch targets so all 8 tools fit cleanly on 360px portrait phones) */}
      <div class="studio-island pointer-events-auto flex max-w-[calc(100vw-16px)] items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar rounded-2xl p-1 sm:p-1.5">
        <For each={tools}>
          {(tool) => (
            <button
              type="button"
              class="studio-btn h-10 w-10 sm:h-11 sm:w-11"
              data-active={props.activeTool() === tool.id}
              onClick={() => {
                if (tool.id === 'shape') {
                  if (props.activeTool() === 'shape') {
                    setLibraryOpen((v) => !v);
                  } else {
                    props.onSelectTool('shape');
                    setLibraryOpen(true);
                  }
                } else {
                  setLibraryOpen(false);
                  props.onSelectTool(tool.id);
                }
              }}
              title={tool.label}
              aria-label={tool.label}
            >
              {tool.renderIcon()}
            </button>
          )}
        </For>

        <button
          type="button"
          class="studio-btn h-10 w-10 sm:h-11 sm:w-11"
          data-active={mathModalOpen()}
          onClick={() => setMathModalOpen((v) => !v)}
          title="Quick Equation Calculator"
          aria-label="Quick Equation Calculator"
        >
          <Calculator size={18} strokeWidth={1.75} />
        </button>

        <div class="studio-divider mx-0.5" />

        <button
          type="button"
          class="studio-btn h-10 w-10 sm:h-11 sm:w-11"
          disabled={!props.canUndo()}
          onClick={props.onUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={18} strokeWidth={1.75} />
        </button>
      </div>
    </div>
    </>
  );
}
