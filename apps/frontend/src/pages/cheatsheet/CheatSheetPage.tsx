import { Typography } from 'antd';
import { useT } from '../../shared/i18n';
import { PatternCatalog } from '../strategies/PatternCatalog';
import { PatternGuide } from '../strategies/PatternGuide';

/** Candle cheat sheet for traders. The super admin turns the page on per user (off by default): see the «Cheat sheet» switch in the users table. */
export function CheatSheetPage() {
  const t = useT();
  return (
    <div className="how how--wide">
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        {t('cs.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('cs.lead')}</Typography.Paragraph>
      <PatternGuide />
      <PatternCatalog />
    </div>
  );
}
