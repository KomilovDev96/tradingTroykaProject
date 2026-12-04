import { GlobalOutlined } from '@ant-design/icons';
import { Select } from 'antd';
import { LANGUAGE_OPTIONS, useLanguageStore, useT } from '../../../shared/i18n';

/** Language picker. The globe prefix makes it recognisable as such; `.lang-select` gives it a 44px touch target on phones. */
export function LanguageSelect({ style }: { style?: React.CSSProperties }) {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  const t = useT();

  return (
    <Select
      className="lang-select"
      aria-label={t('app.language')}
      size="small"
      value={language}
      onChange={setLanguage}
      options={LANGUAGE_OPTIONS}
      prefix={<GlobalOutlined aria-hidden />}
      style={{ width: 140, ...style }}
      popupMatchSelectWidth={false}
    />
  );
}
