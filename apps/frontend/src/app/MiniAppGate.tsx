import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Result, Spin } from 'antd';
import { getJson } from '../shared/api/httpClient';
import { useT } from '../shared/i18n';
import { isMiniApp } from '../shared/telegram/miniApp';

/** Inside Telegram, nothing opens while the super admin has the Mini App switched off. The site is not affected. */
export function MiniAppGate({ children }: { children: ReactNode }) {
  const t = useT();
  const mini = isMiniApp();
  const { data, isLoading } = useQuery({
    queryKey: ['miniapp-status'],
    queryFn: () => getJson<{ active: boolean }>('/api/auth/telegram/status'),
    enabled: mini,
    refetchInterval: 30_000,
  });
  if (mini && isLoading) return <Spin style={{ display: 'block', marginTop: 80 }} />;
  if (mini && data?.active === false) return <Result status="warning" title={t('tgapp.closed')} />;
  return children;
}
