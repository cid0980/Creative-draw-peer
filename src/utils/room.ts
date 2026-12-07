import { nanoid } from 'nanoid';

const ROOM_STORAGE_KEY = 'p2p_room_id';
const ROOM_COOKIE_NAME = 'p2p_room_id';
const THEME_STORAGE_KEY = 'p2p_studio_theme';

export function sanitizeRoomId(raw: string): string {
  // Accept either a raw room ID or a full pasted URL containing #roomId or ?room=roomId
  let candidate = raw.trim();

  if (candidate.includes('#')) {
    candidate = candidate.split('#').pop() ?? '';
  } else if (candidate.includes('room=')) {
    try {
      const url = new URL(candidate, window.location.origin);
      candidate = url.searchParams.get('room') ?? '';
    } catch {
      const match = candidate.match(/[?&]room=([A-Za-z0-9_-]+)/);
      candidate = match ? match[1] : '';
    }
  }

  const cleaned = candidate.replace(/^[#?/]+/, '').trim();
  if (/^[A-Za-z0-9_-]{3,36}$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

function readCookieRoomId(): string {
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${ROOM_COOKIE_NAME}=([^;]*)`)
    );
    return match ? sanitizeRoomId(decodeURIComponent(match[1])) : '';
  } catch {
    return '';
  }
}

export function savePersistentRoomId(roomId: string): void {
  const valid = sanitizeRoomId(roomId);
  if (!valid) return;

  try {
    localStorage.setItem(ROOM_STORAGE_KEY, valid);
  } catch {
    // Ignore storage quota errors
  }

  try {
    // 1-year cookie so same-browser webview -> installed Chrome PWA shares room ID
    document.cookie = `${ROOM_COOKIE_NAME}=${encodeURIComponent(
      valid
    )}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie errors
  }

  const targetHash = `#${valid}`;
  if (window.location.hash !== targetHash) {
    // Strip ?room= query param once absorbed into hash & storage
    const cleanUrl = `${window.location.pathname}${targetHash}`;
    window.history.replaceState(null, '', cleanUrl);
  }
}

export function resolvePersistentRoomId(): string {
  // 1. Check URL hash (#roomId)
  const fromHash = sanitizeRoomId(window.location.hash);
  if (fromHash) {
    savePersistentRoomId(fromHash);
    return fromHash;
  }

  // 2. Check URL query (?room=roomId)
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = sanitizeRoomId(params.get('room') ?? '');
    if (fromQuery) {
      savePersistentRoomId(fromQuery);
      return fromQuery;
    }
  } catch {
    // Ignore
  }

  // 3. Check localStorage
  let fromStorage = '';
  try {
    fromStorage = sanitizeRoomId(localStorage.getItem(ROOM_STORAGE_KEY) ?? '');
  } catch {
    fromStorage = '';
  }
  if (fromStorage) {
    savePersistentRoomId(fromStorage);
    return fromStorage;
  }

  // 4. Check cookie fallback
  const fromCookie = readCookieRoomId();
  if (fromCookie) {
    savePersistentRoomId(fromCookie);
    return fromCookie;
  }

  // 5. First-time launch: generate clean 10-char alphanumeric Room ID (no leading hyphen)
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let generated = '';
  const randomRaw = nanoid(16);
  for (let i = 0; i < randomRaw.length && generated.length < 10; i++) {
    const ch = randomRaw[i];
    if (/[A-Za-z0-9]/.test(ch)) {
      generated += ch;
    }
  }
  while (generated.length < 10) {
    generated += alphabet[Math.floor(Math.random() * alphabet.length)];
  }

  savePersistentRoomId(generated);
  return generated;
}

export function buildInviteShareLink(roomId: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?room=${encodeURIComponent(roomId)}#${encodeURIComponent(roomId)}`;
}

export function getInitialTheme(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') {
      return stored;
    }
  } catch {
    // Ignore
  }
  return 'light';
}

export function persistTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore
  }
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
  const colorHex = theme === 'dark' ? '#131316' : '#FAF9F6';
  document.body?.style.setProperty('background-color', colorHex);

  const metaThemes = document.querySelectorAll('meta[name="theme-color"]');
  metaThemes.forEach((m) => m.setAttribute('content', colorHex));
}
