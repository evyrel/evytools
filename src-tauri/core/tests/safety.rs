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
#[ignore = "requires pinned OpenCore distributions"]
async fn official() -> Result<()> {
    let base = std::path::PathBuf::from(std::env::var("EVY_HOME")?);
    let s = Storage::open(base.parent().unwrap())?;
    let folder = tempfile::tempdir()?;
    let path = folder.path().canonicalize()?;
    fs::create_dir(path.join("OC"))?;
    for v in ["1.0.5", "1.0.6", "1.0.7", "1.0.8"] {
        let dist = base
            .join("dependencies/opencore")
            .join(if v == "1.0.8" { "" } else { v });
        fs::copy(dist.join("Docs/Sample.plist"), path.join("OC/config.plist"))?;
        fs::copy(
            dist.join("X64/EFI/OC/OpenCore.efi"),
            path.join("OC/OpenCore.efi"),
        )?;
        let t = Tree::load(&path, &AtomicBool::new(false))?;
        let (pass, out) = t.validate(&s).await?;
        assert_eq!(t.review().version.as_deref(), Some(v));
        assert!(pass, "{out}");
        println!("verified OpenCore {v}");
    }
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
        data["ram"]
            .as_str()
            .and_then(|s| s.parse::<u64>().ok())
            .is_some_and(|n| n > 0)
    );
    assert!(
        sample["capacity"]
            .as_u64()
            .is_some_and(|n| n > 0 && sample["available"].as_u64().is_some_and(|a| a <= n))
    );
    assert!(sample["uptime"].is_u64());
    assert_eq!(data["full"], true);
    assert!(data["disks"].as_array().is_some_and(|list| {
        list.iter()
            .any(|entry| entry["parent"] == "" && entry["physical"] == true)
    }));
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
    assert_eq!(trace.lines.len(), 100);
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

#[test]
fn preview_edit_and_reopen() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let root = tmp.path().canonicalize()?;
    let store = Storage::open(&root)?;
    let folder = root.join("fixture");
    fs::create_dir_all(folder.join("OC"))?;
    let path = folder.join("OC/config.plist");
    let stop = AtomicBool::new(false);
    for binary in [false, true] {
        let mut dict = plist::Dictionary::new();
        dict.insert("PlatformInfo".into(), "hidden".into());
        dict.insert("Case/Key".into(), plist::Value::String("unchanged".into()));
        dict.insert(
            "Items".into(),
            plist::Value::Array(vec![false.into(), true.into()]),
        );
        let v = plist::Value::Dictionary(dict);
        if binary {
            v.to_file_binary(&path)?
        } else {
            v.to_file_xml(&path)?
        }
        let source = fs::read(&path)?;
        let mut tree = Tree::load(&folder, &stop)?;
        let edits: Vec<Edit> = serde_json::from_str(
            r#"[
            {"path":["Items","0"],"op":"remove","value":""},
            {"path":["Items","1"],"op":"add","kind":"dictionary","value":""},
            {"path":["Items","1","Bytes"],"op":"add","kind":"data","value":"FE 01"},
            {"path":["Items","1","Bytes"],"value":"0a FF"},
            {"path":["Ratio"],"op":"add","kind":"real","value":"3.25"},
            {"path":["Time"],"op":"add","kind":"date","value":"2026-12-17T00:00:00Z"},
            {"path":["List"],"op":"add","kind":"array","value":""},
            {"path":["List","0"],"op":"add","kind":"integer","value":"18446744073709551615"}
        ]"#,
        )?;
        let (review, bytes) = tree.preview(&edits)?;
        assert_eq!(review.changes[3], ("FE01".into(), "0AFF".into()));
        assert!(!serde_json::to_string(&review)?.contains("hidden"));
        assert_eq!(bytes.starts_with(b"bplist"), binary);
        assert_eq!(
            tree.review().files["OC/config.plist"],
            evy_core::hash(&source)
        );
        tree.edit(&edits)?;
        let m = tree.save(&store, false, "edit", &stop)?;
        assert_eq!(m.files["OC/config.plist"], review.digest);
        let copy =
            plist::Value::from_file(store.dir("staging")?.join(m.id).join("EFI/OC/config.plist"))?;
        let d = copy.as_dictionary().unwrap();
        assert_eq!(d["Case/Key"].as_string(), Some("unchanged"));
        assert_eq!(d["PlatformInfo"].as_string(), Some("hidden"));
        assert_eq!(d["Ratio"].as_real(), Some(3.25));
        assert_eq!(d["Items"].as_array().unwrap()[0].as_boolean(), Some(true));
        assert!(d["Time"].as_date().is_some());
        assert_eq!(fs::read(&path)?, source);
        for invalid in [
            r#"{"path":["PlatformInfo"],"value":"changed"}"#,
            r#"{"path":["Items"],"op":"remove","value":""}"#,
            r#"{"path":["Ratio"],"value":"NaN"}"#,
            r#"{"path":["Items","1","Bytes"],"value":"0xF"}"#,
            r#"{"path":["Time"],"value":"yesterday"}"#,
            r#"{"path":["Ratio"],"op":"add","kind":"string","value":"bad"}"#,
            r#"{"path":["Items","8"],"op":"add","kind":"string","value":"bad"}"#,
            r#"{"path":[],"op":"remove","value":""}"#,
        ] {
            assert!(tree.edit(&[serde_json::from_str(invalid)?]).is_err());
            assert_eq!(tree.review().files["OC/config.plist"], review.digest);
        }
    }
    Ok(())
}

