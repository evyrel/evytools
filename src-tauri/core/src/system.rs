use anyhow::{Result, ensure};
use plist::Value;
use serde::Serialize;
use serde_json::Value as Json;
use std::{collections::BTreeMap, io::Cursor, time::Duration};
use tokio::{io::AsyncReadExt, process::Command, time::timeout};
pub(crate) async fn command(tool: &str, args: &[&str], seconds: u64) -> Result<(bool, Vec<u8>)> {
    let mut p = Command::new(tool)
        .args(args)
        .env_clear()
        .env("PATH", "/usr/bin:/bin:/usr/sbin:/sbin")
        .env("LC_ALL", "C")
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    timeout(Duration::from_secs(seconds), async {
        let mut bytes = Vec::new();
        p.stdout
            .take()
            .ok_or_else(|| anyhow::anyhow!("pipe"))?
            .take(16_777_217)
            .read_to_end(&mut bytes)
            .await?;
        ensure!(bytes.len() <= 16_777_216, "size");
        Ok((p.wait().await?.success(), bytes))
    })
    .await?
}
async fn stdout(tool: &str, args: &[&str]) -> Result<Vec<u8>> {
    let (ok, data) = command(tool, args, 40).await?;
    ensure!(ok, "system");
    Ok(data)
}
async fn text(tool: &str, args: &[&str]) -> String {
    stdout(tool, args)
        .await
        .ok()
        .and_then(|v| String::from_utf8(v).ok())
        .unwrap_or_default()
        .trim()
        .to_owned()
}
fn string(v: &Value, k: &str) -> String {
    v.as_dictionary()
        .and_then(|d| d.get(k))
        .and_then(Value::as_string)
        .unwrap_or_default()
        .into()
}
#[derive(Default, Serialize)]
pub struct Disk {
    pub id: String,
    pub parent: String,
    pub format: String,
    pub bytes: u64,
    pub mounted: bool,
    pub mount: String,
    pub uuid: String,
    pub smart: String,
    pub external: Option<bool>,
    pub free: Option<u64>,
    pub fs: String,
}
fn flatten(v: &Value, parent: &str, out: &mut Vec<Disk>) {
    let Some(d) = v.as_dictionary() else { return };
    let id = string(v, "DeviceIdentifier");
    if !id.starts_with("disk")
        || id.len() > 32
        || !id[4..].bytes().all(|c| c.is_ascii_digit() || c == b's')
    {
        return;
    }
    out.push(Disk {
        id: id.clone(),
        parent: parent.into(),
        format: string(v, "Content"),
        bytes: d
            .get("Size")
            .and_then(Value::as_unsigned_integer)
            .unwrap_or_default(),
        mounted: d.contains_key("MountPoint"),
        mount: string(v, "MountPoint"),
        ..Default::default()
    });
    for key in ["Partitions", "APFSVolumes"] {
        if let Some(parts) = d.get(key).and_then(Value::as_array) {
            for part in parts {
                flatten(part, &id, out);
            }
        }
    }
}
pub async fn disks() -> Result<Vec<Disk>> {
    let data = Value::from_reader(Cursor::new(
        stdout("/usr/sbin/diskutil", &["list", "-plist"]).await?,
    ))?;
    let mut out = vec![];
    for item in data
        .as_dictionary()
        .and_then(|d| d.get("AllDisksAndPartitions"))
        .and_then(Value::as_array)
        .ok_or_else(|| anyhow::anyhow!("disk"))?
    {
        flatten(item, "", &mut out);
    }
    for row in &mut out {
        if row.parent.is_empty() || row.format == "EFI" || row.mounted {
            let Ok(raw) = stdout("/usr/sbin/diskutil", &["info", "-plist", &row.id]).await else {
                continue;
            };
            let Ok(v) = Value::from_reader(Cursor::new(raw)) else {
                continue;
            };
            row.uuid = string(&v, "DiskUUID");
            row.smart = string(&v, "SMARTStatus");
            row.fs = string(&v, "FilesystemType");
            if let Some(d) = v.as_dictionary() {
                row.external = d.get("Internal").and_then(Value::as_boolean).map(|b| !b);
                row.free = d.get("FreeSpace").and_then(Value::as_unsigned_integer);
            }
        }
    }
    Ok(out)
}
#[derive(Serialize, Default)]
pub struct Machine {
    cpu: String,
    cores: String,
    threads: String,
    ram: String,
    os: String,
    arch: String,
    pub disks: Option<Vec<Disk>>,
    pub groups: BTreeMap<String, Vec<BTreeMap<String, String>>>,
    pub nvram: Option<BTreeMap<String, String>>,
    pub stamp: u64,
}
fn devices(arr: &Json, rows: &mut Vec<BTreeMap<String, String>>, parent: &str) {
    if let Some(list) = arr.as_array() {
        for item in list {
            let mut row = BTreeMap::new();
            for key in [
                "_name",
                "sppci_model",
                "spdisplays_device-id",
                "spdisplays_mtlgpufamilysupport",
                "spdisplays_metal",
                "spdisplays_vram",
                "_spdisplays_resolution",
                "spdisplays_resolution",
                "spdisplays_pixelresolution",
                "sppci_device-id",
                "sppci_vendor-id",
                "sppci_driver_installed",
                "sppci_device_type",
                "coreaudio_device_input",
                "coreaudio_device_output",
                "coreaudio_device_srate",
                "coreaudio_device_transport",
                "host_controller",
                "device_speed",
                "location_id",
                "product_id",
                "vendor_id",
                "hardware",
                "interface",
                "type",
            ] {
                if let Some(value) = item[key].as_str() {
                    row.insert(key.to_owned(), value.to_owned());
                }
            }
            if let Some(bt) = item["controller_properties"]["controller_chipset"].as_str() {
                row.insert("Bluetooth".into(), bt.into());
            }
            if !parent.is_empty() {
                row.insert("parent".into(), parent.into());
            }
            if !row.is_empty() {
                rows.push(row);
            }
            let name = item["_name"].as_str().unwrap_or("");
            devices(&item["_items"], rows, name);
            devices(&item["spdisplays_ndrvs"], rows, name);
        }
    }
}
async fn profile(types: &[&str]) -> Json {
    let mut args = vec!["-json", "-timeout", "30"];
    args.extend_from_slice(types);
    stdout("/usr/sbin/system_profiler", &args)
        .await
        .ok()
        .and_then(|s| serde_json::from_slice(&s).ok())
        .unwrap_or_default()
}
async fn nvram() -> Result<BTreeMap<String, String>> {
    let v = Value::from_reader(Cursor::new(stdout("/usr/sbin/nvram", &["-xp"]).await?))?;
    let mut out = BTreeMap::new();
    if let Some(d) = v.as_dictionary() {
        for (key, value) in d {
            let name = key.rsplit(':').next().unwrap_or(key);
            if !name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
                || name.len() > 60
            {
                continue;
            }
            let s = value
                .as_string()
                .or_else(|| value.as_data().and_then(|b| std::str::from_utf8(b).ok()))
                .unwrap_or("")
                .trim_matches('\0');
            let visible = match name {
                "opencore-version" if s.starts_with("REL-") || s.starts_with("DBG-") => {
                    s.chars().take(24).collect()
                }
                "boot-args" => s
                    .split_whitespace()
                    .filter(|t| {
                        [
                            "-v",
                            "-wegnoegpu",
                            "-radvesa",
                            "-wegnoigpu",
                            "-lilubetaall",
                            "keepsyms=1",
                            "debug=0x100",
                        ]
                        .contains(t)
                            || t.strip_prefix("alcid=")
                                .is_some_and(|n| n.parse::<u16>().is_ok())
                    })
                    .collect::<Vec<_>>()
                    .join(" "),
                _ => String::new(),
            };
            out.insert(name.to_owned(), visible);
        }
    }
    Ok(out)
}
pub async fn scan(full: bool) -> Machine {
    let (cpu, cores, threads, ram, os, arch, disks, nvram, gpu, other) = tokio::join!(
        text("/usr/sbin/sysctl", &["-n", "machdep.cpu.brand_string"]),
        text("/usr/sbin/sysctl", &["-n", "hw.physicalcpu"]),
        text("/usr/sbin/sysctl", &["-n", "hw.logicalcpu"]),
        text("/usr/sbin/sysctl", &["-n", "hw.memsize"]),
        text("/usr/bin/sw_vers", &["-productVersion"]),
        text("/usr/bin/uname", &["-m"]),
        disks(),
        nvram(),
        profile(&["SPDisplaysDataType"]),
        async {
            if full {
                profile(&[
                    "SPAudioDataType",
                    "SPUSBDataType",
                    "SPPCIDataType",
                    "SPNetworkDataType",
                    "SPBluetoothDataType",
                ])
                .await
            } else {
                Json::Null
            }
        }
    );
    let mut groups = BTreeMap::new();
    for v in [gpu, other] {
        if let Json::Object(obj) = v {
            for (key, value) in obj {
                devices(&value, groups.entry(key).or_default(), "");
            }
        }
    }
    Machine {
        cpu,
        cores,
        threads,
        ram,
        os,
        arch,
        disks: disks.ok(),
        groups,
        nvram: nvram.ok(),
        stamp: crate::now(),
    }
}
#[derive(Serialize)]
pub struct Sample {
    ticks: Vec<u64>,
    free: Option<u64>,
    swap: String,
    uptime: Option<u64>,
    available: Option<u64>,
}
pub async fn sample() -> Sample {
    let (vm, swap, boot, df) = tokio::join!(
        text("/usr/bin/vm_stat", &[]),
        text("/usr/sbin/sysctl", &["-n", "vm.swapusage"]),
        text("/usr/sbin/sysctl", &["-n", "kern.boottime"]),
        text("/bin/df", &["-k", "/System/Volumes/Data"])
    );
    let mut buf = [0u32; 4];
    let mut count = 4;
    static HOST: std::sync::OnceLock<u32> = std::sync::OnceLock::new();
    unsafe extern "C" {
        fn mach_host_self() -> u32;
    }
    let status = unsafe {
        libc::host_statistics(
            *HOST.get_or_init(|| mach_host_self()),
            libc::HOST_CPU_LOAD_INFO,
            buf.as_mut_ptr().cast(),
            &mut count,
        )
    };
    let page = vm
        .split("page size of ")
        .nth(1)
        .and_then(|s| s.split_whitespace().next())
        .and_then(|s| s.parse::<u64>().ok());
    let pages = vm
        .lines()
        .find_map(|l| l.strip_prefix("Pages free:"))
        .and_then(|v| v.trim().trim_end_matches('.').parse::<u64>().ok());
    Sample {
        ticks: if status == 0 {
            buf.map(u64::from).to_vec()
        } else {
            vec![]
        },
        free: pages.zip(page).map(|(n, p)| n * p),
        swap: swap
            .split("used =")
            .nth(1)
            .and_then(|s| s.split_whitespace().next())
            .unwrap_or("")
            .into(),
        uptime: boot
            .split("sec = ")
            .nth(1)
            .and_then(|s| s.split(',').next())
            .and_then(|s| s.parse().ok())
            .map(|n| crate::now().saturating_sub(n)),
        available: df
            .lines()
            .nth(1)
            .and_then(|s| s.split_whitespace().nth(3))
            .and_then(|v| v.parse::<u64>().ok())
            .map(|v| v * 1024),
    }
}
pub async fn volume_id(path: &std::path::Path) -> Result<String> {
    let raw = stdout(
        "/bin/df",
        &["-P", path.to_str().ok_or_else(|| anyhow::anyhow!("path"))?],
    )
    .await?;
    let df = String::from_utf8(raw)?;
    let dev = df
        .lines()
        .nth(1)
        .and_then(|s| s.split_whitespace().next())
        .filter(|d| d.starts_with("/dev/disk"))
        .ok_or_else(|| anyhow::anyhow!("storage"))?;
    let v = Value::from_reader(Cursor::new(
        stdout("/usr/sbin/diskutil", &["info", "-plist", dev]).await?,
    ))?;
    let uuid = string(&v, "VolumeUUID");
    ensure!(!uuid.is_empty(), "storage");
    Ok(crate::hash(uuid.as_bytes()))
}
pub async fn updates() -> BTreeMap<String, Option<String>> {
    let mut tasks = tokio::task::JoinSet::new();
    for repo in [
        "OpenCorePkg",
        "Lilu",
        "WhateverGreen",
        "VirtualSMC",
        "AppleALC",
        "NVMeFix",
        "RestrictEvents",
        "IntelMausi",
    ] {
        tasks.spawn(async move {
            let url = format!("https://api.github.com/repos/acidanthera/{repo}/releases/latest");
            let data = stdout(
                "/usr/bin/curl",
                &[
                    "-q",
                    "--fail",
                    "--silent",
                    "--max-time",
                    "12",
                    "--proto",
                    "=https",
                    &url,
                ],
            )
            .await
            .ok();
            let version = data
                .and_then(|v| serde_json::from_slice::<Json>(&v).ok())
                .and_then(|v| v["tag_name"].as_str().map(str::to_owned));
            (repo.to_owned(), version)
        });
    }
    let mut out = BTreeMap::new();
    while let Some(result) = tasks.join_next().await {
        if let Ok((key, value)) = result {
            out.insert(key, value);
        }
    }
    out
}
