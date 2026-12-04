import { useState } from 'react';
import { App, Button, DatePicker, Form, Input, Modal, Switch, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useCreateBanner, useUpdateBanner, BANNER_LIMITS, type BannerDTO, type BannerInput } from '../../entities/banner/api/banners';
import { translateError, useT } from '../../shared/i18n';
import type { ApiError } from '../../shared/api/httpClient';
import { isValidBannerLink } from '../../shared/lib/bannerLink';
import { BannerSlide } from '../home-banner/BannerCarousel';
import { BannerImageError, bannerImageFromFile } from './bannerImage';

type FormValues = { title?: string; text?: string; buttonLabel?: string; linkUrl?: string; active: boolean; startsAt?: Dayjs | null; endsAt?: Dayjs | null };

/** Create/edit dialog for a banner with a live preview of the slide. `banner`: null = closed, 'new' = create. */
export function BannerForm({ banner, onClose }: { banner: BannerDTO | 'new' | null; onClose: () => void }) {
  const t = useT();
  const { message } = App.useApp();
  const create = useCreateBanner();
  const update = useUpdateBanner();
  const [form] = Form.useForm<FormValues>();
  const [image, setImage] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const editing = banner && banner !== 'new' ? banner : null;

  // The picture lives outside the antd form; reset it whenever a different banner (or "new") is opened.
  const [seen, setSeen] = useState(banner);
  if (seen !== banner) {
    setSeen(banner);
    setImage(banner && banner !== 'new' ? banner.image : null);
    setImageError(null);
  }

  const title = Form.useWatch('title', form) ?? '';
  const text = Form.useWatch('text', form) ?? '';
  const buttonLabel = Form.useWatch('buttonLabel', form) ?? '';
  const linkUrl = Form.useWatch('linkUrl', form) ?? '';

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      setImage(await bannerImageFromFile(file));
      setImageError(null);
    } catch (e) {
      setImageError(e instanceof BannerImageError && e.reason === 'big' ? t('banners.imageTooBig') : t('banners.imageBad'));
    }
  };

  const submit = async (v: FormValues) => {
    if (!image) {
      setImageError(t('banners.imageRequired'));
      return;
    }
    const body: BannerInput = {
      title: (v.title ?? '').trim(),
      text: (v.text ?? '').trim(),
      buttonLabel: (v.buttonLabel ?? '').trim(),
      linkUrl: (v.linkUrl ?? '').trim(),
      image,
      active: v.active,
      startsAt: v.startsAt ? v.startsAt.toISOString() : null,
      endsAt: v.endsAt ? v.endsAt.toISOString() : null,
    };
    try {
      if (editing) await update.mutateAsync({ id: editing.id, ...body });
      else await create.mutateAsync(body);
      message.success(t('banners.saved'));
      onClose();
    } catch (err) {
      const e = err as ApiError;
      message.error(e.code === 'INVALID_BANNER' ? t('banners.failed') : translateError(t, e.code, e.status ?? 0));
    }
  };

  return (
    <Modal
      open={banner !== null}
      title={editing ? t('banners.edit') : t('banners.add')}
      okText={t('banners.save')}
      cancelText={t('banners.cancel')}
      confirmLoading={create.isPending || update.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
      width={720}
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto', paddingInline: 2 } }}
    >
      <Typography.Text type="secondary">{t('banners.preview')}</Typography.Text>
      <div className="banner-preview" aria-label={t('banners.preview')}>
        {image ? (
          <BannerSlide preview slide={{ image, title, text, buttonLabel, linkUrl }} />
        ) : (
          <div className="banner-preview__empty">{t('banners.imageRequired')}</div>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0 4px' }}>
        <Button onClick={() => document.getElementById('banner-image-file')?.click()}>{t('banners.upload')}</Button>
        <Typography.Text type="secondary">{t('banners.imageHint')}</Typography.Text>
        <input
          id="banner-image-file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {imageError && (
        <Typography.Text type="danger" role="alert" style={{ display: 'block', marginBottom: 8 }}>
          {imageError}
        </Typography.Text>
      )}

      <Form form={form} layout="vertical" onFinish={submit}
        style={{ marginTop: 12 }}
        initialValues={{
          title: editing?.title ?? '',
          text: editing?.text ?? '',
          buttonLabel: editing?.buttonLabel ?? '',
          linkUrl: editing?.linkUrl ?? '',
          active: editing?.active ?? true,
          startsAt: editing?.startsAt ? dayjs(editing.startsAt) : null,
          endsAt: editing?.endsAt ? dayjs(editing.endsAt) : null,
        }}
      >
        <Form.Item name="title" label={t('banners.fieldTitle')}>
          <Input maxLength={BANNER_LIMITS.title} showCount />
        </Form.Item>
        <Form.Item name="text" label={t('banners.fieldText')}>
          <Input.TextArea maxLength={BANNER_LIMITS.text} showCount autoSize={{ minRows: 2, maxRows: 4 }} />
        </Form.Item>
        <div className="banner-form-row">
          <Form.Item name="buttonLabel" label={t('banners.fieldButton')} dependencies={['linkUrl']} rules={[({ getFieldValue }) => ({ validator: (_, v: string | undefined) => (getFieldValue('linkUrl')?.trim() && !v?.trim() ? Promise.reject(new Error(t('banners.buttonNeedsLabel'))) : Promise.resolve()) })]}>
            <Input maxLength={BANNER_LIMITS.button} showCount />
          </Form.Item>
          <Form.Item
            name="linkUrl"
            label={t('banners.fieldLink')}
            extra={t('banners.linkHint')}
            dependencies={['buttonLabel']}
            rules={[
              { validator: (_, v: string | undefined) => (isValidBannerLink(v ?? '') ? Promise.resolve() : Promise.reject(new Error(t('banners.linkInvalid')))) },
              ({ getFieldValue }) => ({ validator: (_, v: string | undefined) => (getFieldValue('buttonLabel')?.trim() && !v?.trim() ? Promise.reject(new Error(t('banners.linkNeeded'))) : Promise.resolve()) }),
            ]}
          >
            <Input placeholder="/strategies  или  https://…" maxLength={300} />
          </Form.Item>
        </div>
        <div className="banner-form-row">
          <Form.Item name="startsAt" label={t('banners.startsAt')}>
            <DatePicker showTime style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="endsAt"
            label={t('banners.endsAt')}
            dependencies={['startsAt']}
            rules={[({ getFieldValue }) => ({ validator: (_, v: Dayjs | null | undefined) => (v && getFieldValue('startsAt') && v.isBefore(getFieldValue('startsAt')) ? Promise.reject(new Error(t('banners.datesOrder'))) : Promise.resolve()) })]}
          >
            <DatePicker showTime style={{ width: '100%' }} />
          </Form.Item>
        </div>
        <Form.Item name="active" label={t('banners.fieldActive')} valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  );
}
