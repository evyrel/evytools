use crate::{
    create, hash, now, read,
    storage::{Storage, unique},
};
use anyhow::{Context, Result, ensure};
use plist::Value;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::{Cursor, Read},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
const LIMIT: u64 = 256 * 1024 * 1024;
const MAX: u64 = 64 * 1024 * 1024;
const CONFIG: &str = "OC/config.plist";
mod builder;
mod editor;
mod update;
pub use editor::{Edit, Preview};
pub const VALIDATORS: &str = include_str!("../../../resources/validators.txt");
fn validator(loader: &str) -> Option<(&'static str, &'static str)> {
    VALIDATORS.lines().find_map(|line| {
        let mut row = line.split_whitespace();
        let version = row.next()?;
        let _archive = row.next()?;
        (row.next()? == loader).then_some((version, row.next()?))
    })
}
type Files = BTreeMap<String, String>;
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Manifest {
    pub id: String,
    pub stamp: u64,
    pub source: String,
    pub version: Option<String>,
    pub reason: String,
    pub files: Files,
    pub dirs: BTreeSet<String>,
    pub verified: bool,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub comment: String,
}
#[derive(Clone, Default)]
pub struct Tree {
    files: BTreeMap<String, Vec<u8>>,
    dirs: BTreeSet<String>,
    size: u64,
    pub source: String,
}
fn valid(name: &str) -> bool {
    name.len() < 800
        && name.split('/').count() < 32
        && name.split('/').all(|x| {
            !matches!(x, "" | "." | "..")
                && !x.contains([':', '\\'])
                && !x.chars().any(char::is_control)
        })
}
fn check(stop: &AtomicBool) -> Result<()> {
    ensure!(!stop.load(Ordering::Relaxed), "cancel");
    Ok(())
}
impl Tree {
    fn add(&mut self, name: String, bytes: Vec<u8>) -> Result<()> {
        self.size += bytes.len() as u64;
        ensure!(
            valid(&name)
                && self.size <= LIMIT
                && bytes.len() as u64 <= MAX
                && self.files.len() < 8192
                && self.files.insert(name, bytes).is_none(),
            "size"
        );
        Ok(())
    }
    fn walk(&mut self, root: &Path, dir: &Path, stop: &AtomicBool) -> Result<()> {
        for entry in fs::read_dir(dir)? {
            check(stop)?;
            let path = entry?.path();
            let name = path
                .strip_prefix(root)?
                .to_str()
                .context("path")?
                .to_owned();
            ensure!(valid(&name) && self.dirs.len() < 4096, "path");
            let m = path.symlink_metadata()?;
            if m.is_dir() {
                self.dirs.insert(name);
                self.walk(root, &path, stop)?;
            } else {
                ensure!(m.is_file(), "path");
                self.add(name, read(&path, MAX)?)?;
            }
        }
        Ok(())
    }
    pub fn load(path: &Path, stop: &AtomicBool) -> Result<Self> {
        check(stop)?;
        ensure!(path.canonicalize()? == path, "path");
        let mut tree = Self {
            source: hash(path.as_os_str().as_encoded_bytes()),
            ..Default::default()
        };
        if path.is_dir() {
            let root = if path.join("EFI").is_dir() {
                path.join("EFI")
            } else {
                path.to_owned()
            };
            ensure!(
                root.canonicalize()? == root
                    && (root.join("OC").is_dir() || root.join("BOOT").is_dir()),
                "efi"
            );
            tree.walk(&root, &root, stop)?;
        } else {
            let mut zip = zip::ZipArchive::new(Cursor::new(read(path, LIMIT)?))?;
            ensure!(zip.len() <= 8192, "size");
            let prefix = if zip.file_names().any(|n| n.starts_with("EFI/")) {
                "EFI/"
            } else {
                ""
            };
            for i in 0..zip.len() {
                check(stop)?;
                let file = zip.by_index(i)?;
                let raw = file.name().trim_end_matches('/');
                ensure!(
                    valid(raw) && file.enclosed_name().is_some() && !file.is_symlink(),
                    "path"
                );
                let Some(name) = raw.strip_prefix(prefix) else {
                    continue;
                };
                let name = name.to_owned();
                if file.is_dir() {
                    tree.dirs.insert(name);
                    continue;
                }
                let mut buf = vec![];
                file.take(MAX + 1).read_to_end(&mut buf)?;
                tree.add(name.clone(), buf)?;
                let mut parent = Path::new(&name);
                while let Some(p) = parent.parent() {
                    if p.as_os_str().is_empty() {
                        break;
                    }
                    tree.dirs.insert(p.to_str().context("path")?.into());
                    parent = p;
                }
            }
        }
        ensure!(
            tree.files
                .keys()
                .any(|k| k.starts_with("OC/") || k.starts_with("BOOT/")),
            "efi"
        );
        Ok(tree)
    }
    fn hashes(&self) -> Files {
        self.files
            .iter()
            .map(|(k, v)| (k.clone(), hash(v)))
            .collect()
    }
    fn version(&self) -> Option<String> {
        self.files
            .get("OC/OpenCore.efi")
            .and_then(|v| validator(&hash(v)))
            .map(|(v, _)| v.into())
    }
    pub fn diff(&self, other: &Self) -> Files {
        let a = self.hashes();
        let b = other.hashes();
        a.keys()
            .chain(b.keys())
            .filter(|k| a.get(*k) != b.get(*k))
            .map(|k| {
                (
                    k.clone(),
                    if !a.contains_key(k) {
                        "+"
                    } else if !b.contains_key(k) {
                        "-"
                    } else {
                        "~"
                    }
                    .into(),
                )
            })
            .collect()
    }
    fn write(&self, root: &Path, stop: &AtomicBool) -> Result<()> {
        fs::create_dir(root)?;
        for dir in &self.dirs {
            check(stop)?;
            fs::create_dir(root.join(dir))?;
        }
        for (name, bytes) in &self.files {
            check(stop)?;
            create(&root.join(name), bytes)?;
        }
        let copy = Self::load(root, stop)?;
        ensure!(
            copy.hashes() == self.hashes() && copy.dirs == self.dirs,
            "integrity"
        );
        Ok(())
    }
    pub fn save(
        &self,
        store: &Storage,
        backup: bool,
        reason: &str,
        stop: &AtomicBool,
    ) -> Result<Manifest> {
        self.save_labeled(store, backup, reason, ("", ""), stop)
    }
    pub fn save_labeled(
        &self,
        store: &Storage,
        backup: bool,
        reason: &str,
        labels: (&str, &str),
        stop: &AtomicBool,
    ) -> Result<Manifest> {
        let (name, comment) = labels;
        ensure!(
            name.chars().count() <= 80
                && comment.chars().count() <= 512
                && !name.chars().chain(comment.chars()).any(char::is_control),
            "size"
        );
        check(stop)?;
        store.reserve(self.size + 12_000_000)?;
        let id = unique();
        let root = store
            .dir(if backup { "backups/efi" } else { "staging" })?
            .join(&id);
        let work = tempfile::Builder::new()
            .prefix(".partial-")
            .tempdir_in(root.parent().context("path")?)?;
        self.write(&work.path().join("EFI"), stop)?;
        let m = Manifest {
            id,
            stamp: now(),
            source: self.source.clone(),
            version: self.version(),
            reason: reason.into(),
            files: self.hashes(),
            dirs: self.dirs.clone(),
            verified: true,
            name: name.trim().into(),
            comment: comment.trim().into(),
        };
        let data = serde_json::to_vec_pretty(&m)?;
        ensure!(data.len() <= 10_000_000, "size");
        create(&work.path().join("manifest.json"), &data)?;
        check(stop)?;
        ensure!(
            !root.try_exists()? && work.path().canonicalize()? == work.path(),
            "path"
        );
        if backup {
            store.save(&format!("digest-{}", m.id), &hash(&data))?;
        }
        fs::rename(work.path(), &root)?;
        let _ = work.keep();
        store.save(
            if backup {
                "backup"
            } else if matches!(reason, "edit" | "build" | "kext update") {
                "stage"
            } else {
                "restore"
            },
            &format!("{} {}", m.id, hash(&data)),
        )?;
        Ok(m)
    }
    pub fn verify(store: &Storage, id: &str, stop: &AtomicBool) -> Result<Self> {
        Self::verified(store, id, stop).map(|(_, tree)| tree)
    }
    pub fn verified(store: &Storage, id: &str, stop: &AtomicBool) -> Result<(Manifest, Self)> {
        check(stop)?;
        ensure!(
            id.len() <= 48
                && !id.is_empty()
                && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'),
            "path"
        );
        let root = store.dir("backups/efi")?.join(id);
        let data = read(&root.join("manifest.json"), 10_000_000)?;
        let m: Manifest = serde_json::from_slice(&data)?;
        ensure!(
            m.id == id
                && store.last(&format!("digest-{id}"))?.as_deref() == Some(hash(&data).as_str()),
            "integrity"
        );
        let mut tree = Self::load(&root.join("EFI"), stop)?;
        ensure!(tree.hashes() == m.files && tree.dirs == m.dirs, "integrity");
        tree.source.clone_from(&m.source);
        Ok((m, tree))
    }
    pub fn export_verified(store: &Storage, id: &str, stop: &AtomicBool) -> Result<String> {
        use std::io::Write;
        let (manifest, tree) = Self::verified(store, id, stop)?;
        store.reserve(tree.size + 8_388_608)?;
        let dir = store.dir("reports")?;
        let mut archive = tempfile::NamedTempFile::new_in(&dir)?;
        let mut writer = zip::ZipWriter::new(archive.as_file_mut());
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        for path in &tree.dirs {
            check(stop)?;
            writer.add_directory(format!("EFI/{path}/"), opts)?;
        }
        for (path, data) in &tree.files {
            check(stop)?;
            writer.start_file(format!("EFI/{path}"), opts)?;
            writer.write_all(data)?;
        }
        writer.finish()?.sync_all()?;
        drop(tree);
        let copy = Self::load(archive.path(), stop)?;
        ensure!(
            copy.hashes() == manifest.files && copy.dirs == manifest.dirs,
            "integrity"
        );
        let name = format!("EFI-{}.zip", unique());
        check(stop)?;
        archive.persist_noclobber(dir.join(&name))?;
        Ok(name)
    }
    pub fn list(store: &Storage) -> Result<Vec<String>> {
        let mut out = vec![];
        for entry in fs::read_dir(store.dir("backups/efi")?)? {
            let p = entry?.path();
            if p.symlink_metadata()?.is_dir()
                && p.file_name().and_then(|v| v.to_str()).is_some_and(|s| {
                    s.len() <= 48 && s.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
                })
                && p.join("manifest.json")
                    .symlink_metadata()
                    .is_ok_and(|m| m.is_file())
            {
                out.push(
                    p.file_name()
                        .context("path")?
                        .to_string_lossy()
                        .into_owned(),
                )
            }
        }
        out.sort_by(|a, b| b.cmp(a));
        Ok(out)
    }
    pub fn table(&self, path: &str) -> Result<crate::acpi::Header> {
        ensure!(
            path.starts_with("OC/ACPI/") && path.ends_with(".aml"),
            "path"
        );
        Ok(crate::acpi::inspect(self.files.get(path).context("path")?))
    }
    fn config(&self) -> Result<Value> {
        let bytes = self.files.get(CONFIG).context("missing")?;
        ensure!(bytes.len() < 4_194_304, "size");
        Ok(Value::from_reader(Cursor::new(bytes))?)
    }
    pub async fn validate(&self, store: &Storage) -> Result<(bool, String)> {
        let (version, digest) = self
            .files
            .get("OC/OpenCore.efi")
            .and_then(|v| validator(&hash(v)))
            .context("version")?;
        self.config()?;
        let path = store
            .dir("dependencies/opencore")?
            .join(if version == "1.0.8" { "" } else { version })
            .join("Utilities/ocvalidate/ocvalidate");
        ensure!(
            hash(&read(&path, 4_194_304).context("validator")?) == digest,
            "validator"
        );
        let dir = tempfile::tempdir_in(store.dir("temporary")?)?;
        let file = dir.path().join("config.plist");
        create(&file, &self.files[CONFIG])?;
        let result = crate::system::command(
            path.to_str().context("path")?,
            &[file.to_str().context("path")?],
            12,
        )
        .await;
        dir.close()?;
        let (ok, out) = result?;
        Ok((
            ok,
            String::from_utf8_lossy(&out).replace(file.to_str().context("path")?, CONFIG),
        ))
    }
}
fn secret(k: &str) -> bool {
    [
        "serial",
        "uuid",
        "mlb",
        "rom",
        "password",
        "salt",
        "systemid",
        "platforminfo",
        "system-id",
        "privatekey",
    ]
    .iter()
    .any(|p| k.to_ascii_lowercase().contains(p))
}
#[derive(Serialize, Default)]
pub struct Review {
    pub version: Option<String>,
    pub files: Files,
    pub issues: Vec<(String, String)>,
    pub entries: Vec<editor::Entry>,
    pub containers: Vec<editor::Entry>,
    pub truncated: bool,
    pub kexts: Vec<Kext>,
    pub acpi: Vec<(String, String, usize, bool)>,
}
#[derive(Serialize)]
pub struct Kext {
    name: String,
    id: String,
    version: String,
    min: String,
    deps: Vec<String>,
    enabled: Option<bool>,
    arch: String,
}
impl Tree {
    pub fn review(&self) -> Review {
        let mut r = Review {
            version: self.version(),
            files: self.hashes(),
            ..Default::default()
        };
        for key in ["BOOT/BOOTx64.efi", "OC/OpenCore.efi", CONFIG] {
            if !r.files.contains_key(key) {
                r.issues.push(("missing".into(), key.into()));
            }
        }
        let mut order = BTreeMap::new();
        if let Ok(Value::Dictionary(cfg)) = self.config() {
            for section in [
                "ACPI",
                "Booter",
                "DeviceProperties",
                "Kernel",
                "Misc",
                "NVRAM",
                "PlatformInfo",
                "UEFI",
            ] {
                if cfg.get(section).and_then(Value::as_dictionary).is_none() {
                    r.issues.push(("dictionary".into(), section.into()));
                }
            }
            for (section, key, dir, field) in [
                ("ACPI", "Add", "ACPI", "Path"),
                ("Kernel", "Add", "Kexts", "BundlePath"),
                ("Kernel", "Block", "", "Identifier"),
                ("Kernel", "Patch", "", "Identifier"),
                ("UEFI", "Drivers", "Drivers", "Path"),
                ("Misc", "Tools", "Tools", "Path"),
            ] {
                let Some(entries) = cfg
                    .get(section)
                    .and_then(Value::as_dictionary)
                    .and_then(|d| d.get(key))
                    .and_then(Value::as_array)
                else {
                    r.issues.push(("array".into(), format!("{section}/{key}")));
                    continue;
                };
                let mut seen = BTreeSet::new();
                for (idx, item) in entries.iter().enumerate() {
                    let label = format!("{section}/{key}/{idx}");
                    let Some(d) = item.as_dictionary() else {
                        r.issues.push(("dictionary".into(), label));
                        continue;
                    };
                    let Some(enabled) = d.get("Enabled").and_then(Value::as_boolean) else {
                        r.issues.push(("enabled".into(), label));
                        continue;
                    };
                    let Some(path) = d.get(field).and_then(Value::as_string) else {
                        r.issues.push(("path".into(), label));
                        continue;
                    };
                    if dir.is_empty() {
                        continue;
                    }
                    if !valid(path) {
                        r.issues.push(("path".into(), path.into()));
                        continue;
                    }
                    if !seen.insert(path) {
                        r.issues.push(("duplicate".into(), path.into()));
                    }
                    let full = format!("OC/{dir}/{path}");
                    if dir == "Kexts" {
                        order.insert(path.to_owned(), (idx, enabled));
                        if enabled {
                            for k in ["ExecutablePath", "PlistPath"] {
                                match d.get(k).and_then(Value::as_string) {
                                    Some("") if k == "ExecutablePath" => (),
                                    Some(p)
                                        if valid(p)
                                            && r.files.contains_key(&format!("{full}/{p}")) => {}
                                    _ => r.issues.push(("missing".into(), format!("{path}/{k}"))),
                                }
                            }
                        }
                    } else if enabled && !r.files.contains_key(&full) {
                        r.issues.push(("missing".into(), full));
                    }
                }
            }
            let mut view = Preview::default();
            view.inspect(&Value::Dictionary(cfg), &mut vec![]);
            r.entries = view.entries;
            r.containers = view.containers;
            r.truncated = view.truncated;
        } else if r.files.contains_key(CONFIG) {
            r.issues.push(("plist".into(), CONFIG.into()));
        }
        for (path, data) in &self.files {
            if path.starts_with("OC/ACPI/") && path.ends_with(".aml") {
                let header = crate::acpi::inspect(data);
                let good = header.valid;
                r.acpi
                    .push((path.clone(), header.signature, data.len(), good));
                if !good {
                    r.issues.push(("checksum".into(), path.clone()));
                }
            }
            let Some(name) = path
                .strip_prefix("OC/Kexts/")
                .and_then(|n| n.strip_suffix("/Contents/Info.plist"))
            else {
                continue;
            };
            let Ok(Value::Dictionary(d)) = Value::from_reader(Cursor::new(data)) else {
                r.issues.push(("plist".into(), path.clone()));
                continue;
            };
            let get = |k: &str| {
                d.get(k)
                    .and_then(Value::as_string)
                    .unwrap_or_default()
                    .to_owned()
            };
            let binary = get("CFBundleExecutable");
            let id = get("CFBundleIdentifier");
            let arch = if binary.is_empty() {
                String::new()
            } else if let Some(bytes) = self
                .files
                .get(&format!("OC/Kexts/{name}/Contents/MacOS/{binary}"))
            {
                match bytes.get(..8) {
                    Some([207, 250, 237, 254, 7, 0, 0, 1]) => "x86_64",
                    Some([202, 254, 186, 190, ..]) => "universal",
                    _ => "?",
                }
                .into()
            } else {
                r.issues.push(("missing".into(), binary));
                String::new()
            };
            if !order.contains_key(name) {
                r.issues.push(("unlisted".into(), name.into()));
            }
            if !id.is_empty() && r.kexts.iter().any(|k| k.id == id) {
                r.issues.push(("duplicate".into(), id.clone()));
            }
            r.kexts.push(Kext {
                name: name.into(),
                id,
                version: get("CFBundleVersion"),
                min: get("LSMinimumSystemVersion"),
                deps: d
                    .get("OSBundleLibraries")
                    .and_then(Value::as_dictionary)
                    .map(|d| d.keys().cloned().collect())
                    .unwrap_or_default(),
                enabled: order.get(name).map(|x| x.1),
                arch,
            });
        }
        for k in &r.kexts {
            if k.enabled == Some(true) {
                for dep in &k.deps {
                    if dep.starts_with("com.apple.") {
                        continue;
                    }
                    let before = r.kexts.iter().any(|other| {
                        other.id == *dep
                            && other.enabled == Some(true)
                            && order[&other.name].0 < order[&k.name].0
                    });
                    if !before {
                        r.issues
                            .push(("dependency".into(), format!("{} ← {dep}", k.name)));
                    }
                }
            }
        }
        r
    }
}
