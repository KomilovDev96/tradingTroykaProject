import { useThemeStore } from '../theme';

interface Inset {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface TelegramWebApp {
  initData: string;
  safeAreaInset?: Inset;
  contentSafeAreaInset?: Inset;
  ready(): void;
  expand(): void;
  onEvent?(event: string, handler: () => void): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  setBottomBarColor?(color: string): void;
  disableVerticalSwipes?(): void;
  BackButton?: { show(): void; hide(): void; onClick(handler: () => void): void; offClick(handler: () => void): void };
  HapticFeedback?: { selectionChanged(): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

/** Inside Telegram, or a normal browser opened with ?mini=1 (to try the Mini App layout; remembered for the tab). */
export function isMiniApp(): boolean {
  if (window.Telegram?.WebApp?.initData) return true;
  try {
    if (new URLSearchParams(window.location.search).get('mini') === '1') sessionStorage.setItem('bkx.mini', '1');
    return sessionStorage.getItem('bkx.mini') === '1';
  } catch {
    return false;
  }
}

export const telegramBackButton = () => window.Telegram?.WebApp?.BackButton ?? null;
export const telegramTap = () => window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();

/** Only set when the page is opened inside Telegram (the script itself is loaded for everyone, see index.html). */
export function getTelegramInitData(): string | null {
  return window.Telegram?.WebApp?.initData || null;
}

function applySafeAreas(app: TelegramWebApp) {
  const sum = (side: keyof Inset) => (app.safeAreaInset?.[side] ?? 0) + (app.contentSafeAreaInset?.[side] ?? 0);
  const root = document.documentElement.style;
  for (const side of ['top', 'bottom', 'left', 'right'] as const) root.setProperty(`--tg-safe-${side}`, `${sum(side)}px`);
}

/** Runs once at startup, before the first render. A no-op in a normal browser. */
export function initTelegramMiniApp() {
  const app = window.Telegram?.WebApp;
  if (!app?.initData) return;

  app.ready();
  app.expand();
  // Match Telegram's own bars to the app and keep a downward swipe from closing it while scrolling charts.
  const paint = () => {
    const light = useThemeStore.getState().name === 'light';
    app.setHeaderColor?.(light ? '#ffffff' : '#0e1014');
    app.setBackgroundColor?.(light ? '#f3f4f5' : '#07080a');
    app.setBottomBarColor?.(light ? '#ffffff' : '#0e1014');
  };
  paint();
  useThemeStore.subscribe(paint);
  app.disableVerticalSwipes?.();

  // Safe areas: notch / Telegram's own header in fullscreen mode. env() covers the notch, the vars cover Telegram's UI.
  const style = document.createElement('style');
  style.textContent =
    'body{padding-top:max(env(safe-area-inset-top),var(--tg-safe-top,0px));padding-bottom:max(env(safe-area-inset-bottom),var(--tg-safe-bottom,0px));' +
    'padding-left:max(env(safe-area-inset-left),var(--tg-safe-left,0px));padding-right:max(env(safe-area-inset-right),var(--tg-safe-right,0px))}';
  document.head.appendChild(style);
  applySafeAreas(app);
  app.onEvent?.('safeAreaChanged', () => applySafeAreas(app));
  app.onEvent?.('contentSafeAreaChanged', () => applySafeAreas(app));
}
