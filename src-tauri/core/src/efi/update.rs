use super::*;

const RELEASES: &str = include_str!("../../../../resources/kexts.txt");

#[derive(Serialize)]
pub struct Update {
    pub changes: Vec<(String, String, String)>,
    pub digest: String,
    pub archive: String,
    pub paths: Files,
    pub issues: Vec<(String, String)>,
    pub saved: Option<(String, String)>,
}

fn numeric(v: &str) -> Option<[u32; 4]> {
    let mut fields = [0; 4];
    for (index, part) in v.split('.').enumerate() {
        if !part.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        *fields.get_mut(index)? = part.parse().ok()?;
    }
    Some(fields)
}

impl Tree {
    fn replace_bundle(
        &mut self,
        zip: &mut zip::ZipArchive<Cursor<Vec<u8>>>,
        prefix: &str,
        name: &str,
        stop: &AtomicBool,
    ) -> Result<()> {
        let dest = format!("OC/Kexts/{name}/");
        ensure!(
            valid(name) && !name.contains('/') && name.ends_with(".kext"),
            "path"
        );
        ensure!(
            !self
                .files
                .keys()
                .any(|n| n.starts_with(&dest) && n[dest.len()..].contains(".kext/")),
            "bundle"
        );
        self.files.retain(|path, _| !path.starts_with(&dest));
        self.dirs.retain(|path| !path.starts_with(&dest));
        self.size = self.files.values().map(|v| v.len() as u64).sum();
        for index in 0..zip.len() {
            check(stop)?;
            let file = zip.by_index(index)?;
            let Some(tail) = file.name().strip_prefix(prefix) else {
                continue;
            };
            if file.is_dir() {
                continue;
            }
            ensure!(
                valid(tail) && file.enclosed_name().is_some() && !file.is_symlink(),
                "path"
            );
            let path = format!("{dest}{tail}");
            let mut bytes = vec![];
            file.take(MAX + 1).read_to_end(&mut bytes)?;
            self.add(path.clone(), bytes)?;
            for parent in Path::new(&path)
                .ancestors()
                .skip(1)
                .filter(|p| !p.as_os_str().is_empty())
            {
                self.dirs.insert(parent.to_str().context("path")?.into());
            }
        }
        Ok(())
    }

    pub fn update(
        &self,
        archive: &Path,
        store: &Storage,
        confirm: Option<&str>,
        stop: &AtomicBool,
    ) -> Result<Update> {
        check(stop)?;
        let bytes = read(archive, MAX)?;
        let digest = hash(&bytes);
        let mut pins = RELEASES
            .lines()
            .filter_map(|line| {
                let mut cols = line.split_whitespace();
                let prefix = cols.next()?.strip_suffix("Contents/Info.plist")?;
                let id = cols.next()?;
                let version = cols.next()?;
                (cols.next()? == digest).then_some((prefix, id, version))
            })
            .peekable();
        ensure!(pins.peek().is_some(), "pin");
        let config = self.config()?;
        let vault = config
            .as_dictionary()
            .and_then(|d| d.get("Misc"))
            .and_then(Value::as_dictionary)
            .and_then(|d| d.get("Security"))
            .and_then(Value::as_dictionary)
            .and_then(|d| d.get("Vault"))
            .and_then(Value::as_string);
        ensure!(
            vault == Some("Optional")
                && !self.files.keys().any(|p| matches!(
                    p.to_ascii_lowercase().as_str(),
                    "oc/vault.plist" | "oc/vault.sig"
                )),
            "vault"
        );
        let mut zip = zip::ZipArchive::new(Cursor::new(bytes))?;
        let mut next = self.clone();
        let old = self.review();
        let mut changes = vec![];
        for (prefix, id, version) in pins {
            let mut matches = old.kexts.iter().filter(|k| k.id == id);
            let Some(k) = matches.next() else { continue };
            ensure!(matches.next().is_none() && k.enabled.is_some(), "bundle");
            let from = numeric(&k.version).context("bundle")?;
            let to = numeric(version).context("bundle")?;
            ensure!(from <= to, "bundle");
            if from == to {
                continue;
            }
            next.replace_bundle(&mut zip, prefix, &k.name, stop)?;
            let upgraded = next.review();
            ensure!(
                upgraded.kexts.iter().any(|v| v.name == k.name
                    && v.id == id
                    && v.version == version
                    && matches!(v.arch.as_str(), "x86_64" | "universal")),
                "bundle"
            );
            changes.push((k.name.clone(), k.version.clone(), version.to_owned()));
        }
        ensure!(!changes.is_empty(), "unchanged");
        let report = next.review();
        let mut issues = report.issues;
        for k in report.kexts.iter().filter(|k| k.enabled == Some(true)) {
            let info = &next.files[&format!("OC/Kexts/{}/Contents/Info.plist", k.name)];
            let v = Value::from_reader(Cursor::new(info))?;
            if let Some(deps) = v
                .as_dictionary()
                .and_then(|d| d.get("OSBundleLibraries"))
                .and_then(Value::as_dictionary)
            {
                for (id, minimum) in deps.iter().filter(|(id, _)| !id.starts_with("com.apple.")) {
                    let required = minimum.as_string().and_then(numeric);
                    let installed = report
                        .kexts
                        .iter()
                        .find(|x| x.id == *id && x.enabled == Some(true))
                        .and_then(|x| numeric(&x.version));
                    if !installed.zip(required).is_some_and(|(a, b)| a >= b) {
                        issues.push(("dependency".into(), format!("{} ← {id}", k.name)))
                    }
                }
            }
        }
        let token = hash(&serde_json::to_vec(&(
            &self.source,
            &old.files,
            &report.files,
            &next.dirs,
            &digest,
        ))?);
        let mut plan = Update {
            changes,
            paths: self.diff(&next),
            digest: token,
            archive: digest,
            issues,
            saved: None,
        };
        if let Some(expected) = confirm {
            ensure!(plan.digest == expected && plan.issues.is_empty(), "changed");
            check(stop)?;
            let backup = self.save(store, true, "before kext update", stop)?;
            Self::verify(store, &backup.id, stop)?;
            let staged = next.save(store, false, "kext update", stop)?;
            plan.saved = Some((backup.id, staged.id));
        }
        Ok(plan)
    }
}

