import { theme, type ThemeConfig } from 'antd';
import { create } from 'zustand';

/** `dark`: off-white on near-black, what the site opens with. `light`: ink on off-white. */
export type ThemeName = 'dark' | 'light';

/** The visitor's own choice, kept on this device. */
const STORED = 'vantora.look';

function initialTheme(): ThemeName {
  try {
    return localStorage.getItem(STORED) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const useThemeStore = create<{ name: ThemeName }>(() => ({ name: initialTheme() }));

export function applyTheme(name: ThemeName) {
  document.documentElement.dataset.theme = name;
  try {
    localStorage.setItem(STORED, name);
  } catch {
    // storage blocked: the theme still holds for this visit
  }
  useThemeStore.setState({ name });
}

// Set before the first render so there is no flash of the other theme.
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
  dark: {
    algorithm: theme.darkAlgorithm,
    token: {
      colorPrimary: '#EEF0F3',
      colorPrimaryHover: '#FFFFFF',
      colorPrimaryActive: '#C9CDD4',
      colorTextLightSolid: '#0B0C0F',
      colorSuccess: '#4FC79A',
      colorSuccessBg: 'rgba(79, 199, 154, 0.14)',
      colorSuccessBorder: 'rgba(79, 199, 154, 0.38)',
      colorError: '#F0616A',
      colorErrorBg: 'rgba(240, 97, 106, 0.14)',
      colorErrorBorder: 'rgba(240, 97, 106, 0.38)',
      colorInfo: '#8F96A0',
      colorWarning: '#E5A23D',
      colorLink: '#EEF0F3',
      colorLinkHover: '#F0363C',
      colorTextBase: '#EEF0F3',
      colorBgBase: '#07080A',
      colorBgLayout: '#07080A',
      colorBgContainer: '#0E1014',
      colorBgElevated: '#171A20',
      colorBorder: '#2A2E36',
      colorBorderSecondary: '#1C1F26',
      colorTextSecondary: 'rgba(238, 240, 243, 0.76)',
      colorTextDescription: 'rgba(238, 240, 243, 0.64)',
      colorTextTertiary: 'rgba(238, 240, 243, 0.56)',
      colorTextPlaceholder: 'rgba(238, 240, 243, 0.4)',
      colorTextQuaternary: 'rgba(238, 240, 243, 0.36)',
      borderRadius: 12,
      borderRadiusLG: 18,
      fontFamily: FONT,
    },
    components: {
      Layout: { siderBg: '#0B0D10', headerBg: '#0B0D10', bodyBg: '#07080A' },
      Menu: {
        darkItemBg: 'transparent',
        darkItemSelectedBg: 'rgba(255, 255, 255, 0.1)',
        darkItemSelectedColor: '#FFFFFF',
        darkItemColor: 'rgba(238, 240, 243, 0.7)',
        darkItemHoverBg: 'rgba(255, 255, 255, 0.06)',
        // Without it antd takes colorTextLightSolid, which is dark here (text of the light buttons): invisible.
        darkItemHoverColor: '#FFFFFF',
      },
      Card: { borderRadiusLG: 18 },
      Button: { ...PILL, fontWeight: 600, primaryShadow: 'none', defaultShadow: 'none' },
      Segmented: { ...PILL, borderRadiusXS: 999 },
      // white ticks and knobs would vanish on a white track
      Switch: { colorPrimary: '#2F9E75', colorPrimaryHover: '#37B486' },
      Checkbox: { colorPrimary: '#2F9E75', colorPrimaryHover: '#37B486' },
      Radio: { colorPrimary: '#2F9E75', colorPrimaryHover: '#37B486' },
      Tooltip: { colorBgSpotlight: '#282C34', colorTextLightSolid: '#EEF0F3' },
    },
  },
};

/** Colors for canvas-based code (lightweight-charts) that cannot read CSS variables. */
export const CHART_PALETTE: Record<ThemeName, { bg: string; text: string; grid: string; up: string; down: string }> = {
  light: { bg: '#ffffff', text: '#4b525c', grid: '#eef0f2', up: '#1a8f63', down: '#c0392b' },
  dark: { bg: '#0e1014', text: '#9aa1ac', grid: '#1a1d23', up: '#4fc79a', down: '#f0616a' },
};
