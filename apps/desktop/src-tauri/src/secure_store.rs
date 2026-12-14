//! Small secrets (the Supabase session) in the OS credential store: Windows
//! Credential Manager via `keyring`. Credential Manager caps one secret at
//! ~2.5 KB and a session JSON can be larger, so values are split into chunks:
//! `<key>#0..n` plus a `<key>#n` count, written last so a half-written value
//! reads as absent.

const SERVICE: &str = "com.voicedesktop.desktop";
const CHUNK: usize = 2000;
const MAX_CHUNKS: usize = 32; // 64 KB: far more than a session needs
const MAX_KEY_LEN: usize = 100;

/// Raw byte storage by name. Real: keyring. Tests: in memory.
pub trait SecretStore {
    fn get(&self, name: &str) -> Result<Option<Vec<u8>>, String>;
    fn set(&self, name: &str, value: &[u8]) -> Result<(), String>;
    /// Deleting a missing name is not an error.
    fn delete(&self, name: &str) -> Result<(), String>;
}

pub fn valid_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= MAX_KEY_LEN
        && key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

fn count_name(key: &str) -> String {
    format!("{key}#n")
}

fn chunk_name(key: &str, i: usize) -> String {
    format!("{key}#{i}")
}

fn read_count(store: &dyn SecretStore, key: &str) -> Result<Option<usize>, String> {
    let Some(raw) = store.get(&count_name(key))? else {
        return Ok(None);
    };
    let n = std::str::from_utf8(&raw)
        .ok()
        .and_then(|s| s.parse::<usize>().ok())
        .filter(|n| *n <= MAX_CHUNKS)
        .ok_or("Stored value is corrupt")?;
    Ok(Some(n))
}

pub fn get(store: &dyn SecretStore, key: &str) -> Result<Option<String>, String> {
    if !valid_key(key) {
        return Err("Invalid key".into());
    }
    let Some(n) = read_count(store, key)? else {
        return Ok(None);
    };
    let mut bytes = Vec::new();
    for i in 0..n {
        match store.get(&chunk_name(key, i))? {
            Some(part) => bytes.extend_from_slice(&part),
            None => return Ok(None), // incomplete: treat as signed out
        }
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| "Stored value is corrupt".into())
}

pub fn set(store: &dyn SecretStore, key: &str, value: &str) -> Result<(), String> {
    if !valid_key(key) {
        return Err("Invalid key".into());
    }
    let chunks: Vec<&[u8]> = value.as_bytes().chunks(CHUNK).collect();
    if chunks.len() > MAX_CHUNKS {
        return Err("Value too large".into());
    }
    remove(store, key)?;
    for (i, part) in chunks.iter().enumerate() {
        store.set(&chunk_name(key, i), part)?;
    }
    store.set(&count_name(key), chunks.len().to_string().as_bytes())
}

pub fn remove(store: &dyn SecretStore, key: &str) -> Result<(), String> {
    if !valid_key(key) {
        return Err("Invalid key".into());
    }
    let n = read_count(store, key).unwrap_or(Some(MAX_CHUNKS));
    store.delete(&count_name(key))?;
    for i in 0..n.unwrap_or(0) {
        store.delete(&chunk_name(key, i))?;
    }
    Ok(())
}

/// The OS credential store.
pub struct KeyringStore;

impl KeyringStore {
    fn entry(name: &str) -> Result<keyring::v1::Entry, String> {
        keyring::v1::Entry::new(SERVICE, name).map_err(|e| format!("Credential store: {e}"))
    }
}

impl SecretStore for KeyringStore {
    fn get(&self, name: &str) -> Result<Option<Vec<u8>>, String> {
        match Self::entry(name)?.get_secret() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::v1::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("Credential store: {e}")),
        }
    }

    fn set(&self, name: &str, value: &[u8]) -> Result<(), String> {
        Self::entry(name)?
            .set_secret(value)
            .map_err(|e| format!("Credential store: {e}"))
    }

    fn delete(&self, name: &str) -> Result<(), String> {
        match Self::entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::v1::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("Credential store: {e}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;

    #[derive(Default)]
    struct Mem(RefCell<HashMap<String, Vec<u8>>>);

    impl SecretStore for Mem {
        fn get(&self, name: &str) -> Result<Option<Vec<u8>>, String> {
            Ok(self.0.borrow().get(name).cloned())
        }
        fn set(&self, name: &str, value: &[u8]) -> Result<(), String> {
            assert!(value.len() <= 2560, "would exceed Credential Manager limit");
            self.0.borrow_mut().insert(name.into(), value.to_vec());
            Ok(())
        }
        fn delete(&self, name: &str) -> Result<(), String> {
            self.0.borrow_mut().remove(name);
            Ok(())
        }
    }

    #[test]
    fn round_trips_small_and_large_values() {
        let s = Mem::default();
        set(&s, "sb-session", "hi").unwrap();
        assert_eq!(get(&s, "sb-session").unwrap().as_deref(), Some("hi"));

        let big = "é".repeat(5000); // 10 KB of multi-byte UTF-8, split mid-character
        set(&s, "sb-session", &big).unwrap();
        assert_eq!(get(&s, "sb-session").unwrap(), Some(big));
    }

    #[test]
    fn shrinking_a_value_removes_old_chunks() {
        let s = Mem::default();
        set(&s, "k", &"x".repeat(6000)).unwrap();
        set(&s, "k", "short").unwrap();
        assert_eq!(get(&s, "k").unwrap().as_deref(), Some("short"));
        assert_eq!(s.0.borrow().len(), 2); // k#0 + k#n
    }

    #[test]
    fn missing_partial_and_removed_values_read_as_none() {
        let s = Mem::default();
        assert_eq!(get(&s, "k").unwrap(), None);
        set(&s, "k", &"x".repeat(4500)).unwrap();
        s.delete("k#1").unwrap();
        assert_eq!(get(&s, "k").unwrap(), None);
        remove(&s, "k").unwrap();
        assert!(s.0.borrow().is_empty());
    }

    #[test]
    fn rejects_bad_keys_and_oversized_values() {
        let s = Mem::default();
        for bad in ["", "a#b", "../x", "a b", &"k".repeat(101)] {
            assert!(set(&s, bad, "v").is_err(), "{bad}");
        }
        assert!(set(&s, "k", &"x".repeat(CHUNK * MAX_CHUNKS + 1)).is_err());
    }
}
