import { createSignal, onCleanup, onMount } from 'solid-js';
import { createWorkspace } from './store/workspace';
import { getInitialTheme, persistTheme, resolvePersistentRoomId } from './utils/room';
import { TopLeftIsland } from './components/TopLeftIsland';
import { TopRightIsland } from './components/TopRightIsland';
import { BottomDock } from './components/BottomDock';
import { InfiniteCanvas } from './components/InfiniteCanvas';
import { PeerRadarOverlay } from './components/PeerRadarOverlay';
import type { InkColorKey, ShapeVariant, StrokeWeight, ToolType } from './types';

export default function App() {
  const initialTheme = getInitialTheme();
  persistTheme(initialTheme);

  const [theme, setTheme] = createSignal<'light' | 'dark'>(initialTheme);
  const [activeTool, setActiveTool] = createSignal<ToolType>('pen');
  const [activeColor, setActiveColor] = createSignal<InkColorKey>('ink');
  const [activeWeight, setActiveWeight] = createSignal<StrokeWeight>('fine');
  const [shapeVariant, setShapeVariant] = createSignal<ShapeVariant>('rectangle');

  const [roomId, setRoomId] = createSignal<string>(resolvePersistentRoomId());
  const [workspace, setWorkspace] = createSignal(createWorkspace(roomId()));

  const toggleTheme = () => {
    const next = theme() === 'light' ? 'dark' : 'light';
    setTheme(next);
    persistTheme(next);
  };

  // Support switching room live if user manually pastes a new #roomId hash in URL bar
  onMount(() => {
    const onHashChange = () => {
      const nextRoom = resolvePersistentRoomId();
      if (nextRoom !== roomId()) {
        workspace().dispose();
        setRoomId(nextRoom);
        setWorkspace(createWorkspace(nextRoom));
      }
    };
    window.addEventListener('hashchange', onHashChange);
    onCleanup(() => {
      window.removeEventListener('hashchange', onHashChange);
      workspace().dispose();
    });
  });

  const handleResetZoom = () => {
    const ws = workspace();
    const cam = ws.camera;
    const centerWX = (window.innerWidth / 2 - cam.x) / cam.zoom;
    const centerWY = (window.innerHeight / 2 - cam.y) / cam.zoom;
    ws.setCameraImmediate(
      {
        x: window.innerWidth / 2 - centerWX,
        y: window.innerHeight / 2 - centerWY,
        zoom: 1,
      },
      true
    );
  };

  return (
    <main class="relative h-screen w-screen overflow-hidden select-none">
      {/* 100vw x 100vh Active Drawable Infinite Canvas */}
      <InfiniteCanvas
        workspace={workspace()}
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        activeColor={activeColor}
        activeWeight={activeWeight}
        shapeVariant={shapeVariant}
        isDark={() => theme() === 'dark'}
      />

      {/* Remote Peer Live Cursor & Off-Screen Edge Radar */}
      <PeerRadarOverlay
        activePageId={() => workspace().activePageId()}
        camera={workspace().camera}
        peerCursor={() => workspace().peerCursor()}
        peerCamera={() => workspace().peerCamera()}
        isFollowingPeer={() => workspace().isFollowingPeer()}
        onSnapToPeer={() => workspace().snapBackToPeer()}
      />

      {/* Top-Left Island: Connection Health & Persistent Room Link */}
      <TopLeftIsland
        roomId={roomId()}
        networkHealth={() => workspace().networkHealth()}
        rttMs={() => workspace().rttMs()}
        peerCount={() => workspace().peerCount()}
      />

      {/* Top-Right Island: Multi-Page Notebook Controls & Theme Toggle */}
      <TopRightIsland
        pageIndex={() => workspace().activePageIndex()}
        totalPages={() => workspace().pages().length}
        zoom={() => workspace().camera.zoom}
        onPrevPage={() =>
          workspace().setActivePageByIndex(workspace().activePageIndex() - 1)
        }
        onNextPage={() =>
          workspace().setActivePageByIndex(workspace().activePageIndex() + 1)
        }
        onAddPage={() => workspace().createNewPage()}
        onResetZoom={handleResetZoom}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {/* Bottom-Center Dock: Thumb-Friendly Toolbelt + Contextual Sub-Pill + Snap-Back */}
      <BottomDock
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        activeColor={activeColor}
        onSelectColor={setActiveColor}
        activeWeight={activeWeight}
        onSelectWeight={setActiveWeight}
        shapeVariant={shapeVariant}
        onSelectShapeVariant={setShapeVariant}
        canUndo={() => workspace().canUndo()}
        onUndo={() => workspace().undo()}
        isDark={() => theme() === 'dark'}
        showSnapBack={() =>
          !workspace().isFollowingPeer() &&
          workspace().peerCount() > 0 &&
          workspace().peerCamera() !== null
        }
        onSnapBack={() => workspace().snapBackToPeer()}
      />
    </main>
  );
}
