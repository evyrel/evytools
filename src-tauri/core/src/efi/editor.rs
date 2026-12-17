use super::{CONFIG, LIMIT, Tree, secret};
use crate::hash;
use anyhow::{Context, Result, bail, ensure};
use plist::Value;
use serde::{Deserialize, Serialize};
use std::io::Cursor;

#[derive(Deserialize, Default)]
#[serde(rename_all = "lowercase")]
enum Operation {
    #[default]
    Set,
    Add,
    Remove,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Edit {
    path: Vec<String>,
    value: String,
    #[serde(default)]
    op: Operation,
    #[serde(default)]
    kind: String,
}

pub type Entry = (Vec<String>, String, String);
#[derive(Default, Serialize)]
pub struct Preview {
    pub entries: Vec<Entry>,
    pub containers: Vec<Entry>,
    pub digest: String,
    pub changes: Vec<(String, String)>,
    pub truncated: bool,
}
fn kind(v: &Value) -> &'static str {
    match v {
        Value::String(_) => "string",
        Value::Boolean(_) => "bool",
        Value::Integer(_) => "integer",
        Value::Real(_) => "real",
        Value::Date(_) => "date",
        Value::Data(_) => "data",
        Value::Array(_) => "array",
        Value::Dictionary(_) => "dictionary",
        _ => "readonly",
    }
}
fn display(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Boolean(b) => b.to_string(),
        Value::Integer(i) => i.to_string(),
        Value::Real(n) => n.to_string(),
        Value::Date(d) => d.to_xml_format(),
        Value::Data(bytes) => bytes.iter().fold(String::new(), |mut s, b| {
            use std::fmt::Write;
            let _ = write!(s, "{b:02X}");
            s
        }),
        Value::Dictionary(d) => d.len().to_string(),
        Value::Array(a) => a.len().to_string(),
        _ => format!("{v:?}"),
    }
}

fn parse(kind: &str, s: &str) -> Result<Value> {
    ensure!(s.len() <= 8192, "size");
    Ok(match kind {
        "string" => Value::String(s.to_owned()),
        "bool" => Value::Boolean(s.parse().context("type")?),
        "integer" => Value::Integer(
            s.parse::<i64>()
                .map(Into::into)
                .or_else(|_| s.parse::<u64>().map(Into::into))
                .context("type")?,
        ),
        "real" => {
            let n = s.parse::<f64>().context("type")?;
            ensure!(n.is_finite(), "type");
            Value::Real(n)
        }
        "date" => Value::Date(plist::Date::from_xml_format(s).context("type")?),
        "data" => {
            let hex: String = s.chars().filter(|c| !c.is_ascii_whitespace()).collect();
            ensure!(
                hex.len().is_multiple_of(2) && hex.bytes().all(|b| b.is_ascii_hexdigit()),
                "type"
            );
            Value::Data(
                (0..hex.len())
                    .step_by(2)
                    .map(|i| u8::from_str_radix(&hex[i..i + 2], 16))
                    .collect::<Result<Vec<_>, _>>()?,
            )
        }
        "array" if s.is_empty() => Value::Array(vec![]),
        "dictionary" if s.is_empty() => Value::Dictionary(Default::default()),
        _ => bail!("type"),
    })
}
fn index(s: &str) -> Result<usize> {
    let i = s.parse::<usize>().context("edit")?;
    ensure!(i.to_string() == s, "edit");
    Ok(i)
}
fn child<'a>(parent: &'a mut Value, key: &str) -> Result<&'a mut Value> {
    match parent {
        Value::Array(a) => a.get_mut(index(key)?),
        Value::Dictionary(d) => d.get_mut(key),
        _ => None,
    }
    .context("edit")
}
fn protected(v: &Value) -> bool {
    match v {
        Value::Array(a) => !a.is_empty(),
        Value::Dictionary(d) => !d.is_empty(),
        Value::String(s) => s.len() > 8192,
        Value::Data(b) => b.len() > 4096,
        _ => kind(v) == "readonly",
    }
}
fn apply(mut parent: &mut Value, edit: &Edit) -> Result<(String, String)> {
    ensure!(edit.path.len() <= 28 && edit.value.len() <= 8192, "size");
    for part in &edit.path {
        ensure!(
            !secret(part)
                && !part.trim().is_empty()
                && part.len() <= 512
                && !part.chars().any(char::is_control),
            "edit"
        );
    }
    let (key, parents) = edit.path.split_last().context("edit")?;
    for part in parents {
        parent = child(parent, part)?
    }
    if matches!(edit.op, Operation::Add) {
        let value = parse(&edit.kind, &edit.value)?;
        let result = display(&value);
        match parent {
            Value::Dictionary(d) => {
                ensure!(!d.contains_key(key), "duplicate");
                d.insert(key.clone(), value);
            }
            Value::Array(a) => {
                ensure!(index(key)? == a.len(), "edit");
                a.push(value);
            }
            _ => bail!("edit"),
        }
        return Ok((String::new(), result));
    }
    let current = child(parent, key)?;
    ensure!(!protected(current), "edit");
    let before = display(current);
    match edit.op {
        Operation::Remove => {
            match parent {
                Value::Dictionary(d) => {
                    d.remove(key);
                }
                Value::Array(a) => {
                    a.remove(index(key)?);
                }
                _ => bail!("edit"),
            }
            Ok((before, String::new()))
        }
        Operation::Set => {
            ensure!(
                !matches!(current, Value::Dictionary(_) | Value::Array(_)),
                "type"
            );
            *current = parse(kind(current), &edit.value)?;
            Ok((before, display(current)))
        }
        Operation::Add => unreachable!(),
    }
}

