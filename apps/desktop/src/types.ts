// Mirrors src-tauri/src/{state,settings}.rs. Keep in sync.

export type Phase =
  | 'idle'
  | 'connecting'
  | 'recording'
  | 'finalizing'
  | 'enhancing'
  | 'inserting'
  | 'success'
  | 'error'
  | 'cancelled';

export type Mode = 'instant' | 'enhanced';
export const STYLES = ['natural', 'professional', 'casual', 'email'] as const;
export type Style = (typeof STYLES)[number];

export type Settings = {
  shortcut: string;
  mode: Mode;
  style: Style;
  language: string;
  /** False until the user picks their own mode/style/language. */
  customized: boolean;
};

export type PhasePayload = { phase: Phase; message: string | null };

export type ResultPayload = {
  text: string;
  raw: string;
  enhanced: boolean;
  warning: string | null;
  inserted: boolean;
};

export type Snapshot = {
  phase: Phase;
  settings: Settings;
  tokenConfigured: boolean;
  lastResult: ResultPayload | null;
  /** Fixed at build time; shown nowhere, used for account/config requests. */
  serverUrl: string;
};

export const EVENTS = {
  phase: 'dictation://phase',
  partial: 'dictation://partial',
  result: 'dictation://result',
  /** 0..1 mic loudness, ~25/s, sent to the indicator only. */
  level: 'dictation://level',
} as const;