#[test]
fn release_versions_are_numeric() {
    assert!(numeric("1.10") > numeric("1.9.9"));
    assert_eq!(numeric("1.7"), numeric("1.7.0"));
    for invalid in ["", "1.-1", "1.0b", "1.2.3.4.5"] {
        assert_eq!(numeric(invalid), None)
    }
    for line in RELEASES.lines() {
        let cols = line.split_whitespace().collect::<Vec<_>>();
        assert_eq!(cols.len(), 5);
        assert!(numeric(cols[2]).is_some());
        assert_eq!(cols[3].len(), 64);
        assert!(cols[4].starts_with("https://github.com/acidanthera/"));
    }
}

#[test]
fn reject_unknown_archive_before_parsing() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let base = temp.path().canonicalize()?;
    let store = Storage::open(&base)?;
    let path = base.join("unknown.zip");
    fs::write(&path, b"not an official release")?;
    let err = Tree::default()
        .update(&path, &store, None, &AtomicBool::new(false))
        .err()
        .context("accepted")?;
    assert_eq!(err.to_string(), "pin");
    assert!(Tree::list(&store)?.is_empty());
    Ok(())
}

#[test]
#[ignore = "requires verified local Lilu RELEASE archive"]
fn stage_official_kext() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let base = temp.path().canonicalize()?;
    let store = Storage::open(&base)?;
    let archive = std::path::PathBuf::from(std::env::var("EVY_HOME")?)
        .join("dependencies/kext29/Lilu-1.7.2-RELEASE.zip");
    let stop = AtomicBool::new(false);
    let mut tree = Tree::default();
    let config = serde_json::json!({
    "ACPI":{"Add":[]},"Booter":{},"DeviceProperties":{},
    "Kernel":{"Block":[],"Patch":[],"Add":[{"Enabled":true,"BundlePath":"Lilu.kext","ExecutablePath":"Contents/MacOS/Lilu","PlistPath":"Contents/Info.plist"}]},
    "Misc":{"Tools":[],"Security":{"Vault":"Optional"}},"NVRAM":{},"PlatformInfo":{},"UEFI":{"Drivers":[]}
    });
    let mut xml = vec![];
    plist::to_writer_xml(&mut xml, &config)?;
    tree.add(CONFIG.into(), xml)?;
    tree.add("OC/OpenCore.efi".into(), vec![1])?;
    tree.add("BOOT/BOOTx64.efi".into(), vec![2])?;
    let mut info = vec![];
    plist::to_writer_xml(
        &mut info,
        &serde_json::json!({"CFBundleIdentifier":"as.vit9696.Lilu","CFBundleVersion":"1.7.1","CFBundleExecutable":"Lilu"}),
    )?;
    tree.add("OC/Kexts/Lilu.kext/Contents/Info.plist".into(), info)?;
    tree.add("OC/Kexts/Lilu.kext/Contents/MacOS/Lilu".into(), vec![1])?;
    tree.dirs = [
        "OC",
        "BOOT",
        "OC/Kexts",
        "OC/Kexts/Lilu.kext",
        "OC/Kexts/Lilu.kext/Contents",
        "OC/Kexts/Lilu.kext/Contents/MacOS",
    ]
    .into_iter()
    .map(String::from)
    .collect();
    let plan = tree.update(&archive, &store, None, &stop)?;
    assert_eq!(plan.changes.len(), 1);
    assert!(plan.issues.is_empty());
    assert!(tree.update(&archive, &store, Some("stale"), &stop).is_err());
    assert!(
        tree.update(&archive, &store, Some(&plan.digest), &AtomicBool::new(true))
            .is_err()
    );
    assert!(Tree::list(&store)?.is_empty());
    let (backup, stage) = tree
        .update(&archive, &store, Some(&plan.digest), &stop)?
        .saved
        .context("stage")?;
    let before = Tree::verify(&store, &backup, &stop)?;
    assert!(tree.diff(&before).is_empty());
    let after = Tree::load(&store.dir("staging")?.join(stage), &stop)?;
    assert_eq!(after.review().kexts[0].version, "1.7.2");
    assert!(
        after
            .diff(&tree)
            .keys()
            .all(|path| path.starts_with("OC/Kexts/Lilu.kext/"))
    );
    assert!(after.update(&archive, &store, None, &stop).is_err());
    Ok(())
}
