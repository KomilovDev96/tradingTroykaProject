import { Segmented } from 'antd';
import { useT } from '../../../shared/i18n';
import { useThemeStore, type ThemeName } from '../../../shared/theme';

export function ThemeSwitch({ block }: { block?: boolean }) {
  const t = useT();
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);

  return (
    <Segmented<ThemeName>
      aria-label={t('app.theme')}
      size="small"
      block={block}
      value={theme}
      onChange={setTheme}
      options={[
        { value: 'neon', label: t('theme.neon') },
        { value: 'ocean', label: t('theme.ocean') },
      ]}
    />
  );
}
