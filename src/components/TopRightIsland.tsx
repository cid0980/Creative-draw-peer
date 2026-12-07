import { Show } from 'solid-js';
import { ChevronLeft, ChevronRight, Moon, Plus, Sun } from 'lucide-solid';

interface TopRightIslandProps {
  pageIndex: () => number;
  totalPages: () => number;
  zoom: () => number;
  onPrevPage: () => void;
  onNextPage: () => void;
  onAddPage: () => void;
  onResetZoom: () => void;
  theme: () => 'light' | 'dark';
  onToggleTheme: () => void;
}

export function TopRightIsland(props: TopRightIslandProps) {
  const zoomPercent = () => Math.round(props.zoom() * 100);

  return (
    <div
      class="studio-island fixed top-3 right-3 z-30 flex items-center gap-1 rounded-xl px-2 py-1"
      style={{ 'min-height': '40px' }}
    >
      <button
        type="button"
        class="studio-btn h-7 w-7"
        disabled={props.pageIndex() <= 0}
        onClick={props.onPrevPage}
        title="Previous page"
        aria-label="Previous page"
      >
        <ChevronLeft size={16} strokeWidth={1.75} />
      </button>

      <span class="studio-mono px-1.5 text-[12px] font-medium whitespace-nowrap">
        Page {props.pageIndex() + 1} / {props.totalPages()}
      </span>

      <button
        type="button"
        class="studio-btn h-7 w-7"
        disabled={props.pageIndex() >= props.totalPages() - 1}
        onClick={props.onNextPage}
        title="Next page"
        aria-label="Next page"
      >
        <ChevronRight size={16} strokeWidth={1.75} />
      </button>

      <button
        type="button"
        class="studio-btn h-7 w-7"
        onClick={props.onAddPage}
        title="New infinite page"
        aria-label="New infinite page"
      >
        <Plus size={16} strokeWidth={1.75} />
      </button>

      <div class="studio-divider mx-1 hidden sm:block" />

      <button
        type="button"
        class="studio-btn studio-mono hidden sm:inline-flex h-7 px-2 text-[11px]"
        onClick={props.onResetZoom}
        title="Reset zoom to 100%"
        aria-label="Reset zoom to 100%"
      >
        {zoomPercent()}%
      </button>

      <div class="studio-divider mx-1" />

      <button
        type="button"
        class="studio-btn h-7 w-7"
        onClick={props.onToggleTheme}
        title={props.theme() === 'light' ? 'Switch to Matte Graphite dark theme' : 'Switch to Warm Alabaster light theme'}
        aria-label="Toggle color theme"
      >
        <Show
          when={props.theme() === 'dark'}
          fallback={<Moon size={15} strokeWidth={1.75} />}
        >
          <Sun size={15} strokeWidth={1.75} />
        </Show>
      </button>
    </div>
  );
}
