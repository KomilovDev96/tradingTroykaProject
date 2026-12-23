import { DownloadOutlined, RobotOutlined } from '@ant-design/icons';
import { Alert, Button } from 'antd';
import { robotUrl, useRobots } from '../../entities/robot/api/robots';
import { useT } from '../../shared/i18n';
import { isMiniApp } from '../../shared/telegram/miniApp';

/** The strategy's ready-made robot; nothing at all until the super admin switches it on. */
export function RobotDownload({ strategy }: { strategy: string }) {
  const t = useT();
  const robot = useRobots().data?.robots.find((r) => r.strategy === strategy);
  if (!robot) return null;
  // MetaTrader robots run on a computer, and Telegram's window can't save files: there we only say where to get it.
  const mini = isMiniApp();
  return (
    <Alert
      type="info"
      showIcon
      icon={<RobotOutlined />}
      title={t('robots.card.title')}
      description={mini ? t('robots.card.mini') : t('robots.card.text')}
      action={
        mini ? undefined : (
          <Button type="primary" icon={<DownloadOutlined />} href={robotUrl(strategy)}>
            {t('robots.download')}
          </Button>
        )
      }
    />
  );
}
