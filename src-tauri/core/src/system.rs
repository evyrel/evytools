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
    pub model: String,
    pub smart: String,
    pub ssd: Option<bool>,
    pub physical: Option<bool>,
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
    // Keep diskutil concurrency bounded even on hosts with many mounted images.
    let mut rows = out
        .iter_mut()
        .filter(|r| r.parent.is_empty() || r.format == "EFI" || r.mounted);
    while let Some(first) = rows.next() {
        if let Some(second) = rows.next() {
            tokio::join!(inspect_disk(first), inspect_disk(second));
        } else {
            inspect_disk(first).await;
        }
    }
    Ok(out)
}
async fn inspect_disk(row: &mut Disk) {
    let Ok(raw) = stdout("/usr/sbin/diskutil", &["info", "-plist", &row.id]).await else {
        return;
    };
    let Ok(v) = Value::from_reader(Cursor::new(raw)) else {
        return;
    };
    row.uuid = string(&v, "DiskUUID");
    row.model = string(&v, "MediaName");
    row.mount = string(&v, "MountPoint");
    row.mounted = !row.mount.is_empty();
    row.physical = match string(&v, "VirtualOrPhysical").as_str() {
        "Physical" => Some(true),
        "Virtual" => Some(false),
        _ => None,
    };
    row.smart = string(&v, "SMARTStatus");
    row.fs = string(&v, "FilesystemType");
    if let Some(d) = v.as_dictionary() {
        row.external = d.get("Internal").and_then(Value::as_boolean).map(|b| !b);
        row.ssd = d.get("SolidState").and_then(Value::as_boolean);
        row.free = d.get("FreeSpace").and_then(Value::as_unsigned_integer);
    }
}

#[derive(Serialize, Default)]
pub struct Machine {
    full: bool,
    cpu: String,
    frequency: Option<u64>,
    solid_state: Option<bool>,
    cores: String,
    threads: String,
    ram: String,
    os: String,
    arch: String,
    pub disks: Option<Vec<Disk>>,
    pub groups: BTreeMap<String, Vec<BTreeMap<String, String>>>,
    pub nvram: Option<BTreeMap<String, String>>,
    pub stamp: u64,
    power: BTreeMap<String, u64>,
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
fn power_fields(raw: &str) -> BTreeMap<String, u64> {
    raw.lines()
        .filter_map(|line| {
            let mut parts = line.split_whitespace();
            let key = parts.next()?;
            if !matches!(
                key,
                "sleep"
                    | "displaysleep"
                    | "disksleep"
                    | "powernap"
                    | "hibernatemode"
                    | "womp"
                    | "PreventUserIdleDisplaySleep"
                    | "PreventSystemSleep"
                    | "PreventUserIdleSystemSleep"
                    | "NetworkClientActive"
                    | "ExternalMedia"
            ) {
                return None;
            }
            Some((key.to_owned(), parts.next()?.parse().ok()?))
        })
        .collect()
}
async fn power() -> BTreeMap<String, u64> {
    let (prefs, assertions) = tokio::join!(
        text("/usr/bin/pmset", &["-g", "live"]),
        text("/usr/bin/pmset", &["-g", "assertions"])
    );
    let mut values = power_fields(&prefs);
    values.extend(power_fields(&assertions));
    values
}
fn field<'a>(raw: &'a str, name: &str) -> &'a str {
    raw.lines()
        .filter_map(|line| line.split_once(':'))
        .find(|(key, _)| *key == name)
        .map(|(_, value)| value.trim())
        .unwrap_or_default()
}

async fn system_media() -> Option<bool> {
    let bytes = stdout(
        "/usr/sbin/diskutil",
        &["info", "-plist", "/System/Volumes/Data"],
    )
    .await
    .ok()?;
    let info = Value::from_reader(Cursor::new(bytes)).ok()?;
    info.as_dictionary()?.get("SolidState")?.as_boolean()
}

