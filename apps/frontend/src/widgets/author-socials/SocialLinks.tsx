import type { ReactNode } from 'react';
import { FacebookOutlined, GlobalOutlined, InstagramOutlined, XOutlined, YoutubeOutlined } from '@ant-design/icons';
import { SOCIAL_KEYS, type SocialKey, type Socials } from '../../entities/author/api/authors';
import { useT, type TranslationKey } from '../../shared/i18n';
import { isSafeHttpUrl } from '../../shared/lib/socials';

/** @ant-design/icons has no Telegram glyph, so it is drawn inline. */
function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden focusable="false">
      <path d="M21.9 4.3a1 1 0 0 0-1.02-.17L2.7 11.1a1 1 0 0 0 .07 1.88l4.4 1.5 1.7 5.35a1 1 0 0 0 1.66.43l2.45-2.4 4.5 3.3a1 1 0 0 0 1.57-.6l3.1-15.1a1 1 0 0 0-.25-.46ZM9.5 14.1l7.9-5-6.3 6.1-.25 2.9-1.35-4Z" />
    </svg>
  );
}

export const SOCIAL_ICONS: Record<SocialKey, ReactNode> = {
  telegram: <TelegramIcon />,
  instagram: <InstagramOutlined />,
  youtube: <YoutubeOutlined />,
  x: <XOutlined />,
  facebook: <FacebookOutlined />,
  website: <GlobalOutlined />,
};

export const SOCIAL_LABEL: Record<SocialKey, TranslationKey> = {
  telegram: 'authors.social.telegram',
  instagram: 'authors.social.instagram',
  youtube: 'authors.social.youtube',
  x: 'authors.social.x',
  facebook: 'authors.social.facebook',
  website: 'authors.social.website',
};

/** Icon buttons that open the author's networks in a new tab. Renders nothing when there are none. */
export function SocialLinks({ socials, size = 'md', stop }: { socials?: Socials; size?: 'sm' | 'md'; stop?: boolean }) {
  const t = useT();
  const items = SOCIAL_KEYS.filter((k) => socials?.[k] && isSafeHttpUrl(socials[k] as string));
  if (items.length === 0) return null;
  return (
    <span className={`social-row social-row--${size}`}>
      {items.map((k) => (
        <a
          key={k}
          className="social-btn"
          href={socials?.[k]}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t(SOCIAL_LABEL[k])}
          title={t(SOCIAL_LABEL[k])}
          onClick={stop ? (e) => e.stopPropagation() : undefined}
        >
          {SOCIAL_ICONS[k]}
        </a>
      ))}
    </span>
  );
}
