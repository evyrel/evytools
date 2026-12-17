use serde::Serialize;
use std::collections::BTreeMap;
#[derive(Serialize)]
pub struct Trace {
    pub total: usize,
    pub repeats: BTreeMap<String, usize>,
    pub lines: Vec<(usize, String, String, bool)>,
}
pub fn parse(bytes: &[u8]) -> Trace {
    let mut out = Trace {
        total: 0,
        repeats: BTreeMap::new(),
        lines: vec![],
    };
    for (i, raw) in bytes.split(|b| *b == b'\n').enumerate() {
        if raw.is_empty() {
            continue;
        }
        out.total += 1;
        let s = String::from_utf8_lossy(&raw[..raw.len().min(1024)]);
        let lower = s.to_ascii_lowercase();
        let group = [
            "panic", "sleep", "wake", "acpi", "kernel", "usb", "gpu", "audio", "oc:", "ocb:",
            "efi", "apfs",
        ]
        .into_iter()
        .find(|g| lower.contains(g))
        .unwrap_or("other");
        let issue = ["panic(", "error", "failed", "timeout", "fault", "fatal"]
            .iter()
            .find(|k| lower.contains(**k));
        if let Some(key) = issue {
            *out.repeats.entry(format!("{group} | {key}")).or_default() += 1;
        }
        if out.lines.len() < 10000 {
            out.lines
                .push((i + 1, group.into(), s.into_owned(), issue.is_some()));
        }
    }
    out
}
#[test]
fn malformed() {
    let t = parse(b"OC: failed\nOC: failed\n\xff");
    assert_eq!(t.total, 3);
    assert_eq!(t.repeats["oc: | failed"], 2);
}
