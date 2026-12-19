/** Demo reset scopes. Client-safe (used by the validator and the panel). */
export const RESET_SCOPES = [
  "everything",
  "cards",
  "packs",
  "puzzle",
  "onboarding",
] as const;
export type ResetScope = (typeof RESET_SCOPES)[number];
