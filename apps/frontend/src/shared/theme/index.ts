import { theme, type ThemeConfig } from 'antd';

export type ThemeName = 'neon';

/** The site has a single theme. Add entries to ANTD_THEMES / CHART_PALETTE and CSS [data-theme] blocks to introduce another. */
export const ACTIVE_THEME: ThemeName = 'neon';

// Drop the choice stored by the old theme switch so nobody stays on a removed theme.
try {
  localStorage.removeItem('troyka.theme');
} catch {
  // storage blocked — nothing to clean up
}

// Set before the first render so there is no flash of the wrong theme.
document.documentElement.dataset.theme = ACTIVE_THEME;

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
};

/** Colors for canvas-based code (lightweight-charts) that cannot read CSS variables. */
export const CHART_PALETTE: Record<ThemeName, { bg: string; text: string; grid: string; up: string; down: string }> = {
  neon: { bg: '#0a0e13', text: '#c3cfdb', grid: '#141b23', up: '#2ef2a8', down: '#ff5c6c' },
};
