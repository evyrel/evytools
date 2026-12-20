use serde::Serialize;
use std::collections::{BTreeMap, VecDeque};

const PAGE: usize = 100;
type Line = (usize, String, String, bool);
type Side = Option<(usize, String)>;

#[derive(Serialize)]
pub struct Trace {
    pub total: usize,
    pub repeats: BTreeMap<String, usize>,
    pub lines: Vec<Line>,
    pub sleep: VecDeque<(usize, String)>,
    pub difference: Option<(Side, Side)>,
}
#[derive(Serialize)]
pub struct Page {
    pub count: usize,
    pub lines: Vec<Line>,
}
fn rows(bytes: &[u8]) -> impl Iterator<Item = (usize, &[u8])> {
    bytes
        .split(|b| *b == b'\n')
        .enumerate()
        .filter_map(|(i, line)| {
            let line = line.strip_suffix(b"\r").unwrap_or(line);
            (!line.is_empty()).then_some((i + 1, line))
        })
}
fn untimed(mut line: &[u8]) -> &[u8] {
    while let Some(i) = line.iter().position(|b| b.is_ascii_whitespace()) {
        let Some(colon) = line[..i].iter().position(|b| *b == b':') else {
            break;
        };
        if colon == 0
            || colon + 1 == i
            || !line[..colon]
                .iter()
                .chain(&line[colon + 1..i])
                .all(u8::is_ascii_digit)
        {
            break;
        }
        line = line[i..].trim_ascii_start();
    }
    line
}
fn preview(raw: &[u8], at: usize) -> String {
    let mut start = at.saturating_sub(360).min(raw.len().saturating_sub(1024));
    while start > 0 && start < at && raw.get(start).is_some_and(|c| c & 0xc0 == 0x80) {
        start += 1
    }
    let prefix = &raw[start..raw.len().min(start + 1024)];
    let end = match std::str::from_utf8(prefix) {
        Err(error) if error.error_len().is_none() && start + prefix.len() < raw.len() => {
            error.valid_up_to()
        }
        _ => prefix.len(),
    };
    let text = String::from_utf8_lossy(&prefix[..end]);
    format!(
        "{}{}{}",
        if start > 0 { "…" } else { "" },
        text,
        if start + end < raw.len() { "…" } else { "" }
    )
}
pub fn difference(previous: &[u8], current: &[u8]) -> Option<(Side, Side)> {
    let mut left = rows(previous);
    let mut right = rows(current);
    loop {
        match (left.next(), right.next()) {
            (None, None) => return None,
            (Some((i, a)), Some((j, b))) => {
                let x = untimed(a);
                let y = untimed(b);
                if x == y {
                    continue;
                }
                let offset = x
                    .iter()
                    .zip(y)
                    .position(|(p, q)| p != q)
                    .unwrap_or(x.len().min(y.len()));
                return Some((
                    Some((i, preview(a, a.len() - x.len() + offset))),
                    Some((j, preview(b, b.len() - y.len() + offset))),
                ));
            }
            (a, b) => {
                return Some((
                    a.map(|(i, s)| (i, preview(s, 0))),
                    b.map(|(i, s)| (i, preview(s, 0))),
                ));
            }
        }
    }
}
fn classify(lower: &str) -> (&'static str, Option<&'static str>) {
    let group = [
        "panic", "sleep", "wake", "acpi", "kernel", "usb", "gpu", "audio", "oc:", "ocb:", "efi",
        "apfs",
    ]
    .into_iter()
    .find(|g| lower.contains(g))
    .unwrap_or("other");
    let issue = [
        "panic(",
        "ae_not_found",
        "ae_already_exists",
        "error",
        "failed",
        "timeout",
        "fault",
        "fatal",
    ]
    .into_iter()
    .find(|key| {
        lower.match_indices(key).any(|(i, _)| {
            let prefix = &lower[..i];
            let suffix = &lower[i + key.len()..];
            if prefix
                .as_bytes()
                .last()
                .is_some_and(u8::is_ascii_alphabetic)
            {
                return false;
            }
            if *key == "error"
                && (prefix.ends_with("no ")
                    || prefix.ends_with("0 ")
                        && !prefix.as_bytes()[..prefix.len() - 2]
                            .last()
                            .is_some_and(u8::is_ascii_digit))
            {
                return false;
            }
            *key == "panic("
                || !suffix
                    .strip_prefix('s')
                    .unwrap_or(suffix)
                    .as_bytes()
                    .first()
                    .is_some_and(u8::is_ascii_alphabetic)
        })
    });
    (group, issue)
}

