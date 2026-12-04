/** Pure rules for who gets a NEW position of a strategy. No DB here so they can be tested directly. */
export interface RecipientCandidate {
  id: string;
  role: 'USER' | 'SUPERADMIN';
  analysisPaused: boolean;
}

/**
 * An account receives a new position only when it has switched the strategy ON (no row = OFF),
 * hasn't paused analysis globally, and — for the AI modules — is a super admin.
 */
export function selectRecipients(candidates: RecipientCandidate[], enabledIds: ReadonlySet<string>, superAdminOnly: boolean): string[] {
  return candidates
    .filter((a) => !a.analysisPaused && enabledIds.has(a.id) && (!superAdminOnly || a.role === 'SUPERADMIN'))
    .map((a) => a.id);
}
