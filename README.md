# P2P Infinite Whiteboard & Flowchart Studio

Zero-backend, local-first peer-to-peer collaborative infinite whiteboard and multi-page flowchart notebook built with **SolidJS + Vite + TypeScript + Tailwind CSS + PWA** following the **Tactile Studio** design system.

## Architecture Highlights

- **Zero-Backend P2P Sync (`trystero` + WebRTC)**: Connects peers directly via WebRTC data channels using public MQTT/WebSocket relays for serverless signaling.
- **Conflict-Free Local-First Storage (`yjs` + `y-indexeddb`)**: Renders pages, strokes, shapes, connectors, and text containers locally in under 50ms and merges offline edits automatically on reconnect.
- **Poor Network Resilience**:
  - Persistent 12-character room ID (`nanoid(12)`) stored in URL hash and `localStorage` (`p2p_room_id`).
  - Binary `Uint8Array` Yjs delta updates (`makeAction('yjs-sync')`) and full `Y.encodeStateVector` diff exchange on reconnect.
  - 3000ms heartbeat ping/pong with 3 health states (`Connected` < 300ms, `Weak Signal` >= 300ms with adaptive 120ms cursor throttling, and `Reconnecting` on 6000ms timeout with `1s -> 2s -> 4s -> 8s` exponential backoff).
- **Synchronized Follow Mode & Off-Screen Radar**: Smoothly glides (`lerp 0.25`) to follow the active peer across viewports and pages, with instant Free-Roam override, one-tap `Return to Peer View`, and an off-screen directional edge radar.
- **Smart Edge-Snapping Flowchart Connectors & Movable Text Containers**: Anchors arrows within 16px of any shape or text box edge, updates dynamically when containers move or resize, and pans mobile viewports (`< 768px`) upward to keep focused text above the virtual keyboard.

## Development & Build

```bash
npm install
npm run dev
npm run build
```
