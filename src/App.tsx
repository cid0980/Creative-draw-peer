import { createSignal, onCleanup, onMount } from 'solid-js';
import { nanoid } from 'nanoid';
import { createWorkspace } from './store/workspace';
import {
  getInitialTheme,
  persistTheme,
  resolvePersistentRoomId,
  savePersistentRoomId,
} from './utils/room';
import { TopHeader } from './components/TopHeader';
import { BottomDock, type PenRecognitionMode } from './components/BottomDock';
import { InfiniteCanvas } from './components/InfiniteCanvas';
import { PeerRadarOverlay } from './components/PeerRadarOverlay';
import { preloadHandwritingModels } from './utils/neuralModel';
import type { InkColorKey, ShapeVariant, StrokeWeight, TextElement, ToolType } from './types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function App() {
  const initialTheme = getInitialTheme();
  persistTheme(initialTheme);

  const [theme, setTheme] = createSignal<'light' | 'dark'>(initialTheme);
  const [activeTool, setActiveTool] = createSignal<ToolType>('pen');
  const [activeColor, setActiveColor] = createSignal<InkColorKey>('ink');
  const [activeWeight, setActiveWeight] = createSignal<StrokeWeight>('fine');
  const [shapeVariant, setShapeVariant] = createSignal<ShapeVariant>('rectangle');
  const [penMode, setPenMode] = createSignal<PenRecognitionMode>('auto-shape');

  const [roomId, setRoomId] = createSignal<string>(resolvePersistentRoomId());
  const [workspace, setWorkspace] = createSignal(createWorkspace(roomId()));

  // PWA beforeinstallprompt capture & smart banner state
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    createSignal<BeforeInstallPromptEvent | null>(null);
  const [installBannerDismissed, setInstallBannerDismissed] = createSignal(false);

  const toggleTheme = () => {
    const next = theme() === 'light' ? 'dark' : 'light';
    setTheme(next);
    persistTheme(next);
  };

  const switchRoom = (nextRoomId: string) => {
    if (!nextRoomId || nextRoomId === roomId()) return;
    savePersistentRoomId(nextRoomId);
    workspace().dispose();
    setRoomId(nextRoomId);
    setWorkspace(createWorkspace(nextRoomId));
  };

  const handleInstallPwa = async () => {
    const promptEvt = deferredInstallPrompt();
    if (!promptEvt) return;
    try {
      await promptEvt.prompt();
      const choice = await promptEvt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
      }
    } catch {
      // Ignore user cancellation
    }
  };

  const handleInsertEquation = (fullText: string) => {
    const ws = workspace();
    const cam = ws.camera;
    const centerWX = (window.innerWidth / 2 - cam.x) / cam.zoom;
    const centerWY = (window.innerHeight / 2 - cam.y) / cam.zoom;
    const width = Math.max(140, Math.min(460, fullText.length * 13 + 36));
    const el: TextElement = {
      id: nanoid(10),
      type: 'text',
      x: Math.round(centerWX - width / 2),
      y: Math.round(centerWY - 24),
      width,
      height: 48,
      text: fullText,
      colorKey: 'cobalt',
      weight: 'bold',
      createdAt: Date.now(),
    };
    ws.upsertElement(el);
  };

  onMount(() => {
    void preloadHandwritingModels();

    const onHashChange = () => {
      const nextRoom = resolvePersistentRoomId();
      if (nextRoom !== roomId()) {
        workspace().dispose();
        setRoomId(nextRoom);
        setWorkspace(createWorkspace(nextRoom));
      }
    };

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    onCleanup(() => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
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
    <main class="relative w-screen overflow-hidden select-none" style={{ height: '100dvh' }}>
      {/* Active Drawable Infinite Canvas */}
      <InfiniteCanvas
        workspace={workspace()}
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        activeColor={activeColor}
        activeWeight={activeWeight}
        shapeVariant={shapeVariant}
        penMode={penMode}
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

      {/* Non-Overlapping Responsive Top Spatial Header + Settings Popover */}
      <TopHeader
        roomId={roomId}
        onChangeRoomId={switchRoom}
        networkHealth={() => workspace().networkHealth()}
        rttMs={() => workspace().rttMs()}
        peerCount={() => workspace().peerCount()}
        openRelayCount={() => workspace().openRelayCount()}
        relayDetails={() => workspace().relayDetails()}
        onForceReconnect={() => workspace().forceReconnect()}
        onRunDiagnostics={() => workspace().runDiagnostics()}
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
        canInstallPwa={() => deferredInstallPrompt() !== null}
        onInstallPwa={handleInstallPwa}
      />

      {/* Bottom-Center Dock: Toolbelt + Smart Ink Modes + Teaching Stamp Library + Solver */}
      <BottomDock
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        activeColor={activeColor}
        onSelectColor={setActiveColor}
        activeWeight={activeWeight}
        onSelectWeight={setActiveWeight}
        shapeVariant={shapeVariant}
        onSelectShapeVariant={setShapeVariant}
        penMode={penMode}
        onSelectPenMode={setPenMode}
        onInsertEquation={handleInsertEquation}
        canUndo={() => workspace().canUndo()}
        onUndo={() => workspace().undo()}
        isDark={() => theme() === 'dark'}
        showSnapBack={() =>
          !workspace().isFollowingPeer() &&
          workspace().peerCount() > 0 &&
          workspace().peerCamera() !== null
        }
        onSnapBack={() => workspace().snapBackToPeer()}
        showInstallBanner={() =>
          deferredInstallPrompt() !== null && !installBannerDismissed()
        }
        onInstallPwa={handleInstallPwa}
        onDismissInstallBanner={() => setInstallBannerDismissed(true)}
      />
    </main>
  );
}
