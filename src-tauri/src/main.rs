#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use evy_core::{
    efi::{Edit, Tree},
    storage::{Storage, unique},
    system, trace,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::Manager;
use tokio::sync::{Mutex, Notify};
type Response = Result<Value, String>;
#[derive(Default)]
struct Session {
    update_archive: Option<PathBuf>,
    mounted: std::collections::BTreeSet<String>,
    storage: Option<Storage>,
    tree: Option<Tree>,
    log: Option<(String, Arc<Vec<u8>>)>,
    ports: Vec<evy_core::usb::Port>,
    recorder: Option<evy_core::monitor::Recorder>,
}
#[derive(Default)]
struct State {
    volumes: Mutex<std::collections::BTreeMap<String, system::Volume>>,
    session: Mutex<Session>,
    search: Mutex<()>,
    stop: Arc<AtomicBool>,
    signal: Notify,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Preferences {
    ru: bool,
    compact: bool,
    advanced: bool,
    motion: bool,
    glass: bool,
    interval: u8,
    history: bool,
    #[serde(default)]
    metrics: bool,
    #[serde(default)]
    dense: bool,
    #[serde(default)]
    large: bool,
    #[serde(default)]
    dim: bool,
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
enum Action {
    Start,
    Storage,
    Settings {
        prefs: Preferences,
    },
    Page {
        index: u8,
    },
    Scan {
        full: bool,
    },
    History,
    UsbScan,
    UsbMap {
        labels: evy_core::usb::Labels,
        export: bool,
    },
    Acpi {
        path: Option<String>,
    },
    Assemble {
        version: String,
        digest: Option<String>,
    },
    KextUpdate {
        digest: Option<String>,
    },
    Folder,
    Zip,
    Compare,
    Backup {
        #[serde(default)]
        name: String,
        #[serde(default)]
        comment: String,
    },
    Snapshot {
        id: String,
    },
    CompareBackups {
        left: String,
        right: String,
    },
    ExportBackup {
        id: String,
    },
    Mount {
        id: String,
        parent: String,
        uuid: String,
        mount: bool,
    },
    Partition {
        id: String,
        parent: String,
        uuid: String,
        finder: bool,
    },
    Preview {
        edits: Vec<Edit>,
    },
    Backups,
    Verify {
        id: String,
    },
    Restore {
        id: String,
    },
    Validate,
    Stage {
        edits: Vec<Edit>,
        digest: String,
    },
    Log,
    ClearLog,
    Database,
    Report,
    Reveal {
        area: Area,
    },
    Updates,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum Area {
    Backups,
    Staging,
    Reports,
}
#[tauri::command]
fn cancel(state: tauri::State<'_, State>) {
    state.stop.store(true, Ordering::Release);
    state.signal.notify_waiters();
}
#[tauri::command]
async fn sample(state: tauri::State<'_, State>, volume: Option<String>) -> Response {
    let selected = if let Some(key) = volume {
        Some(
            state
                .volumes
                .lock()
                .await
                .get(&key)
                .cloned()
                .ok_or("changed")?,
        )
    } else {
        None
    };
    let reading = system::sample_for(selected).await;
    let mut value = encode(&reading)?;
    if let Ok(mut session) = state.session.try_lock()
        && let Some(store) = session.storage.clone()
        && let Some(recorder) = session.recorder.as_mut()
        && !cfg!(feature = "visual-qa")
    {
        value["write_failed"] = json!(recorder.record(&store, &reading, evy_core::now()).is_err());
    }
    Ok(value)
}
#[tauri::command]
async fn averages(state: tauri::State<'_, State>) -> Response {
    let store = state
        .session
        .try_lock()
        .map_err(|_| "busy")?
        .storage
        .clone()
        .ok_or("storage")?;
    tokio::task::spawn_blocking(move || encode(store.averages(evy_core::now()).map_err(error)?))
        .await
        .map_err(|_| "storage")?
}
#[tauri::command]
async fn log_page(
    state: tauri::State<'_, State>,
    id: String,
    query: String,
    only: bool,
    index: usize,
) -> Response {
    if query.len() > 512 || index > 200_000 {
        return Err("size".into());
    }
    let _guard = state.search.try_lock().map_err(|_| "busy")?;
    let bytes = state
        .session
        .try_lock()
        .map_err(|_| "busy")?
        .log
        .as_ref()
        .filter(|(key, _)| key == &id)
        .map(|(_, data)| data.clone())
        .ok_or("changed")?;
    tokio::task::spawn_blocking(move || encode(trace::page(&bytes, &query, only, index)))
        .await
        .map_err(|_| "failed")?
}
fn encode<T: Serialize>(v: T) -> Response {
    serde_json::to_value(v).map_err(|_| "format".into())
}
fn error(e: anyhow::Error) -> String {
    match e.to_string().as_str() {
        "offline" | "storage" | "space" | "size" | "path" | "cancel" | "integrity" | "version"
        | "changed" | "roundtrip" | "duplicate" | "dictionary" | "validator" | "type" | "efi"
        | "edit" | "usb" | "archive" | "vault" | "unchanged" | "mount" | "pin" | "bundle" => {
            e.to_string()
        }
        _ => "failed".into(),
    }
}
fn verification_error(e: anyhow::Error) -> String {
    if e.to_string() == "cancel" {
        "cancel".into()
    } else {
        "integrity".into()
    }
}
async fn pick(folder: bool, extensions: &[&str]) -> Result<PathBuf, String> {
    let dialog = rfd::AsyncFileDialog::new();
    let file = if folder {
        dialog.pick_folder().await
    } else {
        dialog
            .add_filter(extensions.join(", "), extensions)
            .pick_file()
            .await
    };
    file.map(|f| f.path().to_owned()).ok_or("cancel".into())
}
async fn defaults(args: &[&str]) -> Option<String> {
    let out = tokio::process::Command::new("/usr/bin/defaults")
        .args(args)
        .output()
        .await
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}
const DOMAIN: &str = "dev.evyrel.evytools";
async fn start(choose: bool, s: &mut Session, window: &tauri::WebviewWindow) -> Response {
    let saved = defaults(&["read", DOMAIN, "storage"])
        .await
        .and_then(|s| serde_json::from_str::<(PathBuf, String)>(&s).ok());
    let base = if choose {
        pick(true, &[]).await?
    } else if let Some((p, _)) = &saved {
        p.clone()
    } else {
        PathBuf::from("/Volumes/DATA")
    };
    if base == Path::new("/Volumes/DATA")
        && base.metadata().map_err(|_| "storage")?.dev()
            == Path::new("/Volumes")
                .metadata()
                .map_err(|_| "storage")?
                .dev()
    {
        return Err("storage".into());
    }
    let identity = system::volume_id(&base).await.map_err(|_| "storage")?;
    if !choose && saved.as_ref().is_some_and(|(_, id)| id != &identity) {
        return Err("storage".into());
    }
    let path = base.clone();
    let (storage, startup, backups) = tokio::task::spawn_blocking(move || {
        let (store, state) = Storage::resume(&path).map_err(|_| "storage")?;
        let backups = Tree::list(&store).map_err(error)?;
        Ok::<_, String>((store, state, backups))
    })
    .await
    .map_err(|_| "failed")??;
    let record = json!([base, identity]).to_string();
    if choose || saved.is_none() {
        defaults(&["write", DOMAIN, "storage", "-string", &record])
            .await
            .ok_or("storage")?;
    }
    let prefs = startup
        .settings
        .and_then(|body| serde_json::from_str::<Preferences>(&body).ok());
    if !choose
        && let Some(bounds) = startup.window
        && let Ok((x, y, w, h)) = serde_json::from_str::<(i32, i32, u32, u32)>(&bounds)
        && window
            .available_monitors()
            .unwrap_or_default()
            .iter()
            .any(|m| {
                let p = m.position();
                let sz = m.size();
                x >= p.x
                    && y >= p.y
                    && x < p.x + sz.width as i32 - 100
                    && y < p.y + sz.height as i32 - 50
            })
    {
        let _ = window.set_size(tauri::PhysicalSize::new(w, h));
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
    #[cfg(feature = "visual-qa")]
    let prefs = if let Ok(lang) = std::env::var("EVY_VISUAL_LANG") {
        Some(Preferences {
            ru: lang == "ru",
            compact: false,
            advanced: false,
            motion: false,
            glass: true,
            history: false,
            metrics: false,
            dense: false,
            large: false,
            dim: false,
            interval: 2,
        })
    } else {
        prefs
    };
    let page = if cfg!(feature = "visual-qa") {
        0
    } else {
        startup
            .page
            .as_deref()
            .and_then(|s| s.parse::<u8>().ok())
            .filter(|i| *i < 19)
            .unwrap_or(0)
    };
    let fresh = prefs.is_none() && startup.page.is_none() && !startup.scanned;
    s.recorder = prefs
        .as_ref()
        .filter(|p| p.metrics)
        .map(|_| Default::default());
    s.storage = Some(storage);
    s.ports.clear();
    s.log = None;
    s.tree = None;
    s.update_archive = None;
    Ok(
        json!({"fresh":fresh,"page":page,"prefs":prefs,"backups":backups,"path":base.join("evytools")}),
    )
}
async fn load(path: PathBuf, stop: Arc<AtomicBool>) -> Result<Tree, String> {
    tokio::task::spawn_blocking(move || Tree::load(&path, &stop))
        .await
        .map_err(|_| "failed")?
        .map_err(error)
}
#[tauri::command]
async fn run(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, State>,
    action: Action,
) -> Response {
    let mut s = state.session.try_lock().map_err(|_| "busy")?;
    state.stop.store(false, Ordering::Release);
    if matches!(action, Action::Start | Action::Storage) {
        return start(matches!(action, Action::Storage), &mut s, &window).await;
    }
    if matches!(action, Action::ClearLog) {
        s.log = None;
        return Ok(Value::Null);
    }
    let store = s.storage.clone().ok_or("storage")?;
    store.dir("data").map_err(|_| "storage")?;
    let stop = state.stop.clone();
    match action {
        Action::Settings { prefs } => {
            if !matches!(prefs.interval, 2 | 5 | 10 | 30) {
                return Err("settings".into());
            }
            store
                .save("settings", &json!(prefs).to_string())
                .map_err(error)?;
            if prefs.metrics != s.recorder.is_some() {
                s.recorder = prefs.metrics.then(Default::default);
            }
        }
        Action::Scan { full } => {
            let machine = tokio::select! {m=system::scan(full)=>m,_=state.signal.notified()=>return Err("cancel".into())};
            let enabled = store
                .last("settings")
                .map_err(error)?
                .and_then(|s| serde_json::from_str::<Preferences>(&s).ok())
                .is_none_or(|p| p.history);
            if enabled && !cfg!(feature = "visual-qa") {
                store
                    .save(
                        "scan",
                        &format!(
                            "{} | {}",
                            machine.groups.len(),
                            machine.disks.as_ref().map_or(0, Vec::len)
                        ),
                    )
                    .map_err(error)?;
            }
            let volumes = machine
                .disks
                .iter()
                .flatten()
                .filter_map(|d| system::Volume::from_disk(d).map(|v| (d.id.clone(), v)))
                .collect::<std::collections::BTreeMap<_, _>>();
            let mut result = encode(&machine)?;
            result["volumes"] = json!(volumes.keys().collect::<Vec<_>>());
            *state.volumes.lock().await = volumes;
            return Ok(result);
        }
        Action::Page { index } => {
            if index >= 19 {
                return Err("path".into());
            }
            if !cfg!(feature = "visual-qa") {
                store.save("page", &index.to_string()).map_err(error)?;
            }
        }
        Action::UsbScan => {
            s.ports = evy_core::usb::scan(&store).await.map_err(|_| "usb")?;
            return encode(&s.ports);
        }
        Action::UsbMap { labels, export } => {
            return encode(evy_core::usb::save(&store, &s.ports, &labels, export).map_err(error)?);
        }
        Action::Acpi { path } => {
            if let Some(path) = path {
                return encode(s.tree.as_ref().ok_or("efi")?.table(&path).map_err(error)?);
            }
            let file = pick(false, &["aml", "dat"]).await?;
            let data = evy_core::read(&file, 4 * 1024 * 1024).map_err(error)?;
            return encode(evy_core::acpi::inspect(&data));
        }
        Action::Assemble { version, digest } => {
            let tree = s.tree.as_ref().ok_or("efi")?;
            return encode(
                tree.assemble(&store, &version, digest.as_deref(), &stop)
                    .await
                    .map_err(error)?,
            );
        }
        Action::KextUpdate { digest } => {
            let path = if digest.is_some() {
                s.update_archive.take().ok_or("changed")?
            } else {
                s.update_archive = None;
                pick(false, &["zip"]).await?
            };
            let tree = s.tree.as_ref().ok_or("efi")?.clone();
            let archive = path.clone();
            let preview = digest.is_none();
            let result = tokio::task::spawn_blocking(move || {
                encode(
                    tree.update(&archive, &store, digest.as_deref(), &stop)
                        .map_err(error)?,
                )
            })
            .await
            .map_err(|_| "failed")??;
            if preview {
                s.update_archive = Some(path);
            }
            return Ok(result);
        }
        Action::History => return encode(store.history().map_err(error)?),
        Action::Folder | Action::Zip | Action::Compare => {
            let path = if cfg!(feature = "visual-qa")
                && matches!(action, Action::Folder)
                && std::env::var_os("EVY_VISUAL_SAMPLE").is_some()
            {
                store.dir("temporary/visual-sample").map_err(error)?
            } else {
                pick(!matches!(action, Action::Zip), &["zip"]).await?
            };
            let new = load(path, stop).await?;
            if matches!(action, Action::Compare) {
                return encode(s.tree.as_ref().ok_or("efi")?.diff(&new));
            }
            let report = new.review();
            if !cfg!(feature = "visual-qa") {
                store
                    .save(
                        "efi",
                        &format!("{} | {}", report.files.len(), report.issues.len()),
                    )
                    .map_err(error)?;
            }
            s.update_archive = None;
            s.tree = Some(new);
            return encode(report);
        }
        Action::Mount {
            id,
            parent,
            uuid,
            mount,
        } => {
            if !mount && !s.mounted.contains(&uuid) {
                return Err("changed".into());
            }
            system::change_mount(&id, &parent, &uuid, mount)
                .await
                .map_err(error)?;
            if mount {
                s.mounted.insert(uuid);
            } else {
                s.mounted.remove(&uuid);
            }
            return Ok(Value::Null);
        }
        Action::Partition {
            id,
            parent,
            uuid,
            finder,
        } => {
            let disks = tokio::select! {d=system::disks()=>d.map_err(error)?,_=state.signal.notified()=>return Err("cancel".into())};
            let root = system::verified_mount(&disks, &id, &parent, &uuid).map_err(error)?;
            if finder {
                let opened = tokio::process::Command::new("/usr/bin/open")
                    .arg(root)
                    .status()
                    .await;
                if !opened.is_ok_and(|s| s.success()) {
                    return Err("failed".into());
                }
                return Ok(Value::Null);
            }
            let tree = load(root.join("EFI"), stop).await?;
            let report = tree.review();
            store
                .save(
                    "efi",
                    &format!("{} | {}", report.files.len(), report.issues.len()),
                )
                .map_err(error)?;
            s.update_archive = None;
            s.tree = Some(tree);
            return encode(report);
        }
        Action::Preview { edits } => {
            let (view, _) = s
                .tree
                .as_ref()
                .ok_or("efi")?
                .preview(&edits)
                .map_err(error)?;
            return encode(view);
        }
        Action::Snapshot { id } => {
            let (manifest, _) = Tree::verified(&store, &id, &stop).map_err(verification_error)?;
            return encode(manifest);
        }
        Action::CompareBackups { left, right } => {
            if left == right {
                return Err("path".into());
            }
            let a = Tree::verify(&store, &left, &stop).map_err(verification_error)?;
            let b = Tree::verify(&store, &right, &stop).map_err(verification_error)?;
            return encode(a.diff(&b));
        }
        Action::ExportBackup { id } => {
            return encode(Tree::export_verified(&store, &id, &stop).map_err(error)?);
        }
        Action::Backup { name, comment } => {
            let m = s
                .tree
                .as_ref()
                .ok_or("efi")?
                .save_labeled(&store, true, "manual", (&name, &comment), &stop)
                .map_err(error)?;
            return encode(m.id);
        }
        Action::Backups => return encode(Tree::list(&store).map_err(error)?),
        Action::Verify { ref id } | Action::Restore { ref id } => {
            let tree = Tree::verify(&store, id, &stop).map_err(verification_error)?;
            if matches!(action, Action::Restore { .. }) {
                return encode(
                    tree.save(&store, false, "restore", &stop)
                        .map_err(error)?
                        .id,
                );
            }
        }
        Action::Validate => {
            return encode(
                s.tree
                    .as_ref()
                    .ok_or("efi")?
                    .validate(&store)
                    .await
                    .map_err(error)?,
            );
        }
        Action::Stage { edits, digest } => {
            let tree = s.tree.as_ref().ok_or("efi")?;
            let (view, _) = tree.preview(&edits).map_err(error)?;
            if edits.is_empty() || view.digest != digest {
                return Err("changed".into());
            }
            if tree.review().files.get("OC/config.plist") == Some(&digest) {
                return Err("unchanged".into());
            }
            let b = tree
                .save(&store, true, "before edit", &stop)
                .map_err(error)?;
            let mut candidate = Tree::verify(&store, &b.id, &stop).map_err(error)?;
            candidate.edit(&edits).map_err(error)?;
            let review = candidate.review();
            if review.files.get("OC/config.plist") != Some(&digest) {
                return Err("roundtrip".into());
            }
            let (validation, unavailable) = match candidate.validate(&store).await {
                Ok(v) => (Some(v), None),
                Err(e) => (None, Some(error(e))),
            };
            let m = candidate
                .save(&store, false, "edit", &stop)
                .map_err(error)?;
            return Ok(
                json!({"id":m.id,"backup":b.id,"digest":digest,"issues":review.issues,"validation":validation,"unavailable":unavailable}),
            );
        }
        Action::Database => {
            store.backup_db().map_err(error)?;
        }

        Action::Log => {
            let path =
                if cfg!(feature = "visual-qa") && std::env::var_os("EVY_VISUAL_LOG").is_some() {
                    store.dir("temporary").map_err(error)?.join("visual.log")
                } else {
                    pick(false, &["txt", "log", "panic", "ips"]).await?
                };
            let prior = s.log.as_ref().map(|(_, data)| data.clone());
            let (data, result) = tokio::task::spawn_blocking(move || {
                let bytes = evy_core::read(&path, 32 * 1024 * 1024).map_err(error)?;
                let mut report = trace::parse(&bytes);
                if let Some(old) = prior {
                    report.difference = trace::difference(&old, &bytes);
                }
                Ok::<_, String>((bytes, encode(report)?))
            })
            .await
            .map_err(|_| "failed")??;
            let id = unique();
            s.log = Some((id.clone(), Arc::new(data)));
            return Ok(json!({"id":id,"report":result}));
        }
        Action::Reveal { area } => {
            let dir = store
                .dir(match area {
                    Area::Backups => "backups",
                    Area::Staging => "staging",
                    Area::Reports => "reports",
                })
                .map_err(error)?;
            if !tokio::process::Command::new("/usr/bin/open")
                .arg(dir)
                .status()
                .await
                .is_ok_and(|s| s.success())
            {
                return Err("failed".into());
            }
        }
        Action::Report => {
            let summary = store
                .last("scan")
                .map_err(error)?
                .unwrap_or_default()
                .replace(" / ", " | ");
            let mut text = format!(
                "evytools · {} UTC (unix)\nLast scan · Profiler groups | disk entries · {summary}\n",
                evy_core::now()
            );
            if let Some(tree) = &s.tree {
                let r = tree.review();
                text.push_str(&format!(
                    "EFI · {} files\nOpenCore · {}\nkext · {}\n",
                    r.files.len(),
                    r.version.as_deref().unwrap_or("?"),
                    r.kexts.len()
                ));
                for (code, _) in r.issues {
                    text.push_str(&format!("- {code}\n"));
                }
            }
            text.push_str(&format!(
                "Backups · {}\n",
                Tree::list(&store).map_err(error)?.len()
            ));
            let name = format!("{}.txt", unique());
            evy_core::create(
                &store.dir("reports").map_err(error)?.join(&name),
                text.as_bytes(),
            )
            .map_err(error)?;
            return encode(name);
        }
        Action::Updates => {
            return encode(
                tokio::select! {v=system::updates()=>v,_=state.signal.notified()=>return Err("cancel".into())},
            );
        }
        Action::ClearLog | Action::Start | Action::Storage => unreachable!(),
    }
    Ok(Value::Null)
}
fn main() {
    tauri::Builder::default()
        .manage(State::default())
        .setup(|_app| {
            #[cfg(feature = "visual-qa")]
            _app.get_webview_window("main")
                .expect("main")
                .with_webview(|v| {
                    unsafe extern "C" {
                        fn evy_audit(ptr: *mut std::ffi::c_void);
                    }
                    unsafe {
                        evy_audit(v.inner());
                    }
                })?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            run, sample, averages, log_page, cancel
        ])
        .on_window_event(|w, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. })
                && !w.is_fullscreen().unwrap_or(true)
                && let (Ok(p), Ok(sz)) = (w.outer_position(), w.inner_size())
                && let Ok(s) = w.state::<State>().session.try_lock()
                && let Some(storage) = &s.storage
            {
                let _ = storage.save(
                    "window",
                    &json!([p.x, p.y, sz.width, sz.height]).to_string(),
                );
            }
        })
        .run(tauri::generate_context!())
        .expect("evytools");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn previous_preferences_and_ipc() {
        let p:Preferences=serde_json::from_value(json!({"ru":true,"compact":true,"advanced":false,"motion":true,"glass":true,"interval":5,"history":false})).unwrap();
        assert!(p.ru && p.compact && !p.large && !p.dense && !p.dim);
        assert!(
            serde_json::from_value::<Action>(json!({"kind":"page","index":1,"path":"x"})).is_err()
        );
        assert!(serde_json::from_value::<Action>(json!({"kind":"shell","cmd":"id"})).is_err());
    }
}
