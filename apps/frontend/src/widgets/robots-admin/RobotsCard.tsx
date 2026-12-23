import { DeleteOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Popconfirm, Skeleton, Switch, Tag, Typography, Upload } from 'antd';
import { adminRobotUrl, ROBOT_ACCEPT, ROBOT_MAX_BYTES, useAdminRobots, useDeleteRobot, useSetRobotEnabled, useUploadRobot } from '../../entities/robot/api/robots';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { ApiError } from '../../shared/api/httpClient';
import { translateError, useT } from '../../shared/i18n';

/** Admin: one robot file per strategy and the switch that lets users download it (off until turned on). */
export function RobotsCard() {
  const t = useT();
  const { message } = App.useApp();
  const query = useAdminRobots();
  const upload = useUploadRobot();
  const toggle = useSetRobotEnabled();
  const remove = useDeleteRobot();

  const fail = (err: unknown) => void message.error(err instanceof ApiError ? translateError(t, err.code, err.status) : t('error.REQUEST_FAILED', { status: 0 }));
  const send = (strategy: string, file: File) => {
    if (file.size > ROBOT_MAX_BYTES) return void message.error(t('error.ROBOT_TOO_LARGE'));
    upload.mutate({ strategy, file }, { onSuccess: () => void message.success(t('robots.uploaded')), onError: fail });
  };

  return (
    <Card title={t('robots.title')}>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title={t('robots.hint')} />
      {query.isLoading ? (
        <Skeleton active />
      ) : query.isError ? (
        <Alert type="error" showIcon title={t('error.REQUEST_FAILED', { status: 0 })} />
      ) : (
        <ul className="instr-list">
          {CATALOG.filter((s) => !s.adminOnly).map((s) => {
            const robot = query.data?.robots.find((r) => r.strategy === s.id);
            return (
              <li key={s.id} className="instr-row">
                <div className="instr-row__main">
                  <Typography.Text strong style={{ fontSize: 16 }}>
                    {t(s.nameKey)}
                  </Typography.Text>
                  {robot?.enabled && <Tag color="green">{t('robots.visible')}</Tag>}
                </div>
                <Typography.Text type="secondary" className="instr-row__status">
                  {robot ? `${robot.fileName} · ${Math.max(1, Math.round(robot.size / 1024))} KB · ${new Date(robot.updatedAt).toLocaleDateString()}` : t('robots.noFile')}
                </Typography.Text>
                <div className="robot-actions">
                  <Upload accept={ROBOT_ACCEPT} showUploadList={false} beforeUpload={(file) => (send(s.id, file), Upload.LIST_IGNORE)}>
                    <Button icon={<UploadOutlined />} loading={upload.isPending && upload.variables?.strategy === s.id}>
                      {robot ? t('robots.replace') : t('robots.upload')}
                    </Button>
                  </Upload>
                  {robot && (
                    <>
                      <Button icon={<DownloadOutlined />} href={adminRobotUrl(s.id)} aria-label={t('robots.download')} title={t('robots.download')} />
                      <Popconfirm title={t('robots.deleteConfirm')} onConfirm={() => remove.mutate(s.id, { onError: fail })}>
                        <Button danger icon={<DeleteOutlined />} aria-label={t('robots.delete')} title={t('robots.delete')} />
                      </Popconfirm>
                    </>
                  )}
                  <Switch
                    checked={robot?.enabled ?? false}
                    disabled={!robot}
                    loading={toggle.isPending && toggle.variables?.strategy === s.id}
                    aria-label={`${t('robots.allow')}: ${t(s.nameKey)}`}
                    onChange={(enabled) => toggle.mutate({ strategy: s.id, enabled }, { onError: fail })}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
