export type ToolType =
  | 'select'
  | 'pen'
  | 'shape'
  | 'connector'
  | 'text'
  | 'eraser';

export type ShapeVariant =
  // Standard Geometry & Flowchart
  | 'rectangle'
  | 'pill'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'right-triangle'
  | 'diamond'
  | 'parallelogram'
  | 'hexagon'
  | 'cylinder'
  | 'cloud'
  | 'callout'
  // Mathematics Stamps
  | 'math-axes'
  | 'math-numberline'
  | 'math-angle'
  | 'math-cube'
  | 'math-cone'
  | 'math-venn'
  | 'math-integral'
  | 'math-matrix'
  // Physics Stamps
  | 'phys-resistor'
  | 'phys-capacitor'
  | 'phys-battery'
  | 'phys-inductor'
  | 'phys-switch'
  | 'phys-bulb'
  | 'phys-ground'
  | 'phys-pulley'
  | 'phys-incline'
  | 'phys-spring'
  | 'phys-lens-convex'
  | 'phys-lens-concave'
  | 'phys-wave'
  // Chemistry Stamps
  | 'chem-benzene'
  | 'chem-cyclohexane'
  | 'chem-beaker'
  | 'chem-flask'
  | 'chem-testtube'
  | 'chem-reversible'
  | 'chem-bohr'
  | 'chem-element';

export type StampCategory = 'shapes' | 'math' | 'physics' | 'chemistry';

export type InkColorKey = 'ink' | 'cobalt' | 'terracotta' | 'forest';

export type StrokeWeight = 'fine' | 'bold';

export type NetworkHealth =
  | 'connected'
  | 'weak'
  | 'waiting'
  | 'reconnecting'
  | 'offline';

export interface RelayHealthDetail {
  strategy: 'nostr' | 'torrent' | 'mqtt';
  connectedCount: number;
  totalCount: number;
}

export interface ConnectionDiagnosticsResult {
  online: boolean;
  relays: RelayHealthDetail[];
  totalOpenRelays: number;
  stunCandidateOk: boolean;
  stunLatencyMs: number | null;
  activePeers: number;
  peerRttMs: number | null;
  checkedAt: number;
}

export interface PageMeta {
  id: string;
  title: string;
  createdAt: number;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

export interface InkElement {
  id: string;
  type: 'ink';
  points: StrokePoint[];
  colorKey: InkColorKey;
  weight: StrokeWeight;
  createdAt: number;
}

export interface ShapeElement {
  id: string;
  type: 'shape';
  variant: ShapeVariant;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  colorKey: InkColorKey;
  weight: StrokeWeight;
  createdAt: number;
}

export interface TextElement {
  id: string;
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  colorKey: InkColorKey;
  weight: StrokeWeight;
  createdAt: number;
}

export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';

export interface ConnectorAnchor {
  elementId: string;
  side: AnchorSide;
  ratio: number;
}

export interface ConnectorElement {
  id: string;
  type: 'connector';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  startAnchor: ConnectorAnchor | null;
  endAnchor: ConnectorAnchor | null;
  colorKey: InkColorKey;
  weight: StrokeWeight;
  createdAt: number;
}

export type CanvasElement =
  | InkElement
  | ShapeElement
  | TextElement
  | ConnectorElement;

export type CameraState = {
  x: number;
  y: number;
  zoom: number;
};

export type PeerCursorPayload = {
  pageId: string;
  x: number;
  y: number;
  active: boolean;
};

export type PeerStrokePreviewPayload = {
  pageId: string;
  points: Array<{ x: number; y: number; pressure: number }>;
  colorKey: InkColorKey;
  weight: StrokeWeight;
  active: boolean;
};

export type PeerCameraPayload = {
  pageId: string;
  camera: { x: number; y: number; zoom: number };
  viewportWidth: number;
  viewportHeight: number;
  timestamp: number;
};
