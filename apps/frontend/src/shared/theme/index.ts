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
  neon: { bg: '#070f20', text: '#c9d1de', grid: '#111c31', up: '#3ddc97', down: '#ff5d6c' },
};
