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
        let raw = raw.strip_suffix(b"\r").unwrap_or(raw);
        if raw.is_empty() {
            continue;
        }
        out.total += 1;
        let prefix = &raw[..raw.len().min(1024)];
        let end = match std::str::from_utf8(prefix) {
            Err(error) if error.error_len().is_none() && raw.len() > prefix.len() => {
                error.valid_up_to()
            }
            _ => prefix.len(),
        };
        let s = String::from_utf8_lossy(&prefix[..end]);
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
fn windows_lines_and_multibyte_boundary() {
    let input = format!("OC: failed\r\n\r\n{}я\r\n", "a".repeat(1023));
    let t = parse(input.as_bytes());
    assert_eq!(t.total, 2);
    assert_eq!(t.lines[0].2, "OC: failed");
    assert_eq!(t.lines[1].0, 3);
    assert_eq!(t.lines[1].2, "a".repeat(1023));
}

#[test]
fn malformed() {
    let t = parse(b"OC: failed\nOC: failed\n\xff");
    assert_eq!(t.total, 3);
    assert_eq!(t.repeats["oc: | failed"], 2);
}
