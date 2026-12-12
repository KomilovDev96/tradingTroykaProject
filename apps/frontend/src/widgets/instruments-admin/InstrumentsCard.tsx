import { Alert, App, Card, Skeleton, Switch, Tag, Typography } from 'antd';
import { useInstrumentsQuery, useSetInstrumentEnabled, type InstrumentDTO } from '../../entities/instrument/api/instruments';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';

function statusKey(x: InstrumentDTO) {
  if (x.live) return 'instr.status.live' as const;
  return x.enabled ? ('instr.status.pending' as const) : ('instr.status.off' as const);
}

/** Admin: the catalog of pairs with a switch each. Everything except the main pair is off by default. */
export function InstrumentsCard() {
  const t = useT();
  const { message } = App.useApp();
  const query = useInstrumentsQuery();
  const toggle = useSetInstrumentEnabled();

  return (
    <Card title={t('instr.title')}>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title={t('instr.hint')} />
      {query.isLoading ? (
        <Skeleton active />
      ) : (
        <ul className="instr-list">
          {(query.data ?? []).map((x) => (
            <li key={x.id} className="instr-row">
              <div className="instr-row__main">
                <Typography.Text strong style={{ fontSize: 16 }}>
                  {x.name}
                </Typography.Text>
                <Tag>{t(`instr.kind.${x.kind}` as const)}</Tag>
                {x.alwaysOpen && <Tag color="blue">{t('instr.alwaysOpen')}</Tag>}
                {x.main && <Tag color="gold">{t('instr.main')}</Tag>}
              </div>
              <Typography.Text type="secondary" className="instr-row__status">
                {t(statusKey(x))}
              </Typography.Text>
              <Switch
                checked={x.enabled}
                disabled={x.main}
                loading={toggle.isPending && toggle.variables?.id === x.id}
                aria-label={x.name}
                onChange={(enabled) => toggle.mutate({ id: x.id, enabled }, { onError: (err) => void message.error(err instanceof ApiError ? translateError(t, err.code, err.status) : t('error.REQUEST_FAILED', { status: 0 })) })}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
