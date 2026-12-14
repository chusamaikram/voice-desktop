import { invoke } from '@tauri-apps/api/core';
import type { SupportedStorage } from '@supabase/supabase-js';

/**
 * supabase-js session storage backed by Windows Credential Manager (Rust
 * secure_store) instead of plain WebView localStorage.
 */
export const secureStorage: SupportedStorage = {
  getItem: (key) => invoke<string | null>('secure_get', { key }),
  setItem: (key, value) => invoke<null>('secure_set', { key, value }).then(() => undefined),
  removeItem: (key) => invoke<null>('secure_remove', { key }).then(() => undefined),
};
