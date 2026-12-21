import { Tabs } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { useT } from '../../shared/i18n';
import { SubscriptionGateCard } from '../admin/SubscriptionGateCard';
import { TelegramMiniAppCard } from '../admin/TelegramMiniAppCard';
import { HistoryCard } from './HistoryCard';
import { PostsCard } from './PostsCard';
import { SignalChannelsCard } from './SignalChannelsCard';

/** The Telegram page of the admin panel. The open tab is kept in the address, so a refresh stays on it. */
export function TelegramSettings() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  return (
    <Tabs
      activeKey={params.get('tab') ?? 'channels'}
      onChange={(tab) => setParams({ tab }, { replace: true })}
      items={[
        { key: 'channels', label: t('signals.channelsTitle'), children: <SignalChannelsCard part="channels" /> },
        { key: 'posts', label: t('posts.tab'), children: <PostsCard /> },
        { key: 'history', label: t('history.title'), children: <HistoryCard /> },
        { key: 'bot', label: t('signals.botTitle'), children: <SignalChannelsCard part="bot" /> },
        { key: 'miniapp', label: 'Mini App', children: <TelegramMiniAppCard /> },
        { key: 'gate', label: t('gateAdmin.tab'), children: <SubscriptionGateCard /> },
      ]}
    />
  );
}