#[test]
fn checked_export_and_comparison() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let root = tmp.path().canonicalize()?;
    let store = Storage::open(&root)?;
    let folder = root.join("fixture");
    fs::create_dir_all(folder.join("OC/Empty"))?;
    let stop = AtomicBool::new(false);
    let path = folder.join("OC/test.txt");
    fs::write(&path, "A")?;
    let tree = Tree::load(&folder, &stop)?;
    let backup = tree.save_labeled(&store, true, "manual", ("First", "Test"), &stop)?;
    let (verified, copy) = Tree::verified(&store, &backup.id, &stop)?;
    assert_eq!(backup, verified);
    assert_eq!(copy.source, tree.source);
    fs::write(&path, "B")?;
    let other = Tree::load(&folder, &stop)?;
    assert_eq!(tree.diff(&other)["OC/test.txt"], "~");
    let zip = Tree::export_verified(&store, &backup.id, &stop)?;
    assert!(
        tree.diff(&Tree::load(&store.dir("reports")?.join(zip), &stop)?)
            .is_empty()
    );
    assert!(Tree::export_verified(&store, "../", &stop).is_err());
    assert!(Tree::export_verified(&store, &backup.id, &AtomicBool::new(true)).is_err());
    fs::write(
        store
            .dir("backups/efi")?
            .join(&backup.id)
            .join("manifest.json"),
        b"{}",
    )?;
    assert!(Tree::export_verified(&store, &backup.id, &stop).is_err());
    Ok(())
}

#[test]
fn reject_changed_mount() {
    use evy_core::system::{Disk, verified_mount};
    let uuid = "00000000-0000-0000-0000-000000000000";
    let disks = [Disk {
        id: "disk0s1".into(),
        parent: "disk0".into(),
        uuid: uuid.into(),
        format: "EFI".into(),
        mounted: true,
        mount: "/".into(),
        ..Default::default()
    }];
    for (id, parent) in [
        ("disk1s1", "disk0"),
        ("disk0s1", "disk1"),
        ("disk0s1", "disk0"),
    ] {
        assert!(verified_mount(&disks, id, parent, uuid).is_err());
    }
}

#[tokio::test]
#[ignore = "requires pinned OpenCore distribution and Intel macOS"]
async fn local_workbench() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let root = tmp.path().canonicalize()?;
    let store = Storage::open(&root)?;
    let ports = evy_core::usb::scan(&store).await?;
    assert!(!ports.is_empty());
    evy_core::usb::save(&store, &ports, &Default::default(), true)?;
    let source = std::path::PathBuf::from(std::env::var("EVY_HOME")?).join("dependencies/opencore");
    let dist = store.dir("dependencies/opencore")?;
    store.dir("dependencies/opencore/Utilities/ocvalidate")?;
    for file in ["oc.zip", "Utilities/ocvalidate/ocvalidate"] {
        fs::copy(source.join(file), dist.join(file))?;
    }
    let input = root.join("original/OC");
    fs::create_dir_all(&input)?;
    fs::copy(source.join("Docs/Sample.plist"), input.join("config.plist"))?;
    let stop = AtomicBool::new(false);
    let tree = Tree::load(&root.join("original"), &stop)?;
    let (plan, result) = tree.assemble(&store, "1.0.8", None, &stop).await?;
    assert!(result.is_none() && plan.valid);
    assert!(plan.added.contains_key("BOOT/BOOTx64.efi"));
    assert!(plan.added.contains_key("OC/OpenCore.efi"));
    assert!(
        tree.assemble(&store, "1.0.8", Some("changed"), &stop)
            .await
            .is_err()
    );
    assert!(Tree::list(&store)?.is_empty());
    let (_, saved) = tree
        .assemble(&store, "1.0.8", Some(&plan.digest), &stop)
        .await?;
    let (backup, id) = saved.unwrap();
    assert!(tree.diff(&Tree::verify(&store, &backup, &stop)?).is_empty());
    let copy = Tree::load(&store.dir("staging")?.join(id), &stop)?;
    assert_eq!(copy.review().version.as_deref(), Some("1.0.8"));
    assert!(!input.join("OpenCore.efi").exists());
    assert!(tree.diff(&copy).values().all(|x| x == "+"));
    Ok(())
}

#[tokio::test]
#[ignore = "requires EVY_HOME on a mounted local volume under /Volumes"]
async fn selected_volume_sample() -> Result<()> {
    use evy_core::system::{Volume, disks, sample_for};
    let home = std::path::PathBuf::from(std::env::var("EVY_HOME")?).canonicalize()?;
    let rows = disks().await?;
    let selected = rows
        .iter()
        .filter(|row| !row.mount.is_empty() && home.starts_with(&row.mount))
        .find_map(Volume::from_disk)
        .ok_or_else(|| anyhow::anyhow!("local data volume missing"))?;
    let data = serde_json::to_value(sample_for(Some(selected)).await)?;
    let capacity = data["capacity"].as_u64().unwrap_or(0);
    assert!(capacity > 0);
    assert!(data["available"].as_u64().is_some_and(|n| n <= capacity));
    if !data["gpu_c"].is_null() {
        assert!(
            data["gpu_c"]
                .as_u64()
                .is_some_and(|n| (1..=150).contains(&n))
        );
    }
    Ok(())
}
