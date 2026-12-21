import { useLayoutEffect } from 'react';
import { useMeQuery } from '../entities/session/api/session';
import { applyTheme } from '../shared/theme';

/** The super admin works in the dark theme; visitors and clients see the light one. */
export function ThemeByRole() {
  const me = useMeQuery();
  const role = me.data?.role;
  const known = !me.isPending;
  useLayoutEffect(() => {
    if (known) applyTheme(role === 'SUPERADMIN' ? 'neon' : 'light');
  }, [known, role]);
  return null;
}
