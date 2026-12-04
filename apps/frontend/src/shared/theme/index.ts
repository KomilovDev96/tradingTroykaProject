import { theme, type ThemeConfig } from 'antd';
import { create } from 'zustand';

export type ThemeName = 'neon' | 'ocean';

const STORAGE_KEY = 'troyka.theme';

function readStoredTheme(): ThemeName {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'neon' || stored === 'ocean') return stored;
  } catch {
    // storage blocked — fall back to the default
  }
  return 'neon';
}

function applyTheme(name: ThemeName) {
  document.documentElement.dataset.theme = name;
}

interface ThemeState {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
}

const initial = readStoredTheme();
// Set before the first render so there is no flash of the wrong theme.
applyTheme(initial);

export const useThemeStore = create<ThemeState>((set) => ({
  theme: initial,
  setTheme: (name) => {
    try {
      localStorage.setItem(STORAGE_KEY, name);
    } catch {
      // ignore
    }
    applyTheme(name);
    set({ theme: name });
  },
}));

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export const ANTD_THEMES: Record<ThemeName, ThemeConfig> = {
  neon: {
    algorithm: theme.darkAlgorithm,
    token: {
      colorPrimary: '#2EF2A8',
      colorSuccess: '#2EF2A8',
      colorError: '#FF5C6C',
      colorInfo: '#5BA8FF',
      colorBgBase: '#07090D',
      colorBgLayout: '#07090D',
      colorBgContainer: '#0E1319',
      colorBgElevated: '#121922',
      colorBorder: '#222D39',
      colorBorderSecondary: '#1C242E',
      colorTextLightSolid: '#04120C',
      colorTextSecondary: 'rgba(255, 255, 255, 0.78)',
      colorTextDescription: 'rgba(255, 255, 255, 0.66)',
      colorTextTertiary: 'rgba(255, 255, 255, 0.58)',
      colorTextPlaceholder: 'rgba(255, 255, 255, 0.45)',
      colorTextQuaternary: 'rgba(255, 255, 255, 0.4)',
      borderRadius: 12,
      borderRadiusLG: 20,
      fontFamily: FONT,
    },
    components: {
      Layout: { siderBg: '#0A0E13', headerBg: '#0A0E13', bodyBg: '#07090D' },
      Menu: {
        darkItemBg: 'transparent',
        darkItemSelectedBg: 'rgba(46, 242, 168, 0.12)',
        darkItemSelectedColor: '#2EF2A8',
        darkItemColor: 'rgba(255, 255, 255, 0.72)',
        darkItemHoverBg: 'rgba(255, 255, 255, 0.05)',
      },
      Card: { borderRadiusLG: 20 },
      Button: { primaryShadow: 'none', fontWeight: 600 },
    },
  },
  ocean: {
    algorithm: theme.defaultAlgorithm,
    token: {
      colorPrimary: '#0A84C6',
      colorSuccess: '#0F9D8A',
      colorError: '#E5484D',
      colorInfo: '#0A84C6',
      colorBgBase: '#FFFFFF',
      colorBgLayout: '#E9F4FB',
      colorBgContainer: '#FFFFFF',
      colorBorder: '#C9DFEE',
      colorBorderSecondary: '#DCEBF5',
      colorText: '#0B2A3F',
      colorTextSecondary: '#35566E',
      colorTextDescription: '#4F6F86',
      colorTextTertiary: '#5F7F94',
      borderRadius: 12,
      borderRadiusLG: 20,
      fontFamily: FONT,
    },
    components: {
      Layout: { siderBg: '#0B3C5D', headerBg: '#0B3C5D', bodyBg: '#E9F4FB' },
      Menu: {
        darkItemBg: 'transparent',
        darkItemSelectedBg: '#9FD4F2',
        darkItemSelectedColor: '#0B3C5D',
        darkItemColor: '#D6ECF9',
        darkItemHoverBg: 'rgba(255, 255, 255, 0.1)',
        darkItemHoverColor: '#FFFFFF',
      },
      Card: { borderRadiusLG: 20 },
      Button: { primaryShadow: 'none', fontWeight: 600 },
    },
  },
};

/** Colors for canvas-based code (lightweight-charts) that cannot read CSS variables. */
export const CHART_PALETTE: Record<ThemeName, { bg: string; text: string; grid: string; up: string; down: string }> = {
  neon: { bg: '#0a0e13', text: '#c3cfdb', grid: '#141b23', up: '#2ef2a8', down: '#ff5c6c' },
  ocean: { bg: '#ffffff', text: '#35566e', grid: '#e3eff7', up: '#0f9d8a', down: '#e5484d' },
};
