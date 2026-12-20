use super::*;

#[derive(Serialize)]
pub struct Plan {
    pub added: Files,
    pub issues: Vec<(String, String)>,
    pub digest: String,
    pub valid: bool,
    pub output: String,
}

impl Tree {
    fn supplement(&mut self, archive: Vec<u8>, version: &str) -> Result<Files> {
        let digest = VALIDATORS
            .lines()
            .find_map(|row| {
                let mut fields = row.split_whitespace();
                (fields.next()? == version).then_some(fields.next()?)
            })
            .context("version")?;
        ensure!(hash(&archive) == digest, "integrity");
        ensure!(
            !self.files.contains_key("OC/OpenCore.efi")
                || self.version().as_deref() == Some(version),
            "version"
        );
        ensure!(
            !self.files.keys().any(|p| matches!(
                p.to_ascii_lowercase().as_str(),
                "oc/vault.plist" | "oc/vault.sig"
            )),
            "vault"
        );
        let mut zip = zip::ZipArchive::new(Cursor::new(archive))?;
        let mut added = Files::new();
        for (code, path) in self.review().issues {
            if code != "missing"
                || !(matches!(path.as_str(), "BOOT/BOOTx64.efi" | "OC/OpenCore.efi")
                    || ((path.starts_with("OC/Drivers/") || path.starts_with("OC/Tools/"))
                        && path.ends_with(".efi")))
            {
                continue;
            }
            let Ok(file) = zip.by_name(&format!("X64/EFI/{path}")) else {
                continue;
            };
            ensure!(
                !self.files.keys().any(|p| p.eq_ignore_ascii_case(&path)),
                "duplicate"
            );
            let mut data = Vec::new();
            file.take(MAX + 1).read_to_end(&mut data)?;
            added.insert(path.clone(), hash(&data));
            for parent in Path::new(&path)
                .ancestors()
                .skip(1)
                .filter(|p| !p.as_os_str().is_empty())
            {
                self.dirs.insert(parent.to_str().context("path")?.into());
            }
            self.add(path, data)?;
        }
        ensure!(!added.is_empty(), "unchanged");
        Ok(added)
    }
    pub async fn assemble(
        &self,
        store: &Storage,
        version: &str,
        confirm: Option<&str>,
        stop: &AtomicBool,
    ) -> Result<(Plan, Option<(String, String)>)> {
        ensure!(
            VALIDATORS
                .lines()
                .any(|row| row.split_whitespace().next() == Some(version)),
            "version"
        );
        let dir = store.dir("dependencies/opencore")?;
        let archive = read(
            &dir.join(if version == "1.0.8" { "" } else { version })
                .join("oc.zip"),
            LIMIT,
        )
        .context("archive")?;
        let mut copy = self.clone();
        let added = copy.supplement(archive, version)?;
        let (valid, output) = copy.validate(store).await?;
        let report = copy.review();
        let digest = hash(&serde_json::to_vec(&(
            &report.files,
            &copy.dirs,
            &copy.source,
        ))?);
        let plan = Plan {
            added,
            issues: report.issues,
            digest,
            valid,
            output,
        };
        let Some(token) = confirm else {
            return Ok((plan, None));
        };
        ensure!(token == plan.digest && valid, "changed");
        check(stop)?;
        let backup = self.save(store, true, "before build", stop)?;
        Self::verify(store, &backup.id, stop)?;
        let staged = copy.save(store, false, "build", stop)?;
        Ok((plan, Some((backup.id, staged.id))))
    }
}

#[test]
fn reject_corrupt_archive() {
    let mut tree = Tree::default();
    assert!(tree.supplement(vec![1], "1.0.8").is_err());
    assert!(tree.files.is_empty());
}
