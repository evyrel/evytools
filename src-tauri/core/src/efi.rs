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
const OC: &str = "9ef21f9d846a992c030fa5858736a6d9efa70a3b4ad88b8d747338bb457b14d4";
const VALIDATOR: &str = "c76f907d5caad299889a2314ae68f03cd8538ad53f65a3c2c7c95ae0d0bb0b38";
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
}
#[derive(Default)]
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
            .filter(|v| hash(v) == OC)
            .map(|_| "1.0.8".into())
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
        store.reserve(self.size)?;
        let id = unique();
        let root = store
            .dir(if backup { "backups/efi" } else { "staging" })?
            .join(&id);
        fs::create_dir(&root)?;
        self.write(&root.join("EFI"), stop)?;
        let m = Manifest {
            id,
            stamp: now(),
            source: self.source.clone(),
            version: self.version(),
            reason: reason.into(),
            files: self.hashes(),
            dirs: self.dirs.clone(),
            verified: true,
        };
        let data = serde_json::to_vec_pretty(&m)?;
        if backup {
            store.save(&format!("digest-{}", m.id), &hash(&data))?;
        }
        create(&root.join("manifest.json"), &data)?;
        store.save(
            if backup { "backup" } else { "restore" },
            &format!("{} {}", m.id, hash(&data)),
        )?;
        Ok(m)
    }
    pub fn verify(store: &Storage, id: &str, stop: &AtomicBool) -> Result<Self> {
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
        let tree = Self::load(&root.join("EFI"), stop)?;
        ensure!(tree.hashes() == m.files && tree.dirs == m.dirs, "integrity");
        Ok(tree)
    }
    pub fn list(store: &Storage) -> Result<Vec<String>> {
        let mut out = vec![];
        for entry in fs::read_dir(store.dir("backups/efi")?)? {
            let p = entry?.path();
            if p.join("manifest.json").is_file() {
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
    fn config(&self) -> Result<Value> {
        let bytes = self.files.get(CONFIG).context("missing")?;
        ensure!(bytes.len() < 4_194_304, "size");
        Ok(Value::from_reader(Cursor::new(bytes))?)
    }
    pub fn edit(&mut self, edits: &[Edit]) -> Result<()> {
        let mut value = self.config()?;
        ensure!(!edits.is_empty() && edits.len() <= 128, "edit");
        for edit in edits {
            let mut v = &mut value;
            for part in &edit.path {
                ensure!(!secret(part), "private");
                v = match v {
                    Value::Dictionary(d) => d.get_mut(part),
                    Value::Array(a) => a.get_mut(part.parse::<usize>()?),
                    _ => None,
                }
                .context("key")?;
            }
            ensure!(edit.value.len() <= 4096, "size");
            *v = match v {
                Value::String(_) => Value::String(edit.value.clone()),
                Value::Boolean(_) => Value::Boolean(edit.value.parse()?),
                Value::Integer(_) => Value::Integer(edit.value.parse::<i64>()?.into()),
                _ => anyhow::bail!("type"),
            };
        }
        let mut data = vec![];
        if self.files[CONFIG].starts_with(b"bplist") {
            value.to_writer_binary(&mut data)?
        } else {
            value.to_writer_xml(&mut data)?
        }
        ensure!(
            Value::from_reader(Cursor::new(&data))? == value,
            "roundtrip"
        );
        self.files.insert(CONFIG.into(), data);
        Ok(())
    }
    pub async fn validate(&self, store: &Storage) -> Result<(bool, String)> {
        ensure!(self.version().is_some(), "version");
        self.config()?;
        let path = store
            .dir("dependencies/opencore")?
            .join("Utilities/ocvalidate/ocvalidate");
        ensure!(
            hash(&read(&path, 4_194_304).context("validator")?) == VALIDATOR,
            "validator"
        );
        let dir = store.dir("temporary")?.join(unique());
        fs::create_dir(&dir)?;
        let file = dir.join("config.plist");
        create(&file, &self.files[CONFIG])?;
        let result = crate::system::command(
            path.to_str().context("path")?,
            &[file.to_str().context("path")?],
            12,
        )
        .await;
        fs::remove_file(&file)?;
        fs::remove_dir(&dir)?;
        let (ok, out) = result?;
        Ok((
            ok,
            String::from_utf8_lossy(&out).replace(file.to_str().context("path")?, CONFIG),
        ))
    }
}
#[derive(Deserialize)]
pub struct Edit {
    path: Vec<String>,
    value: String,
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
    pub entries: Vec<(Vec<String>, String, String)>,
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
fn flatten(v: &Value, path: &mut Vec<String>, out: &mut Vec<(Vec<String>, String, String)>) {
    if path.len() > 28 || out.len() >= 12000 {
        return;
    }
    let mut descend = |name: String, node: &Value| {
        if !secret(&name) {
            path.push(name);
            flatten(node, path, out);
            path.pop();
        }
    };
    match v {
        Value::Dictionary(d) => {
            for (k, v) in d {
                descend(k.clone(), v)
            }
        }
        Value::Array(a) => {
            for (i, v) in a.iter().enumerate() {
                descend(i.to_string(), v)
            }
        }
        Value::Boolean(b) => out.push((path.clone(), "bool".into(), b.to_string())),
        Value::Integer(i) => out.push((path.clone(), "integer".into(), i.to_string())),
        Value::String(s) => out.push((
            path.clone(),
            "string".into(),
            s.chars().take(4096).collect(),
        )),
        Value::Data(b) => out.push((path.clone(), "data".into(), format!("{} B", b.len()))),
        _ => out.push((path.clone(), "plist".into(), format!("{v:?}"))),
    }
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
            flatten(&Value::Dictionary(cfg), &mut vec![], &mut r.entries);
        } else if r.files.contains_key(CONFIG) {
            r.issues.push(("plist".into(), CONFIG.into()));
        }
        for (path, data) in &self.files {
            if path.starts_with("OC/ACPI/") && path.ends_with(".aml") {
                let good = data.len() >= 36
                    && u32::from_le_bytes(data[4..8].try_into().unwrap_or_default()) as usize
                        == data.len()
                    && data.iter().fold(0u8, |n, b| n.wrapping_add(*b)) == 0;
                r.acpi.push((
                    path.clone(),
                    String::from_utf8_lossy(&data[..data.len().min(4)]).into_owned(),
                    data.len(),
                    good,
                ));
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
