use anyhow::Result;
use evy_core::{
    efi::{Edit, Tree},
    storage::Storage,
};
use std::{fs, os::unix::fs::symlink, sync::atomic::AtomicBool};
#[test]
fn recovery() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().canonicalize()?;
    let s = Storage::open(&p)?;
    let flag = AtomicBool::new(false);
    let root = p.join("EFI");
    fs::create_dir_all(root.join("OC/Kexts"))?;
    fs::write(root.join("OC/config.plist"), b"bad data")?;
    let t = Tree::load(&root, &flag)?;
    assert!(t.review().issues.iter().any(|x| x.0 == "plist"));
    assert!(Tree::load(&root, &AtomicBool::new(true)).is_err());
    let m = t.save(&s, true, "manual", &flag)?;
    let copy = Tree::verify(&s, &m.id, &flag)?;
    let restored = copy.save(&s, false, "restore", &flag)?;
    assert_eq!(restored.files, m.files);
    assert_eq!(restored.dirs, m.dirs);
    fs::write(
        p.join("evytools/backups/efi")
            .join(&m.id)
            .join("EFI/OC/config.plist"),
        b"broken",
    )?;
    assert!(Tree::verify(&s, &m.id, &flag).is_err());
    symlink(root.join("OC/config.plist"), root.join("OC/link"))?;
    assert!(Tree::load(&root, &flag).is_err());
    Ok(())
}
#[tokio::test]
async fn formats() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().canonicalize()?;
    let s = Storage::open(&p)?;
    fs::create_dir(p.join("OC"))?;
    let edits: Vec<Edit> = serde_json::from_str(r#"[{"path":["Test"],"value":"42"}]"#)?;
    for binary in [true, false] {
        let mut dict = plist::Dictionary::new();
        dict.insert("Test".into(), 1.into());
        dict.insert("SystemSerialNumber".into(), "private".into());
        let v = plist::Value::Dictionary(dict);
        let f = p.join("OC/config.plist");
        if binary {
            v.to_file_binary(&f)?
        } else {
            v.to_file_xml(&f)?
        }
        let mut t = Tree::load(&p, &AtomicBool::new(false))?;
        assert!(t.validate(&s).await.is_err());
        t.edit(&edits)?;
        let r = t.review();
        assert_eq!(r.entries.len(), 1);
        assert_eq!(r.entries[0].2, "42");
    }
    Ok(())
}
#[test]
fn archives() -> Result<()> {
    use std::io::Write;
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().canonicalize()?.join("a.zip");
    fs::write(&p, b"corrupt")?;
    let stop = AtomicBool::new(false);
    assert!(Tree::load(&p, &stop).is_err());
    for key in ["../x", "OC/config.plist"] {
        let mut w = zip::ZipWriter::new(fs::File::create(&p)?);
        w.start_file(key, zip::write::SimpleFileOptions::default())?;
        w.write_all(b"x")?;
        w.finish()?;
        assert_eq!(Tree::load(&p, &stop).is_ok(), key.starts_with("OC"));
    }
    Ok(())
}
#[tokio::test]
#[ignore = "requires verified OpenCore 1.0.8 distribution"]
async fn official() -> Result<()> {
    let base = std::path::PathBuf::from(std::env::var("EVY_HOME")?);
    let s = Storage::open(base.parent().unwrap())?;
    let folder = tempfile::tempdir()?;
    let path = folder.path().canonicalize()?;
    fs::create_dir(path.join("OC"))?;
    let dist = base.join("dependencies/opencore");
    fs::copy(dist.join("Docs/Sample.plist"), path.join("OC/config.plist"))?;
    fs::copy(
        dist.join("X64/EFI/OC/OpenCore.efi"),
        path.join("OC/OpenCore.efi"),
    )?;
    let t = Tree::load(&path, &AtomicBool::new(false))?;
    let (pass, out) = t.validate(&s).await?;
    assert!(pass, "{out}");
    Ok(())
}
#[tokio::test]
#[ignore = "requires local intel macOS hardware"]
async fn native_sources() -> Result<()> {
    let now = std::time::Instant::now();
    let scan = evy_core::system::scan(true).await;
    let data = serde_json::to_value(scan)?;
    let sample = serde_json::to_value(evy_core::system::sample().await)?;
    assert_eq!(data["arch"], "x86_64");
    assert!(
        data["disks"]
            .as_array()
            .is_some_and(|list| list.iter().any(|entry| entry["format"] == "EFI"))
    );
    assert!(
        data["groups"]["SPDisplaysDataType"]
            .as_array()
            .is_some_and(|list| !list.is_empty())
    );
    assert!(
        sample["ticks"]
            .as_array()
            .is_some_and(|ticks| ticks.len() == 4)
    );
    assert!(sample["memory"]["used"].as_u64().is_some_and(|n| n > 0));
    assert!(data["power"]["sleep"].is_number());
    println!("hardware and monitor elapsed {:?}", now.elapsed());
    Ok(())
}

#[test]
fn bounded_large_log_keeps_total_and_counts_late_errors() {
    let mut data = b"00:100 OC: Checking OC/Kexts/VirtualSMC.kext\n".repeat(100_000);
    data.extend_from_slice(b"ACPI timeout\n");
    let trace = evy_core::trace::parse(&data);
    assert_eq!(trace.total, 100_001);
    assert_eq!(trace.lines.len(), 10_000);
    assert_eq!(
        trace.lines[0].2,
        "00:100 OC: Checking OC/Kexts/VirtualSMC.kext"
    );
    assert_eq!(trace.repeats["acpi | timeout"], 1);
}

#[test]
fn storage_refuses_a_future_schema_and_a_substituted_directory() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let root = temp.path().canonicalize()?;
    let store = Storage::open(&root)?;
    let db = store.dir("data/database")?.join("evytools.sqlite");
    let conn = rusqlite::Connection::open(db)?;
    conn.pragma_update(None, "user_version", 99)?;
    assert!(Storage::open(&root).is_err());
    assert_eq!(
        conn.query_row("PRAGMA user_version", [], |r| r.get::<_, u32>(0))?,
        99
    );
    drop(conn);
    fs::rename(root.join("evytools"), root.join("old"))?;
    fs::create_dir(root.join("evytools"))?;
    assert!(store.save("settings", "invalid").is_err());
    assert!(!root.join("evytools/data").exists());
    Ok(())
}
