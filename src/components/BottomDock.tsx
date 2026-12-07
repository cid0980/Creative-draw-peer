import { createMemo, createSignal, For, Show } from 'solid-js';
import {
  ALargeSmall,
  ArrowUpRight,
  Atom,
  Calculator,
  Compass,
  Crosshair,
  Download,
  Eraser,
  FlaskConical,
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

  const quickMathTokens = ['+', '-', '×', '÷', '√(', '^2', '(', ')', 'pi', '='];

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
    <div
      class="pointer-events-none fixed right-0 bottom-0 left-0 z-30 flex flex-col items-center px-2"
      style={{
        gap: '8px',
        'padding-bottom': 'max(10px, env(safe-area-inset-bottom, 10px))',
      }}
    >
      {/* Non-intrusive PWA Install Recommendation Pill */}
      <Show when={props.showInstallBanner()}>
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

      {/* Quick Equation Solver Builder Popover */}
      <Show when={mathModalOpen()}>
        <div class="studio-island pointer-events-auto w-full max-w-sm rounded-2xl p-3">
          <div class="mb-2 flex items-center justify-between">
            <span class="text-[12px] font-semibold">
              Equation Solver (places solved card on board)
            </span>
            <button
              type="button"
              class="studio-btn h-6 w-6"
              onClick={() => setMathModalOpen(false)}
              aria-label="Close solver"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>
          <form onSubmit={handleInsertCalculatedMath} class="flex flex-col gap-2">
            <div class="flex items-center gap-1.5">
              <input
                type="text"
                value={mathInput()}
                onInput={(e) => setMathInput(e.currentTarget.value)}
                placeholder="e.g. 1+1, 24/3, sqrt(144), 2^8"
                class="studio-input min-w-0 flex-1 text-[13px]"
              />
              <button
                type="submit"
                class="studio-btn h-8 px-3 text-[12px] font-semibold"
                style={{
                  'background-color': 'var(--accent-local)',
                  color: '#FFFFFF',
                }}
              >
                Place {mathPreviewAnswer() !== null ? `= ${mathPreviewAnswer()}` : ''}
              </button>
            </div>
            <div class="flex flex-wrap gap-1">
              <For each={quickMathTokens}>
                {(tok) => (
                  <button
                    type="button"
                    class="studio-btn studio-mono h-7 px-2 text-[12px]"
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
        <div class="studio-island pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto no-scrollbar rounded-full px-3 py-1.5">
          {/* 4 Ink Swatches */}
          <div class="flex shrink-0 items-center gap-1" role="radiogroup" aria-label="Ink color">
            <For each={INK_SWATCHES}>
              {(swatch) => {
                const isSelected = () => props.activeColor() === swatch.key;
                const fill = () => (props.isDark() ? swatch.dark : swatch.light);
                return (
                  <button
                    type="button"
                    onClick={() => props.onSelectColor(swatch.key)}
                    class="relative flex h-6 w-6 items-center justify-center rounded-full cursor-pointer bg-transparent border-0 p-0"
                    title={swatch.label}
                    aria-label={swatch.label}
                  >
                    <span
                      style={{
                        width: '15px',
                        height: '15px',
                        'border-radius': '9999px',
                        'background-color': fill(),
                        outline: isSelected()
                          ? '2px solid var(--accent-local)'
                          : '1px solid rgba(128,128,128,0.28)',
                        'outline-offset': '2px',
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
              class="studio-btn h-7 px-2"
              data-active={props.activeWeight() === 'fine'}
              onClick={() => props.onSelectWeight('fine')}
              title="Fine stroke"
            >
              <span
                style={{
                  width: '13px',
                  height: '2px',
                  'border-radius': '9999px',
                  'background-color': 'currentColor',
                  display: 'block',
                }}
              />
            </button>
            <button
              type="button"
              class="studio-btn h-7 px-2"
              data-active={props.activeWeight() === 'bold'}
              onClick={() => props.onSelectWeight('bold')}
              title="Bold stroke"
            >
              <span
                style={{
                  width: '13px',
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
                class="studio-btn h-7 px-2 text-[11px]"
                data-active={props.penMode() === 'freehand'}
                onClick={() => props.onSelectPenMode('freehand')}
                title="Pure Freehand Ink (pause at stroke end to snap shapes)"
              >
                Ink
              </button>
              <button
                type="button"
                class="studio-btn h-7 gap-1 px-2 text-[11px]"
                data-active={props.penMode() === 'auto-shape'}
                onClick={() => props.onSelectPenMode('auto-shape')}
                title="Auto-Shape: circles, boxes, triangles snap cleanly"
              >
                <Sparkles size={12} strokeWidth={1.75} />
                <span>Shape</span>
              </button>
              <button
                type="button"
                class="studio-btn h-7 gap-1 px-2 text-[11px]"
                data-active={props.penMode() === 'smart-math'}
                onClick={() => props.onSelectPenMode('smart-math')}
                title="Handwriting to Digits and Live Math Solver (draw 1 -> 1, or 1+1= -> 2)"
              >
                <Calculator size={12} strokeWidth={1.75} />
                <span>Math</span>
              </button>
              <button
                type="button"
                class="studio-btn h-7 gap-1 px-2 text-[11px]"
                data-active={props.penMode() === 'smart-text'}
                onClick={() => props.onSelectPenMode('smart-text')}
                title="Handwriting to Letters and Words (draw A-Z, a-z, words -> clean editable text)"
              >
                <ALargeSmall size={13} strokeWidth={1.75} />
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

      {/* Main Thumb-Friendly Toolbelt (Minimum 44px x 44px touch targets) */}
      <div class="studio-island pointer-events-auto flex max-w-full items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar rounded-2xl p-1.5">
        <For each={tools}>
          {(tool) => (
            <button
              type="button"
              class="studio-btn"
              style={{ 'min-width': '44px', 'min-height': '44px' }}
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
          class="studio-btn"
          style={{ 'min-width': '44px', 'min-height': '44px' }}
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
          class="studio-btn"
          style={{ 'min-width': '44px', 'min-height': '44px' }}
          disabled={!props.canUndo()}
          onClick={props.onUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={18} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
