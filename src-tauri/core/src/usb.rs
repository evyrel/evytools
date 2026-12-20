use crate::{
    create, read,
    storage::{Storage, unique},
    system::command,
};
use anyhow::{Context, Result, ensure};
use plist::{Dictionary, Value};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, io::Cursor};

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Port {
    location: String,
    number: u32,
    connector: Option<u64>,
    hub: bool,
    connected: Option<bool>,
    label: String,
}
pub type Labels = BTreeMap<String, String>;

fn ports(list: &Value, labels: &Labels) -> Result<Vec<Port>> {
    let mut result = BTreeMap::new();
    for node in list.as_array().context("usb")? {
        let Some(d) = node.as_dictionary() else {
            continue;
        };
        let Some(location) = d
            .get("locationID")
            .and_then(Value::as_unsigned_integer)
            .filter(|x| *x > 0 && *x <= u32::MAX as u64)
        else {
            continue;
        };
        let number = match d.get("port") {
            Some(Value::Data(raw)) if raw.len() == 4 => {
                u32::from_le_bytes(raw.as_slice().try_into()?)
            }
            Some(v) => v
                .as_unsigned_integer()
                .and_then(|n| u32::try_from(n).ok())
                .unwrap_or_default(),
            None => 0,
        };
        if number == 0 {
            continue;
        }
        let location = format!("0x{location:08X}");
        let connected = d
            .get("IORegistryEntryChildren")
            .and_then(Value::as_array)
            .map(|children| !children.is_empty());
        let port = Port {
            number,
            location: location.clone(),
            connected,
            hub: d
                .get("IOObjectClass")
                .and_then(Value::as_string)
                .is_some_and(|s| s.contains("HubPort")),
            connector: d.get("UsbConnector").and_then(Value::as_unsigned_integer),
            label: labels.get(&location).cloned().unwrap_or_default(),
        };
        ensure!(result.insert(location, port).is_none(), "duplicate");
    }
    ensure!(!result.is_empty() && result.len() <= 512, "usb");
    Ok(result.into_values().collect())
}

pub async fn scan(store: &Storage) -> Result<Vec<Port>> {
    let (ok, raw) = command(
        "/usr/sbin/ioreg",
        &["-ar", "-c", "AppleUSBHostPort", "-d", "2"],
        12,
    )
    .await?;
    ensure!(ok, "usb");
    let labels = store
        .last("usb")?
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or_default();
    ports(&Value::from_reader(Cursor::new(raw))?, &labels)
}

pub fn save(store: &Storage, rows: &[Port], labels: &Labels, export: bool) -> Result<String> {
    ensure!(!rows.is_empty() && labels.len() <= rows.len(), "usb");
    let mut known: Labels = store
        .last("usb")?
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or_default();
    for (key, label) in labels {
        ensure!(
            rows.iter().any(|p| &p.location == key)
                && label.chars().count() <= 48
                && !label.chars().any(char::is_control),
            "usb"
        );
        if label.trim().is_empty() {
            known.remove(key);
        } else {
            known.insert(key.clone(), label.trim().into());
        }
    }
    ensure!(known.len() <= 4096, "size");
    if !export {
        store.save("usb", &serde_json::to_string(&known)?)?;
        return Ok(String::new());
    }
    let mut map = Dictionary::new();
    for row in rows {
        let mut data = Dictionary::new();
        data.insert("port".into(), row.number.into());
        data.insert("hub".into(), row.hub.into());
        if let Some(n) = row.connector {
            data.insert("UsbConnector".into(), n.into());
        }
        if let Some(b) = row.connected {
            data.insert("connected".into(), b.into());
        }
        if let Some(label) = known.get(&row.location) {
            data.insert("label".into(), label.clone().into());
        }
        map.insert(row.location.clone(), Value::Dictionary(data));
    }
    let value = Value::Dictionary(map);
    let mut bytes = Vec::new();
    value.to_writer_xml(&mut bytes)?;
    let name = format!("usb-{}.plist", unique());
    let file = store.dir("reports")?.join(&name);
    create(&file, &bytes)?;
    ensure!(
        Value::from_reader(Cursor::new(read(&file, 1_000_000)?))? == value,
        "integrity"
    );
    Ok(name)
}

#[test]
fn roundtrip() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let store = Storage::open(&tmp.path().canonicalize()?)?;
    let mut port = Dictionary::new();
    port.insert("port".into(), Value::Data(vec![2, 0, 0, 0]));
    port.insert("locationID".into(), 16u32.into());
    port.insert("IORegistryEntryChildren".into(), Value::Array(vec![]));
    port.insert("serial".into(), "private".into());
    let node = Value::Dictionary(port);
    assert!(
        ports(
            &Value::Array(vec![node.clone(), node.clone()]),
            &Labels::new()
        )
        .is_err()
    );
    let rows = ports(&Value::Array(vec![node]), &Labels::new())?;
    assert_eq!(rows[0].number, 2);
    assert_eq!(rows[0].connected, Some(false));
    assert!(
        save(
            &store,
            &rows,
            &Labels::from([("invalid".into(), "a".into())]),
            false
        )
        .is_err()
    );
    let labels = Labels::from([("0x00000010".into(), "Передний".into())]);
    save(&store, &rows, &labels, false)?;
    let name = save(&store, &rows, &Labels::new(), true)?;
    let text = std::fs::read_to_string(store.dir("reports")?.join(name))?;
    assert!(text.contains("Передний") && !text.contains("private"));
    Ok(())
}
