import { theme, type ThemeConfig } from 'antd';
import { create } from 'zustand';

/** `light`: ink on off-white, the look of the whole site. `neon`: the dark set, not used at the moment. */
export type ThemeName = 'neon' | 'light';

// One look for everyone. The dark `neon` set is kept in case the super admin asks for it back.
export const useThemeStore = create<{ name: ThemeName }>(() => ({ name: 'light' }));

// Set before the first render so there is no flash of unstyled colours.
document.documentElement.dataset.theme = useThemeStore.getState().name;

const FONT = "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
/** Every button has the same shape and, when it is the main one, the same ink colour. */
const PILL = { borderRadius: 999, borderRadiusLG: 999, borderRadiusSM: 999 };

export const ANTD_THEMES: Record<ThemeName, ThemeConfig> = {
  light: {
    algorithm: theme.defaultAlgorithm,
    token: {
      colorPrimary: '#13161B',
      colorPrimaryHover: '#2E343D',
      colorPrimaryActive: '#000000',
      colorSuccess: '#1F7A55',
      colorError: '#C0392B',
      // said outright: derived from the darker greens and reds these washes come out grey
      colorSuccessBg: '#E6F4EE',
      colorSuccessBorder: '#B9DECB',
      colorErrorBg: '#FCEDEB',
      colorErrorBorder: '#F2C4BE',
      colorInfo: '#4A5260',
      colorLink: '#13161B',
      colorLinkHover: '#C8232C',
      colorWarning: '#B7791F',
      colorTextBase: '#13161B',
      colorBgBase: '#FFFFFF',
      colorBgLayout: '#F3F4F5',
      colorBorder: '#D6D9DE',
      colorBorderSecondary: '#E5E7EA',
      borderRadius: 12,
      borderRadiusLG: 18,
      fontFamily: FONT,
    },
    components: {
      Layout: { siderBg: '#FFFFFF', headerBg: '#FFFFFF', bodyBg: '#F3F4F5' },
      Menu: { itemSelectedBg: '#E9EBEE', itemSelectedColor: '#13161B', itemHoverBg: '#F0F1F3', itemHoverColor: '#13161B', horizontalItemSelectedColor: '#13161B' },
      Card: { borderRadiusLG: 18 },
      Button: { ...PILL, fontWeight: 600, primaryShadow: 'none', defaultShadow: 'none' },
      // the switches are buttons too: the same pill
      Segmented: { ...PILL, borderRadiusXS: 999 },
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
  light: { bg: '#ffffff', text: '#4b525c', grid: '#eef0f2', up: '#1a8f63', down: '#c0392b' },
  neon: { bg: '#070f20', text: '#c9d1de', grid: '#111c31', up: '#3ddc97', down: '#ff5d6c' },
};