impl Preview {
    pub(super) fn inspect(&mut self, v: &Value, path: &mut Vec<String>) {
        if path.len() > 28 || self.entries.len() + self.containers.len() >= 12000 {
            self.truncated = true;
            return;
        }
        let mut descend = |name: String, node: &Value| {
            if !secret(&name) {
                path.push(name);
                self.inspect(node, path);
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
            _ => {
                let (label, text) = match v {
                    Value::String(s) if s.len() > 8192 => ("readonly", format!("{} B", s.len())),
                    Value::Data(b) if b.len() > 4096 => ("readonly", format!("{} B", b.len())),
                    _ => (kind(v), display(v)),
                };
                self.entries.push((path.clone(), label.into(), text));
                return;
            }
        }
        self.containers
            .push((path.clone(), kind(v).into(), display(v)));
    }
}
impl Tree {
    pub fn preview(&self, edits: &[Edit]) -> Result<(Preview, Vec<u8>)> {
        ensure!(edits.len() <= 128, "edit");
        let mut value = self.config()?;
        ensure!(value.as_dictionary().is_some(), "dictionary");
        let mut view = Preview::default();
        for op in edits {
            view.changes.push(apply(&mut value, op)?);
        }
        let mut data = vec![];
        if edits.is_empty() {
            data.clone_from(&self.files[CONFIG])
        } else if self.files[CONFIG].starts_with(b"bplist") {
            value.to_writer_binary(&mut data).context("type")?
        } else {
            value.to_writer_xml(&mut data).context("type")?
        }
        ensure!(
            data.len() < 4_194_304
                && self.size - self.files[CONFIG].len() as u64 + data.len() as u64 <= LIMIT,
            "size"
        );
        ensure!(
            Value::from_reader(Cursor::new(&data)).context("roundtrip")? == value,
            "roundtrip"
        );
        view.digest = hash(&data);
        view.inspect(&value, &mut vec![]);
        ensure!(edits.is_empty() || !view.truncated, "size");
        Ok((view, data))
    }
    pub fn edit(&mut self, edits: &[Edit]) -> Result<()> {
        ensure!(!edits.is_empty(), "edit");
        let (_, data) = self.preview(edits)?;
        self.size = self.size - self.files[CONFIG].len() as u64 + data.len() as u64;
        self.files.insert(CONFIG.into(), data);
        Ok(())
    }
}
