import { useThemeStore, type ThemeName } from '../theme';

interface Inset {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface TelegramWebApp {
  initData: string;
  colorScheme?: 'light' | 'dark';
  safeAreaInset?: Inset;
  contentSafeAreaInset?: Inset;
  ready(): void;
  expand(): void;
  onEvent?(event: string, handler: () => void): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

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

  // Safe areas: notch / Telegram's own header in fullscreen mode. env() covers the notch, the vars cover Telegram's UI.
  const style = document.createElement('style');
  style.textContent =
    'body{padding-top:max(env(safe-area-inset-top),var(--tg-safe-top,0px));padding-bottom:max(env(safe-area-inset-bottom),var(--tg-safe-bottom,0px));' +
    'padding-left:max(env(safe-area-inset-left),var(--tg-safe-left,0px));padding-right:max(env(safe-area-inset-right),var(--tg-safe-right,0px))}';
  document.head.appendChild(style);
  applySafeAreas(app);
  app.onEvent?.('safeAreaChanged', () => applySafeAreas(app));
  app.onEvent?.('contentSafeAreaChanged', () => applySafeAreas(app));

  // Follow Telegram's light/dark only while the user has never picked a theme themselves.
  let chosen = true;
  try {
    chosen = localStorage.getItem('troyka.theme') !== null;
  } catch {
    // storage blocked: keep the default
  }
  if (!chosen && app.colorScheme) {
    const name: ThemeName = app.colorScheme === 'light' ? 'ocean' : 'neon';
    document.documentElement.dataset.theme = name;
    useThemeStore.setState({ theme: name }); // not persisted: it is not the user's choice
  }
}