pub fn parse(bytes: &[u8]) -> Trace {
    let mut out = Trace {
        total: 0,
        repeats: BTreeMap::new(),
        lines: vec![],
        sleep: VecDeque::new(),
        difference: None,
    };
    for (n, raw) in rows(bytes) {
        out.total += 1;
        if raw.len() < 4 && out.lines.len() >= PAGE {
            continue;
        }
        let text = String::from_utf8_lossy(raw);
        let raw = text.as_bytes();
        let lower = text.to_ascii_lowercase();
        let (group, issue) = classify(&lower);
        if let Some(key) = issue {
            *out.repeats.entry(format!("{group} | {key}")).or_default() += 1;
        }
        if let Some(at) = lower.find("wake").or_else(|| lower.find("sleep")) {
            if out.sleep.len() == 50 {
                out.sleep.pop_front();
            }
            out.sleep.push_back((n, preview(raw, at.min(raw.len()))));
        }
        if out.lines.len() < PAGE {
            let at = issue.and_then(|s| lower.find(s)).unwrap_or(0);
            out.lines.push((
                n,
                group.into(),
                preview(raw, at.min(raw.len())),
                issue.is_some(),
            ));
        }
    }
    out
}
pub fn page(bytes: &[u8], query: &str, only: bool, index: usize) -> Page {
    let mut out = Page {
        count: 0,
        lines: vec![],
    };
    let start = index.saturating_mul(PAGE);
    let needle = query.to_lowercase();
    for (n, raw) in rows(bytes) {
        if !only && needle.is_empty() && (out.count < start || out.lines.len() == PAGE) {
            out.count += 1;
            continue;
        }
        if only && raw.len() < 5 {
            continue;
        }
        let text = String::from_utf8_lossy(raw);
        let raw = text.as_bytes();
        let lower = if needle.is_ascii() {
            text.to_ascii_lowercase()
        } else {
            text.to_lowercase()
        };
        let Some(at) = lower.find(&needle) else {
            continue;
        };
        let (group, issue) = classify(&lower);
        if only && issue.is_none() {
            continue;
        }
        if out.count >= start && out.lines.len() < PAGE {
            let pos = if needle.is_empty() {
                issue.and_then(|s| lower.find(s)).unwrap_or(0)
            } else {
                at
            };
            let pos = if !needle.is_ascii() && lower.len() != raw.len() {
                let mut offset = 0;
                text.char_indices()
                    .find_map(|(i, c)| {
                        offset += c.to_lowercase().map(char::len_utf8).sum::<usize>();
                        (offset > pos).then_some(i)
                    })
                    .unwrap_or(pos)
            } else {
                pos
            };
            out.lines.push((
                n,
                group.into(),
                preview(raw, pos.min(raw.len())),
                issue.is_some(),
            ));
        }
        out.count += 1;
    }
    out
}

#[test]
fn timing_and_tail() {
    assert!(difference(b"00:003 05:120 OC\r\n", b"00:200 OC\n").is_none());
    assert!(difference(b"1:2 a", b"1:2 b").is_some());
    let base = "ok\n".repeat(10001) + "\n" + &"x".repeat(2048);
    let late = format!("{base} USB timeout");
    let diff = difference(base.as_bytes(), late.as_bytes()).unwrap();
    assert_eq!(diff.1.unwrap().0, 10003);
    let hit = page(late.as_bytes(), "USB", true, 0);
    assert_eq!(hit.count, 1);
    assert!(hit.lines[0].2.contains("timeout"));
    assert_eq!(parse(late.as_bytes()).repeats["usb | timeout"], 1);
    assert_eq!(page(late.as_bytes(), "", false, 100).lines.len(), 2);
    assert_eq!(difference(b"a\nb", b"a").unwrap().1, None);
}
#[test]
fn windows_lines_and_multibyte_boundary() {
    let input = format!("OC: failed\r\n\r\n{}я\r\n", "a".repeat(1023));
    let t = parse(input.as_bytes());
    assert_eq!(t.total, 2);
    assert_eq!(t.lines[0].2, "OC: failed");
    assert_eq!(t.lines[1].0, 3);
    assert_eq!(t.lines[1].2, "a".repeat(1023) + "…");
}
#[test]
fn malformed() {
    let t = parse(b"OC: failed\nOC: failed\n\xff");
    assert_eq!(t.total, 3);
    assert_eq!(t.repeats["oc: | failed"], 2);
}
#[test]
fn recent_sleep() {
    let data = "Sleep\n".repeat(60) + "Wake\n";
    let t = parse(data.as_bytes());
    assert_eq!(t.sleep.len(), 50);
    assert_eq!(t.sleep.back().unwrap().0, 61);
}

#[test]
fn keywords_and_unicode() {
    let text =
        "Default boot entry\nNo errors\n0 errors\n10 errors\nACPI AE_NOT_FOUND\nPage fault\n";
    let hits = page(text.as_bytes(), "", true, 0);
    assert_eq!(
        hits.lines.iter().map(|row| row.0).collect::<Vec<_>>(),
        vec![4, 5, 6]
    );
    let text = format!("{}Устройство{}", "İ".repeat(2000), "a".repeat(1200));
    let result = page(text.as_bytes(), "устройство", false, 0);
    assert!(result.lines[0].2.contains("Устройство"));
}
