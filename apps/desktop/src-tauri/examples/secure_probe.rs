//! Manual check that the OS credential store works on this machine:
//! `cargo run --example secure_probe`. Writes, reads and deletes a dummy value.
use voice_desktop_lib::secure_store::{self, KeyringStore};

fn main() {
    let key = "voice-probe";
    let value = "probe-".repeat(1200); // ~7 KB: forces several chunks
    secure_store::set(&KeyringStore, key, &value).expect("set");
    let back = secure_store::get(&KeyringStore, key).expect("get");
    println!("MATCH={}", back.as_deref() == Some(value.as_str()));
    secure_store::remove(&KeyringStore, key).expect("remove");
    println!(
        "GONE={}",
        secure_store::get(&KeyringStore, key)
            .expect("get")
            .is_none()
    );
}
