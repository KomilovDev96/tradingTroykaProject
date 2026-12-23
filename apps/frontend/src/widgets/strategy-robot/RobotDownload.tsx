import { DownloadOutlined, RobotOutlined } from '@ant-design/icons';
import { Alert, Button } from 'antd';
import { robotUrl, useRobots } from '../../entities/robot/api/robots';
import { useT } from '../../shared/i18n';
import { isMiniApp } from '../../shared/telegram/miniApp';

/** The strategy's ready-made robot, or a line saying there is no robot file (none uploaded, or not switched on). */
export function RobotDownload({ strategy }: { strategy: string }) {
  const t = useT();
  const { data } = useRobots();
  // Say «no file» only once the list has arrived: not while loading and not when the request failed.
  if (!data) return null;
  if (!data.robots.some((r) => r.strategy === strategy)) return <Alert type="info" showIcon icon={<RobotOutlined />} title={t('robots.card.none')} />;
  // MetaTrader robots run on a computer, and Telegram's window can't save files: there we only say where to get it.
  const mini = isMiniApp();
  return (
    <Alert
      type="info"
      showIcon
      icon={<RobotOutlined />}
      title={t('robots.card.title')}
      description={
        <>
          {mini ? t('robots.card.mini') : t('robots.card.text')}{' '}
          <a href="/robot-guide.html" target="_blank" rel="noopener">
            {t('robots.card.guide')}
          </a>
        </>
      }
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
