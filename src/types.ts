export type ToolType =
  | 'select'
  | 'pen'
  | 'shape'
  | 'connector'
  | 'text'
  | 'eraser';

export type ShapeVariant = 'rectangle' | 'diamond' | 'pill';

export type InkColorKey = 'ink' | 'cobalt' | 'terracotta' | 'forest';

export type StrokeWeight = 'fine' | 'bold';

export type NetworkHealth = 'connected' | 'weak' | 'reconnecting' | 'offline';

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
  ratio: number; // 0..1 along that edge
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
