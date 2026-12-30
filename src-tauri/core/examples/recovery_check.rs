// Companion to scripts/check-recovery.sh. Run each phase in a fresh process.
use anyhow::{Context, Result, ensure};
use evy_core::{efi::Tree, storage::Storage};
use std::{env, os::unix::fs::MetadataExt, path::PathBuf, sync::atomic::AtomicBool};

fn main() -> Result<()> {
    let mut args = env::args_os().skip(1);
    let base = PathBuf::from(args.next().context("test directory")?).canonicalize()?;
    let media = base.join("media");
    ensure!(
        media.canonicalize()? == media && media.metadata()?.dev() != base.metadata()?.dev(),
        "test image is not mounted"
    );
    let session = media.join("recovery-fixture");
    let flag = AtomicBool::new(false);
    let original = Tree::load(&base.join("EFI"), &flag)?;
    match args.next().and_then(|v| v.into_string().ok()).as_deref() {
        Some("backup") => {
            std::fs::create_dir(&session)?;
            let store = Storage::open(&session)?;
            let saved = original.save(&store, true, "backup", &flag)?;
            Tree::verify(&store, &saved.id, &flag)?;
        }
        Some("restore") => {
            ensure!(session.canonicalize()? == session && session.join("evytools").is_dir());
            let store = Storage::open(&session)?;
            let backups = Tree::list(&store)?;
            let [id] = backups.as_slice() else {
                anyhow::bail!("expected a single backup")
            };
            let (manifest, verified) = Tree::verified(&store, id, &flag)?;
            ensure!(verified.diff(&original).is_empty());
            let restored = verified.save(&store, false, "restore", &flag)?;
            ensure!(restored.files == manifest.files && restored.dirs == manifest.dirs);
            let staged = Tree::load(&store.dir("staging")?.join(restored.id), &flag)?;
            ensure!(staged.diff(&original).is_empty());
            let zip = Tree::export_verified(&store, id, &flag)?;
            let imported = Tree::load(&store.dir("reports")?.join(zip), &flag)?;
            ensure!(imported.diff(&original).is_empty());
        }
        _ => anyhow::bail!("expected backup or restore"),
    }
    Ok(())
}
