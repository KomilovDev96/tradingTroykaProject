import { ApiError } from '../../shared/api/httpClient';
import { translateError, type useT } from '../../shared/i18n';

/** Telegram's own description says what to fix, so it is shown as it is. */
export function errorText(t: ReturnType<typeof useT>, e: unknown): string {
  if (e instanceof ApiError) return e.detail ?? translateError(t, e.code, e.status);
  return t('error.REQUEST_FAILED', { status: 0 });
}
