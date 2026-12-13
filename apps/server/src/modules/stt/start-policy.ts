import type { AppConfig } from '../config/config.types.js';
import type { StartCheck, StartMessage } from './stt.session.js';

/**
 * Applies admin settings to a dictation start. A disabled language is refused
 * (the user must pick another); a disabled style or Enhanced mode degrades to
 * plain text with a warning, so dictation never fails because of it.
 */
export function applyStartPolicy(start: StartMessage, config: AppConfig): StartCheck {
  if (!config.languages.includes(start.language)) {
    return { error: 'This language is turned off. Pick another one in Voice.' };
  }
  if (start.enhance && !config.enhance.enabled) {
    return {
      start: { ...start, enhance: null },
      warning: 'Enhanced mode is turned off; inserted as spoken.',
    };
  }
  if (start.enhance && !config.enhance.styles.includes(start.enhance)) {
    return {
      start: { ...start, enhance: null },
      warning: 'This style is turned off; inserted as spoken.',
    };
  }
  return { start };
}
