import { theme, type ThemeConfig } from 'antd';
import { create } from 'zustand';

/** `neon`: the dark theme of the super admin. `light`: navy on white, for visitors and clients. */
export type ThemeName = 'neon' | 'light';

// The theme follows who is signed in; the last one is remembered so a reload does not flash the other.
const STORED = 'vantora.theme';

function initialTheme(): ThemeName {
  try {
    localStorage.removeItem('troyka.theme'); // the choice stored by the old theme switch
    return localStorage.getItem(STORED) === 'neon' ? 'neon' : 'light';
  } catch {
    return 'light';
  }
}

export const useThemeStore = create<{ name: ThemeName }>(() => ({ name: initialTheme() }));

export function applyTheme(name: ThemeName) {
  document.documentElement.dataset.theme = name;
  try {
    localStorage.setItem(STORED, name);
  } catch {
    // storage blocked: the theme is still applied for this visit
  }
  if (useThemeStore.getState().name !== name) useThemeStore.setState({ name });
}

// Set before the first render so there is no flash of the wrong theme.
document.documentElement.dataset.theme = useThemeStore.getState().name;

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export const ANTD_THEMES: Record<ThemeName, ThemeConfig> = {
  light: {
    algorithm: theme.defaultAlgorithm,
    token: {
      colorPrimary: '#0B1426',
      colorSuccess: '#0F7A4F',
      colorError: '#C0392B',
      colorInfo: '#1D4F91',
      colorLink: '#1D4F91',
      colorWarning: '#B7791F',
      colorTextBase: '#0B1426',
      colorBgBase: '#FFFFFF',
      colorBgLayout: '#F5F7FB',
      colorBorder: '#D5DCE8',
      colorBorderSecondary: '#E2E7F0',
      borderRadius: 12,
      borderRadiusLG: 20,
      fontFamily: FONT,
    },
    components: {
      Layout: { siderBg: '#FFFFFF', headerBg: '#FFFFFF', bodyBg: '#F5F7FB' },
      Menu: { itemSelectedBg: '#EAEEF6', itemSelectedColor: '#0B1426', itemHoverBg: '#F1F4F9', itemHoverColor: '#0B1426', horizontalItemSelectedColor: '#0B1426' },
      Card: { borderRadiusLG: 20 },
      Button: { fontWeight: 600, primaryShadow: 'none' },
    },
  },
  neon: {
    algorithm: theme.darkAlgorithm,
    token: {
      colorPrimary: '#28E6A5',
      colorSuccess: '#28E6A5',
      colorError: '#FF5D6C',
      colorInfo: '#2F7BFF',
      colorLink: '#5B9BFF',
      colorPrimaryHover: '#5CF2C0',
      colorWarning: '#FF9F43',
      colorBgBase: '#050B1A',
      colorBgLayout: '#050B1A',
      colorBgContainer: '#0B1426',
      colorBgElevated: '#101B31',
      colorBorder: '#26344A',
      colorBorderSecondary: '#1B2840',
      colorTextLightSolid: '#050B1A',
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
      Layout: { siderBg: '#070F20', headerBg: '#070F20', bodyBg: '#050B1A' },
      Menu: {
        darkItemBg: 'transparent',
        darkItemSelectedBg: 'rgba(40, 230, 165, 0.14)',
        darkItemSelectedColor: '#28E6A5',
        darkItemColor: 'rgba(217, 222, 230, 0.78)',
        darkItemHoverBg: 'rgba(255, 255, 255, 0.07)',
        // Without it antd takes colorTextLightSolid, which is dark here (text of the green buttons): invisible.
        darkItemHoverColor: '#FFFFFF',
      },
      Card: { borderRadiusLG: 20 },
      Button: { colorPrimary: '#28E6A5', colorPrimaryHover: '#5CF2C0', colorPrimaryActive: '#1DBF87', defaultHoverBorderColor: '#28E6A5', defaultHoverColor: '#5CF2C0', primaryShadow: '0 2px 14px rgba(40, 230, 165, 0.25)', fontWeight: 600 },
    },
  },
};

/** Colors for canvas-based code (lightweight-charts) that cannot read CSS variables. */
export const CHART_PALETTE: Record<ThemeName, { bg: string; text: string; grid: string; up: string; down: string }> = {
  light: { bg: '#ffffff', text: '#3a465c', grid: '#eef1f6', up: '#1a8f63', down: '#c0392b' },
  neon: { bg: '#070f20', text: '#c9d1de', grid: '#111c31', up: '#3ddc97', down: '#ff5d6c' },
};
