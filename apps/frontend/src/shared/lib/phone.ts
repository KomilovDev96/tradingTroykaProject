const digitsOf = (value: string) => value.replace(/\D/g, '');

/** «+998 90 999 99 99» for Uzbek numbers (also while typing); other countries stay as «+digits». */
export function formatPhone(value: string): string {
  let d = digitsOf(value);
  // A full number pasted after the ready-made prefix.
  if (d.startsWith('998998')) d = d.slice(3);
  if (d === '998') return value.endsWith(' ') ? '+998 ' : '+998';
  if (!d.startsWith('998')) return d ? `+${d.slice(0, 15)}` : value.startsWith('+') ? '+' : '';
  const rest = d.slice(3, 12);
  return ['+998', rest.slice(0, 2), rest.slice(2, 5), rest.slice(5, 7), rest.slice(7, 9)].filter(Boolean).join(' ');
}

/** 'empty' = nothing but the prefix, 'invalid' = incomplete or impossible length. */
export function checkPhoneInput(value: string | undefined): 'ok' | 'empty' | 'invalid' {
  const d = digitsOf(value ?? '');
  if (d === '' || d === '998') return 'empty';
  if (d.startsWith('998')) return d.length === 12 ? 'ok' : 'invalid';
  return d.length >= 9 && d.length <= 15 ? 'ok' : 'invalid';
}
