import { MoonOutlined, SunOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useT } from '../../../shared/i18n';
import { applyTheme, useThemeStore } from '../../../shared/theme';

/** Dark or light: one round button, the icon shows what a press gives. */
export function ThemeSwitch() {
  const t = useT();
  const dark = useThemeStore((s) => s.name === 'dark');
  const label = t(dark ? 'theme.toLight' : 'theme.toDark');
  return <Button shape="circle" className="theme-switch" icon={dark ? <SunOutlined /> : <MoonOutlined />} aria-label={label} title={label} onClick={() => applyTheme(dark ? 'light' : 'dark')} style={{ flexShrink: 0 }} />;
}
