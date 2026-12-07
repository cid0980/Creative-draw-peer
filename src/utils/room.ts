import { nanoid } from 'nanoid';

const ROOM_STORAGE_KEY = 'p2p_room_id';
const THEME_STORAGE_KEY = 'p2p_studio_theme';

function sanitizeRoomId(raw: string): string {
  const cleaned = raw.replace(/^#/, '').trim();
  // Allow alphanumeric, hyphen, underscore, 4-32 chars
  if (/^[A-Za-z0-9_-]{4,32}$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

/**
 * Persistent One-Time Room Pairing:
 * On first launch without a URL hash, generate a 12-character room ID via nanoid(12)
 * and store it in localStorage.setItem('p2p_room_id', roomId) and window.location.hash.
 * On subsequent launches (including PWA home-screen launches), restore from URL hash first,
 * falling back to localStorage.
 */
export function resolvePersistentRoomId(): string {
  const fromHash = sanitizeRoomId(window.location.hash);
  if (fromHash) {
    try {
      localStorage.setItem(ROOM_STORAGE_KEY, fromHash);
    } catch {
      // Ignore storage quota / private mode warnings
    }
    return fromHash;
  }

  let fromStorage = '';
  try {
    fromStorage = sanitizeRoomId(localStorage.getItem(ROOM_STORAGE_KEY) ?? '');
  } catch {
    fromStorage = '';
  }

  const finalId = fromStorage || nanoid(12);

  try {
    localStorage.setItem(ROOM_STORAGE_KEY, finalId);
  } catch {
    // Ignore storage errors
  }

  if (window.location.hash !== `#${finalId}`) {
    window.history.replaceState(null, '', `#${finalId}`);
  }

  return finalId;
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
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#131316' : '#FAF9F6');
  }
}
