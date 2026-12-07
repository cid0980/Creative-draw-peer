import { For, Show } from 'solid-js';
import {
  ArrowUpRight,
  Crosshair,
  Diamond,
  Eraser,
  MousePointer2,
  Pen,
  Pill,
  Square,
  Type,
  Undo2,
} from 'lucide-solid';
import { INK_SWATCHES } from '../utils/geometry';
import type { InkColorKey, ShapeVariant, StrokeWeight, ToolType } from '../types';

interface BottomDockProps {
  activeTool: () => ToolType;
  onSelectTool: (tool: ToolType) => void;
  activeColor: () => InkColorKey;
  onSelectColor: (color: InkColorKey) => void;
  activeWeight: () => StrokeWeight;
  onSelectWeight: (weight: StrokeWeight) => void;
  shapeVariant: () => ShapeVariant;
  onSelectShapeVariant: (variant: ShapeVariant) => void;
  canUndo: () => boolean;
  onUndo: () => void;
  isDark: () => boolean;
  showSnapBack: () => boolean;
  onSnapBack: () => void;
}

export function BottomDock(props: BottomDockProps) {
  const showContextualSubPill = () => {
    const t = props.activeTool();
    return t === 'pen' || t === 'shape' || t === 'text' || t === 'connector';
  };

  const tools: Array<{ id: ToolType; label: string; renderIcon: () => any }> = [
    {
      id: 'select',
      label: 'Select and Move (V)',
      renderIcon: () => <MousePointer2 size={18} strokeWidth={1.75} />,
    },
    {
      id: 'pen',
      label: 'Freehand Ink (P)',
      renderIcon: () => <Pen size={18} strokeWidth={1.75} />,
    },
    {
      id: 'shape',
      label: 'Flowchart Shape (S)',
      renderIcon: () => <Square size={18} strokeWidth={1.75} />,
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
      class="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center"
      style={{ gap: '8px', 'padding-bottom': 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* Return to Peer View pill when unfollowed */}
      <Show when={props.showSnapBack()}>
        <button
          type="button"
          class="studio-island flex items-center gap-2 rounded-full px-3.5 py-2 text-[12px] font-medium cursor-pointer transition-transform active:scale-95"
          style={{ color: 'var(--accent-peer)' }}
          onClick={props.onSnapBack}
        >
          <Crosshair size={15} strokeWidth={1.75} />
          <span>Return to Peer View</span>
        </button>
      </Show>

      {/* Contextual sub-pill 8px above the dock with 4 ink swatches and 2 stroke weights */}
      <Show when={showContextualSubPill()}>
        <div class="studio-island flex items-center gap-2 rounded-full px-3 py-1.5">
          {/* 4 Ink Swatches */}
          <div class="flex items-center gap-1.5" role="radiogroup" aria-label="Ink color">
            <For each={INK_SWATCHES}>
              {(swatch) => {
                const isSelected = () => props.activeColor() === swatch.key;
                const fill = () => (props.isDark() ? swatch.dark : swatch.light);
                return (
                  <button
                    type="button"
                    onClick={() => props.onSelectColor(swatch.key)}
                    class="relative flex h-6 w-6 items-center justify-center rounded-full cursor-pointer"
                    title={swatch.label}
                    aria-label={swatch.label}
                    aria-checked={isSelected()}
                    role="radio"
                  >
                    <span
                      style={{
                        width: '16px',
                        height: '16px',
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
          <div class="flex items-center gap-1" role="radiogroup" aria-label="Stroke weight">
            <button
              type="button"
              class="studio-btn h-7 px-2 text-[11px]"
              data-active={props.activeWeight() === 'fine'}
              onClick={() => props.onSelectWeight('fine')}
              title="Fine stroke"
              aria-label="Fine stroke"
            >
              <span
                style={{
                  width: '14px',
                  height: '2px',
                  'border-radius': '9999px',
                  'background-color': 'currentColor',
                  display: 'block',
                }}
              />
            </button>
            <button
              type="button"
              class="studio-btn h-7 px-2 text-[11px]"
              data-active={props.activeWeight() === 'bold'}
              onClick={() => props.onSelectWeight('bold')}
              title="Bold stroke"
              aria-label="Bold stroke"
            >
              <span
                style={{
                  width: '14px',
                  height: '4.5px',
                  'border-radius': '9999px',
                  'background-color': 'currentColor',
                  display: 'block',
                }}
              />
            </button>
          </div>

          {/* Optional Flowchart Shape Variant Selector when Shape is active */}
          <Show when={props.activeTool() === 'shape'}>
            <div class="studio-divider" />
            <div class="flex items-center gap-0.5" role="radiogroup" aria-label="Flowchart shape">
              <button
                type="button"
                class="studio-btn h-7 w-7"
                data-active={props.shapeVariant() === 'rectangle'}
                onClick={() => props.onSelectShapeVariant('rectangle')}
                title="Process Rectangle"
                aria-label="Process Rectangle"
              >
                <Square size={14} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                class="studio-btn h-7 w-7"
                data-active={props.shapeVariant() === 'diamond'}
                onClick={() => props.onSelectShapeVariant('diamond')}
                title="Decision Diamond"
                aria-label="Decision Diamond"
              >
                <Diamond size={14} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                class="studio-btn h-7 w-7"
                data-active={props.shapeVariant() === 'pill'}
                onClick={() => props.onSelectShapeVariant('pill')}
                title="Terminal Capsule"
                aria-label="Terminal Capsule"
              >
                <Pill size={14} strokeWidth={1.75} />
              </button>
            </div>
          </Show>
        </div>
      </Show>

      {/* Main Thumb-Friendly Toolbelt (Minimum 44px x 44px touch targets) */}
      <div class="studio-island flex items-center gap-1 rounded-2xl p-1.5">
        <For each={tools}>
          {(tool) => (
            <button
              type="button"
              class="studio-btn"
              style={{ 'min-width': '44px', 'min-height': '44px' }}
              data-active={props.activeTool() === tool.id}
              onClick={() => props.onSelectTool(tool.id)}
              title={tool.label}
              aria-label={tool.label}
            >
              {tool.renderIcon()}
            </button>
          )}
        </For>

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
