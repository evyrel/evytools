use crate::{hash, now};
use anyhow::{Result, ensure};
use rusqlite::{Connection, MAIN_DB, OpenFlags, OptionalExtension, params};
use std::{
    fs,
    os::unix::fs::{DirBuilderExt, MetadataExt},
    path::{Path, PathBuf},
};
#[derive(Clone)]
pub struct Storage {
    root: PathBuf,
    device: u64,
    inode: u64,
}
pub struct Startup {
    pub settings: Option<String>,
    pub window: Option<String>,
    pub page: Option<String>,
    pub scanned: bool,
}
impl Storage {
    pub fn open(base: &Path) -> Result<Self> {
        Self::initialize(base).map(|(store, _)| store)
    }

    pub fn resume(base: &Path) -> Result<(Self, Startup)> {
        let (store, db) = Self::initialize(base)?;
        // One read snapshot on the verified connection. Do not load historical scan bodies.
        let state = db.query_row(
            "SELECT
             (SELECT body FROM entries WHERE kind='settings' ORDER BY id DESC LIMIT 1),
             (SELECT body FROM entries WHERE kind='window' ORDER BY id DESC LIMIT 1),
             (SELECT body FROM entries WHERE kind='page' ORDER BY id DESC LIMIT 1),
             EXISTS(SELECT 1 FROM entries WHERE kind='scan')",
            [],
            |row| {
                Ok(Startup {
                    settings: row.get(0)?,
                    window: row.get(1)?,
                    page: row.get(2)?,
                    scanned: row.get(3)?,
                })
            },
        )?;
        Ok((store, state))
    }

