import { Card } from 'antd';

/** The post as Telegram shows it. The server's text uses only <b> and <i>; anything else is shown as it is. */
export function MessagePreview({ text, image }: { text: string; image: string | null }) {
  let bold = false;
  let italic = false;
  const parts = text.split(/(<\/?[bi]>)/).map((part, i) => {
    const tag = /^<(\/?)([bi])>$/.exec(part);
    if (tag) {
      if (tag[2] === 'b') bold = !tag[1];
      else italic = !tag[1];
      return null;
    }
    return (
      <span key={i} style={{ fontWeight: bold ? 700 : undefined, fontStyle: italic ? 'italic' : undefined }}>
        {part}
      </span>
    );
  });
  return (
    <Card size="small" style={{ marginTop: 16 }} cover={image ? <img src={image} alt="" style={{ width: '100%' }} /> : undefined}>
      <div style={{ whiteSpace: 'pre-wrap' }}>{parts}</div>
    </Card>
  );
}