pub async fn scan(full: bool) -> Machine {
    let (hardware, solid_state, disks, nvram, gpu, power, other) = tokio::join!(
        text(
            "/usr/sbin/sysctl",
            &[
                "-i",
                "machdep.cpu.brand_string",
                "hw.physicalcpu",
                "hw.logicalcpu",
                "hw.memsize",
                "hw.cpufrequency",
                "hw.machine",
                "kern.osproductversion"
            ]
        ),
        system_media(),
        disks(),
        nvram(),
        profile(&["SPDisplaysDataType"]),
        power(),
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
    let os = field(&hardware, "kern.osproductversion");
    let arch = field(&hardware, "hw.machine");
    let mut groups = BTreeMap::new();
    for v in [gpu, other] {
        if let Json::Object(obj) = v {
            for (key, value) in obj {
                devices(&value, groups.entry(key).or_default(), "");
            }
        }
    }
    Machine {
        full,
        cpu: field(&hardware, "machdep.cpu.brand_string").into(),
        cores: field(&hardware, "hw.physicalcpu").into(),
        threads: field(&hardware, "hw.logicalcpu").into(),
        ram: field(&hardware, "hw.memsize").into(),
        frequency: field(&hardware, "hw.cpufrequency")
            .parse()
            .ok()
            .filter(|n| *n > 0),
        solid_state,
        os: if os.is_empty() {
            text("/usr/bin/sw_vers", &["-productVersion"]).await
        } else {
            os.into()
        },
        arch: if arch.is_empty() {
            text("/usr/bin/uname", &["-m"]).await
        } else {
            arch.into()
        },
        disks: disks.ok(),
        groups,
        nvram: nvram.ok(),
        stamp: crate::now(),
        power,
    }
}
#[derive(Serialize, Default)]
pub struct Sample {
    pub(crate) gpu: Option<u64>,
    gpu_c: Option<u64>,
    cpu_c: Option<i16>,
    pub(crate) ticks: Vec<u64>,
    pub(crate) memory: BTreeMap<String, u64>,
    pressure: Option<u8>,
    swap: Option<u64>,
    uptime: Option<u64>,
    available: Option<u64>,
    capacity: Option<u64>,
}
fn memory_fields(vm: &str) -> BTreeMap<String, u64> {
    let mut values = BTreeMap::new();
    let Some(page) = vm
        .split_once("page size of ")
        .and_then(|(_, s)| s.split_whitespace().next())
        .and_then(|s| s.parse::<u64>().ok())
        .filter(|n| *n > 0)
    else {
        return values;
    };
    for (field, key) in [
        ("Pages free", "free"),
        ("Pages active", "active"),
        ("Pages inactive", "inactive"),
        ("Pages wired down", "wired"),
        ("Pages occupied by compressor", "compressed"),
        ("Anonymous pages", "anonymous"),
    ] {
        if let Some(n) = vm
            .lines()
            .filter_map(|l| l.split_once(':'))
            .find(|(k, _)| *k == field)
            .and_then(|(_, v)| v.trim().trim_end_matches('.').parse::<u64>().ok())
            .and_then(|n| n.checked_mul(page))
        {
            values.insert(key.to_owned(), n);
        }
    }
    if let Some(used) = ["anonymous", "wired", "compressed"]
        .iter()
        .try_fold(0u64, |sum, key| sum.checked_add(*values.get(*key)?))
    {
        values.insert("used".to_owned(), used);
    }
    values
}
fn swap_bytes(raw: &str) -> Option<u64> {
    let v = raw.split_once("used =")?.1.split_whitespace().next()?;
    let n = v.strip_suffix('M')?.parse::<f64>().ok()?;
    (n.is_finite() && n >= 0.).then_some((n * 1048576.).round() as u64)
}
#[test]
fn system_metrics() {
    assert_eq!(
        field("hw.memsize: 1\nkern.boottime: 2:30", "kern.boottime"),
        "2:30"
    );
    assert_eq!(field("hw.memsize: 1", "hw.cpufrequency"), "");
    let vm = "page size of 4096 bytes
Pages free: 1.
Pages wired down: 3.
Anonymous pages: 4.
Pages occupied by compressor: 2.
Pages stored in compressor: 10.";
    let m = memory_fields(vm);
    assert_eq!(m["used"], 9 * 4096);
    assert_eq!(m["free"], 4096);
    assert!(
        !memory_fields(
            "page size of 4096 bytes
Pages free: 10."
        )
        .contains_key("used")
    );
    assert_eq!(swap_bytes("used = 1.50M free = 3M"), Some(1572864));
    assert_eq!(swap_bytes("used = invalid"), None);
    assert_eq!(
        power_fields(
            "pid 1 private
sleep 3 (prevented by private)
user 20"
        )
        .len(),
        1
    );
}
fn gpu_stats(devices: &Value) -> Option<(Option<u64>, Option<u64>)> {
    let devices = devices.as_array()?;
    let peak = |name: &str, lo: u64, hi: u64| {
        devices
            .iter()
            .filter_map(|device| {
                let stats = device
                    .as_dictionary()?
                    .get("PerformanceStatistics")?
                    .as_dictionary()?;
                stats
                    .get(name)?
                    .as_unsigned_integer()
                    .filter(|n| (lo..=hi).contains(n))
            })
            .max()
    };
    Some((
        peak("Device Utilization %", 0, 100),
        peak("Temperature(C)", 1, 150),
    ))
}
async fn gpu_readings() -> Option<(Option<u64>, Option<u64>)> {
    let (ok, bytes) = command(
        "/usr/sbin/ioreg",
        &["-ar", "-c", "IOAccelerator", "-d", "1"],
        3,
    )
    .await
    .ok()?;
    if !ok {
        return None;
    }
    let devices = Value::from_reader(Cursor::new(bytes)).ok()?;
    gpu_stats(&devices)
}

#[derive(Clone)]
pub struct Volume {
    device: String,
    path: std::ffi::CString,
    fsid: u64,
}

fn mount_device(path: &std::ffi::CStr) -> Option<u64> {
    use std::os::unix::{ffi::OsStrExt, fs::MetadataExt};
    Some(
        std::fs::metadata(std::ffi::OsStr::from_bytes(path.to_bytes()))
            .ok()?
            .dev(),
    )
}
fn stat(path: &std::ffi::CStr) -> Option<libc::statfs> {
    let mut info = std::mem::MaybeUninit::<libc::statfs>::uninit();
    // statfs initializes the structure on success.
    if unsafe { libc::statfs(path.as_ptr(), info.as_mut_ptr()) } != 0 {
        return None;
    }
    Some(unsafe { info.assume_init() })
}
fn matches_mount(info: &libc::statfs, device: &str, path: &std::ffi::CStr) -> bool {
    let equal = |buf: &[libc::c_char], expected: &[u8]| {
        buf.iter()
            .map(|b| *b as u8)
            .take_while(|b| *b != 0)
            .eq(expected.iter().copied())
    };
    equal(&info.f_mntfromname, format!("/dev/{device}").as_bytes())
        && equal(&info.f_mntonname, path.to_bytes())
        && info.f_flags & libc::MNT_LOCAL as u32 != 0
}
impl Volume {
    pub fn from_disk(row: &Disk) -> Option<Self> {
        if !row.mounted
            || row.format == "EFI"
            || std::path::Path::new(&row.mount).parent() != Some(std::path::Path::new("/Volumes"))
        {
            return None;
        }
        let path = std::ffi::CString::new(row.mount.as_str()).ok()?;
        let info = stat(&path)?;
        let fsid = mount_device(&path)?;
        matches_mount(&info, &row.id, &path).then(|| Self {
            device: row.id.clone(),
            path,
            fsid,
        })
    }
}
fn volume_space(selected: Option<Volume>) -> Option<(u64, u64)> {
    let info = if let Some(v) = selected {
        let info = stat(&v.path)?;
        if !matches_mount(&info, &v.device, &v.path) || mount_device(&v.path)? != v.fsid {
            return None;
        }
        info
    } else {
        stat(c"/System/Volumes/Data")?
    };
    let unit = u64::from(info.f_bsize);
    let capacity = info.f_blocks.checked_mul(unit)?;
    let available = info.f_bavail.checked_mul(unit)?;
    (capacity > 0 && available <= capacity).then_some((capacity, available))
}

pub async fn sample() -> Sample {
    sample_for(None).await
}
pub async fn sample_for(volume: Option<Volume>) -> Sample {
    let (cpu_c, gpu, vm, stats, space) = tokio::join!(
        crate::smc::temperature(),
        gpu_readings(),
        text("/usr/bin/vm_stat", &[]),
        text(
            "/usr/sbin/sysctl",
            &[
                "-i",
                "vm.swapusage",
                "kern.boottime",
                "kern.memorystatus_vm_pressure_level"
            ]
        ),
        tokio::task::spawn_blocking(move || volume_space(volume))
    );
    let boot = field(&stats, "kern.boottime");
    let pressure = field(&stats, "kern.memorystatus_vm_pressure_level");
    let swap = field(&stats, "vm.swapusage");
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
    let space = space.ok().flatten();
    let (gpu, gpu_c) = gpu.unwrap_or_default();
    Sample {
        gpu,
        gpu_c,
        cpu_c,
        ticks: if status == 0 {
            buf.map(u64::from).to_vec()
        } else {
            vec![]
        },
        memory: memory_fields(&vm),
        pressure: pressure.parse().ok(),
        swap: swap_bytes(swap),
        uptime: boot
            .split("sec = ")
            .nth(1)
            .and_then(|s| s.split(',').next())
            .and_then(|s| s.parse().ok())
            .map(|n| crate::now().saturating_sub(n)),
        available: space.map(|v| v.1),
        capacity: space.map(|v| v.0),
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

pub fn verified_mount(
    disks: &[Disk],
    id: &str,
    parent: &str,
    uuid: &str,
) -> Result<std::path::PathBuf> {
    ensure!(uuid.len() == 36 && !parent.is_empty(), "changed");
    let mut matches = disks.iter().filter(|d| d.uuid == uuid);
    let d = matches.next().ok_or_else(|| anyhow::anyhow!("changed"))?;
    ensure!(
        matches.next().is_none()
            && d.id == id
            && d.parent == parent
            && d.format == "EFI"
            && d.mounted,
        "changed"
    );
    let path = std::path::Path::new(&d.mount);
    ensure!(
        path.parent() == Some(std::path::Path::new("/Volumes"))
            && path.is_dir()
            && path.canonicalize()? == path,
        "changed"
    );
    Ok(path.to_owned())
}

fn check_partition(rows: &[Disk], id: &str, parent: &str, uuid: &str, mounted: bool) -> Result<()> {
    ensure!(
        uuid.len() == 36
            && uuid
                .bytes()
                .enumerate()
                .all(|(i, b)| if matches!(i, 8 | 13 | 18 | 23) {
                    b == b'-'
                } else {
                    b.is_ascii_hexdigit()
                }),
        "changed"
    );
    let mut matching = rows
        .iter()
        .filter(|row| row.uuid.eq_ignore_ascii_case(uuid));
    let row = matching.next().ok_or_else(|| anyhow::anyhow!("changed"))?;
    ensure!(
        matching.next().is_none()
            && row.format == "EFI"
            && row.id == id
            && !parent.is_empty()
            && row.parent == parent
            && row.mounted == mounted
            && rows
                .iter()
                .any(|d| d.id == parent && d.parent.is_empty() && d.physical == Some(true)),
        "changed"
    );
    if mounted {
        verified_mount(rows, id, parent, uuid)?;
    }
    Ok(())
}

pub async fn change_mount(id: &str, parent: &str, uuid: &str, mount: bool) -> Result<()> {
    let rows = disks().await?;
    check_partition(&rows, id, parent, uuid, !mount)?;
    let info = Value::from_reader(Cursor::new(
        stdout("/usr/sbin/diskutil", &["info", "-plist", uuid]).await?,
    ))?;
    ensure!(
        string(&info, "DiskUUID") == uuid
            && string(&info, "DeviceIdentifier") == id
            && string(&info, "ParentWholeDisk") == parent
            && string(&info, "Content") == "EFI"
            && string(&info, "MountPoint").is_empty() == mount,
        "changed"
    );
    if !mount {
        ensure!(
            info.as_dictionary()
                .and_then(|d| d.get("WritableVolume"))
                .and_then(Value::as_boolean)
                == Some(false),
            "changed"
        );
    }
    let args: &[&str] = if mount {
        &["mount", "readOnly", uuid]
    } else {
        &["unmount", uuid]
    };
    let (success, _) = command("/usr/sbin/diskutil", args, 30)
        .await
        .map_err(|_| anyhow::anyhow!("mount"))?;
    ensure!(success, "mount");
    Ok(())
}

#[test]
fn only_unique_physical_efi_can_be_mounted() {
    let uuid = "12345678-abcd-abcd-abcd-123456789012";
    let mut disks = vec![
        Disk {
            id: "disk2".into(),
            physical: Some(true),
            ..Default::default()
        },
        Disk {
            id: "disk2s1".into(),
            parent: "disk2".into(),
            format: "EFI".into(),
            uuid: uuid.into(),
            ..Default::default()
        },
    ];
    let valid = |d: &[Disk]| check_partition(d, "disk2s1", "disk2", uuid, false).is_ok();
    assert!(valid(&disks));
    assert!(!valid(&[]));
    assert!(!valid(&disks[1..]));
    disks.push(Disk {
        uuid: uuid.into(),
        ..Default::default()
    });
    assert!(!valid(&disks));
    disks.pop();
    disks[1].mounted = true;
    assert!(!valid(&disks));
    disks[1].mounted = false;
    disks[1].format = "Apple_APFS".into();
    assert!(!valid(&disks));
}

#[test]
fn independent_gpu_sensors() {
    let v = serde_json::json!([{"PerformanceStatistics":{"Device Utilization %":0,"Temperature(C)":65}},{"PerformanceStatistics":{"Temperature(C)":255,"Device Utilization %":101}}]);
    let devices = plist::to_value(&v).unwrap();
    assert_eq!(gpu_stats(&devices), Some((Some(0), Some(65))));
    assert_eq!(gpu_stats(&Value::Array(vec![])), Some((None, None)));
    assert!(
        Volume::from_disk(&Disk {
            mounted: true,
            format: "EFI".into(),
            mount: "/Volumes/EFI".into(),
            ..Default::default()
        })
        .is_none()
    );
    let root = stat(c"/").unwrap();
    assert!(!matches_mount(&root, "disk999s1", c"/Volumes/Absent"));
}