    fn initialize(base: &Path) -> Result<(Self, Connection)> {
        ensure!(
            base.is_absolute() && base.canonicalize()? == base && base.is_dir(),
            "storage"
        );
        let root = base.join("evytools");
        if !root.try_exists()? {
            fs::DirBuilder::new().mode(0o700).create(&root)?;
        }
        let m = root.symlink_metadata()?;
        ensure!(
            m.is_dir()
                && m.dev() == base.metadata()?.dev()
                && m.uid() == unsafe { libc::geteuid() }
                && m.mode() & 0o022 == 0,
            "storage"
        );
        let this = Self {
            root,
            device: m.dev(),
            inode: m.ino(),
        };
        let mut db = this.connect()?;
        let tx = db.transaction()?;
        let version = tx.query_row("PRAGMA user_version", [], |r| r.get::<_, i32>(0))?;
        ensure!(version <= 1, "version");
        tx.execute_batch("CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY,stamp INTEGER NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS by_kind ON entries(kind,id);")?;
        if version == 0 {
            tx.pragma_update(None, "user_version", 1)?;
        }
        crate::monitor::prepare(&tx, now())?;
        tx.commit()?;
        ensure!(
            db.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))? == "ok",
            "database"
        );
        Ok((this, db))
    }
    pub fn dir(&self, name: &str) -> Result<PathBuf> {
        let mut p = self.root.clone();
        let root = p.symlink_metadata()?;
        ensure!(
            root.is_dir()
                && root.dev() == self.device
                && root.ino() == self.inode
                && root.uid() == unsafe { libc::geteuid() }
                && root.mode() & 0o022 == 0
                && p.canonicalize()? == p,
            "offline"
        );
        for part in name.split('/') {
            ensure!(
                !part.is_empty() && part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-'),
                "path"
            );
            p.push(part);
            if !p.try_exists()? {
                fs::DirBuilder::new().mode(0o700).create(&p)?;
            }
            let m = p.symlink_metadata()?;
            ensure!(
                m.is_dir()
                    && m.dev() == self.device
                    && m.mode() & 0o022 == 0
                    && m.uid() == unsafe { libc::geteuid() },
                "storage"
            );
        }
        Ok(p)
    }
    pub(crate) fn connect(&self) -> Result<Connection> {
        let path = self.dir("data/database")?.join("evytools.sqlite");
        for suffix in ["", "-journal", "-wal", "-shm"] {
            if let Ok(m) = fs::symlink_metadata(format!("{}{suffix}", path.display())) {
                ensure!(m.is_file() && m.nlink() == 1, "database");
            }
        }
        let db = Connection::open_with_flags(
            path,
            OpenFlags::default() | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )?;
        db.execute_batch("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;")?;
        Ok(db)
    }
    pub fn save(&self, kind: &str, body: &str) -> Result<()> {
        ensure!(body.len() <= 2_000_000, "size");
        let mut conn = self.connect()?;
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT INTO entries(stamp,kind,body) VALUES (?1,?2,?3)",
            params![now(), kind, body],
        )?;
        tx.execute("DELETE FROM entries WHERE kind=?1 AND id NOT IN (SELECT id FROM entries WHERE kind=?1 ORDER BY id DESC LIMIT ?2)",params![kind,if matches!(kind,"settings"|"page"|"window"|"usb"){1}else{100}])?;
        tx.commit()?;
        Ok(())
    }
    pub fn last(&self, kind: &str) -> Result<Option<String>> {
        Ok(self
            .connect()?
            .query_row(
                "SELECT body FROM entries WHERE kind=?1 ORDER BY id DESC LIMIT 1",
                [kind],
                |r| r.get(0),
            )
            .optional()?)
    }
    pub fn history(&self) -> Result<Vec<(u64, String, String)>> {
        let conn = self.connect()?;
        let mut stmt=conn.prepare("SELECT stamp,kind,body FROM entries WHERE kind IN ('scan','efi','backup','restore','stage') ORDER BY id DESC LIMIT 50")?;
        Ok(stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<Result<Vec<_>, _>>()?)
    }
    pub fn reserve(&self, bytes: u64) -> Result<()> {
        let path = std::ffi::CString::new(self.dir("data")?.as_os_str().as_encoded_bytes())?;
        let mut info = std::mem::MaybeUninit::<libc::statvfs>::uninit();
        ensure!(
            unsafe { libc::statvfs(path.as_ptr(), info.as_mut_ptr()) } == 0,
            "space"
        );
        let info = unsafe { info.assume_init() };
        ensure!(
            (info.f_bavail as u128) * (info.f_frsize as u128) > bytes as u128 + 32 * 1024 * 1024,
            "space"
        );
        Ok(())
    }
    pub fn backup_db(&self) -> Result<PathBuf> {
        let dst = self
            .dir("backups/database")?
            .join(format!("{}.sqlite", unique()));
        crate::create(&dst, &[])?;
        self.connect()?.backup(MAIN_DB, &dst, None)?;
        ensure!(
            Connection::open(&dst)?
                .query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))?
                == "ok",
            "database"
        );
        Ok(dst)
    }
}
pub fn unique() -> String {
    format!(
        "{}-{}",
        now(),
        &hash(format!("{:?}-{}", std::time::SystemTime::now(), std::process::id()).as_bytes())
            [..10]
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn resume_preserves_latest_settings_and_rejects_newer_schemas() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let base = temp.path().canonicalize()?;
        let (store, first) = Storage::resume(&base)?;
        assert!(
            first.page.is_none()
                && first.window.is_none()
                && first.settings.is_none()
                && !first.scanned
        );
        store.save("settings", "old")?;
        store.save("settings", "current")?;
        store.save("window", "bounds")?;
        store.save("page", "7")?;
        store.save("scan", "private")?;
        let (_, state) = Storage::resume(&base)?;
        assert_eq!(state.settings.as_deref(), Some("current"));
        assert_eq!(state.window.as_deref(), Some("bounds"));
        assert_eq!(state.page.as_deref(), Some("7"));
        assert!(state.scanned);
        store.connect()?.pragma_update(None, "user_version", 2)?;
        assert!(Storage::resume(&base).is_err());
        assert_eq!(store.last("settings")?.as_deref(), Some("current"));
        Ok(())
    }
    #[test]
    fn transactions() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let p = tmp.path().canonicalize()?;
        let s = Storage::open(&p)?;
        s.save("settings", "en")?;
        assert!(s.backup_db()?.is_file());
        assert_eq!(Storage::open(&p)?.last("settings")?.as_deref(), Some("en"));
        assert!(s.reserve(u64::MAX).is_err());
        assert!(s.dir("../bad").is_err());
        let mut wrong_device = s.clone();
        wrong_device.device ^= 1;
        assert!(wrong_device.dir("unexpected").is_err());
        assert!(!p.join("evytools/unexpected").exists());
        fs::rename(p.join("evytools"), p.join("gone"))?;
        fs::create_dir(p.join("evytools"))?;
        assert!(s.dir("unexpected").is_err());
        assert!(!p.join("evytools/unexpected").exists());
        assert!(s.save("scan", "1").is_err());
        Ok(())
    }
}
