use crate::{storage::Storage, system::Sample};
use anyhow::Result;
use rusqlite::{Connection, params};
use serde::Serialize;

const WEEK: u64 = 7 * 86400;

pub(crate) fn prepare(db: &Connection, now: u64) -> Result<()> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS readings(
        stamp INTEGER PRIMARY KEY, cpu REAL, gpu INTEGER, ram INTEGER)",
    )?;
    db.execute(
        "DELETE FROM readings WHERE stamp <= ?1",
        [now.saturating_sub(WEEK)],
    )?;
    Ok(())
}

#[derive(Default)]
pub struct Recorder {
    previous: Option<(u64, Vec<u64>)>,
    saved: Option<u64>,
}

fn load(before: &[u64], after: &[u64]) -> Option<f64> {
    if before.len() != 4 || after.len() != 4 {
        return None;
    }
    let mut total = 0;
    for (a, b) in before.iter().zip(after) {
        total += b.checked_sub(*a)?;
    }
    (total > 0).then(|| 100.0 * (total - (after[2] - before[2])) as f64 / total as f64)
}

#[derive(Serialize)]
pub struct Average {
    stamp: u64,
    count: u64,
    cpu: Option<f64>,
    gpu: Option<f64>,
    ram: Option<f64>,
}

impl Recorder {
    pub fn record(&mut self, store: &Storage, sample: &Sample, now: u64) -> Result<()> {
        let Some((last, ticks)) = self.previous.replace((now, sample.ticks.clone())) else {
            return Ok(());
        };
        if now.saturating_sub(last) > 65 || self.saved.is_some_and(|t| now >= t && now - t < 60) {
            return Ok(());
        }
        let cpu = load(&ticks, &sample.ticks);
        let ram = sample.memory.get("used");
        if cpu.is_none() && sample.gpu.is_none() && ram.is_none() {
            return Ok(());
        }
        let mut db = store.connect()?;
        let tx = db.transaction()?;
        prepare(&tx, now)?;
        tx.execute(
            "INSERT OR IGNORE INTO readings SELECT ?1,?2,?3,?4 WHERE NOT EXISTS
            (SELECT 1 FROM readings WHERE stamp > ?1-60 AND stamp <= ?1)",
            params![now, cpu, sample.gpu, ram],
        )?;
        tx.commit()?;
        self.saved = Some(now);
        Ok(())
    }
}

impl Storage {
    pub fn averages(&self, now: u64) -> Result<Vec<Average>> {
        let db = self.connect()?;
        let mut stmt = db.prepare(
            "SELECT ?1 - ((?1-stamp)/86400)*86400, count(*), avg(cpu), avg(gpu), avg(ram)
            FROM readings WHERE stamp > ?2 AND stamp <= ?1 GROUP BY 1 ORDER BY 1 DESC",
        )?;
        Ok(stmt
            .query_map(params![now, now.saturating_sub(WEEK)], |r| {
                Ok(Average {
                    stamp: r.get(0)?,
                    count: r.get(1)?,
                    cpu: r.get(2)?,
                    gpu: r.get(3)?,
                    ram: r.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?)
    }
}

#[test]
fn rolling_history() -> Result<()> {
    assert_eq!(load(&[0; 4], &[1, 2, 6, 1]), Some(40.0));
    assert_eq!(load(&[1; 4], &[0; 4]), None);
    assert_eq!(load(&[1; 4], &[1; 4]), None);
    let dir = tempfile::tempdir()?;
    let store = Storage::open(&dir.path().canonicalize()?)?;
    let now = crate::now();
    let mut recorder = Recorder::default();
    let mut sample = Sample::default();
    sample.ticks.resize(4, 0);
    recorder.record(&store, &sample, now - 100)?;
    sample.ticks = vec![1, 2, 6, 1];
    sample.memory.insert("used".into(), 200);
    recorder.record(&store, &sample, now - 90)?;
    sample.gpu = Some(0);
    recorder.record(&store, &sample, now - 80)?;
    recorder.record(&store, &sample, now - 20)?;
    let rows = store.averages(now)?;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].count, 2);
    assert_eq!(rows[0].cpu, Some(40.0));
    assert_eq!(rows[0].gpu, Some(0.0));
    assert!(store.averages(now + WEEK)?.is_empty());
    Ok(())
}
