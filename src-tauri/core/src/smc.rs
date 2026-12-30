// AppleSMC user client, selector 2. Only TC0D metadata and data reads are exposed.
use std::{
    ffi::{c_char, c_void},
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

#[link(name = "IOKit", kind = "framework")]
unsafe extern "C" {
    fn IOServiceMatching(name: *const c_char) -> *mut c_void;
    fn IOServiceGetMatchingService(port: u32, matching: *mut c_void) -> u32;
    fn IOServiceOpen(service: u32, task: u32, kind: u32, connection: *mut u32) -> i32;
    fn IOObjectRelease(service: u32) -> i32;
    fn IOServiceClose(connection: u32) -> i32;
    fn IOConnectCallStructMethod(
        connection: u32,
        selector: u32,
        input: *const Frame,
        input_size: usize,
        output: *mut Frame,
        output_size: *mut usize,
    ) -> i32;
    static mach_task_self_: u32;
}

// All reserved bytes are initialized, including alignment gaps in the native ABI.
#[repr(C)]
#[derive(Default)]
struct Frame {
    key: u32,
    reserved: [u8; 24],
    size: u32,
    format: u32,
    attributes: [u8; 4],
    result: u8,
    status: u8,
    command: u8,
    padding: [u8; 5],
    bytes: [u8; 32],
}
const _: () = assert!(size_of::<Frame>() == 80);
struct Client(u32);
impl Drop for Client {
    fn drop(&mut self) {
        // The successful open transferred one connection to this object.
        unsafe {
            IOServiceClose(self.0);
        }
    }
}
impl Client {
    fn open() -> Option<Self> {
        // Matching consumes the dictionary. The connection retains its own service reference.
        unsafe {
            let query = IOServiceMatching(c"AppleSMC".as_ptr());
            if query.is_null() {
                return None;
            }
            let service = IOServiceGetMatchingService(0, query);
            if service == 0 {
                return None;
            }
            let mut connection = 0;
            let status = IOServiceOpen(service, mach_task_self_, 0, &mut connection);
            IOObjectRelease(service);
            if status != 0 || connection == 0 {
                return None;
            }
            Some(Self(connection))
        }
    }
    fn read(&self, metadata: bool) -> Option<Frame> {
        let input = Frame {
            key: u32::from_be_bytes(*b"TC0D"),
            command: if metadata { 9 } else { 5 },
            size: if metadata { 0 } else { 2 },
            ..Default::default()
        };
        let mut output = Frame::default();
        let mut len = size_of::<Frame>();
        // The method is synchronous. Both buffers remain valid for the entire call.
        let code = unsafe {
            IOConnectCallStructMethod(self.0, 2, &input, size_of::<Frame>(), &mut output, &mut len)
        };
        (code == 0 && len == size_of::<Frame>() && output.result == 0 && output.status == 0)
            .then_some(output)
    }
}
fn decode(raw: [u8; 2]) -> Option<i16> {
    let fixed = i16::from_be_bytes(raw);
    (256..=125 * 256)
        .contains(&fixed)
        .then(|| ((i32::from(fixed) + 128) / 256) as i16)
}
fn package() -> Option<i16> {
    let client = Client::open()?;
    let info = client.read(true)?;
    if info.size != 2 || info.format != u32::from_be_bytes(*b"sp78") {
        return None;
    }
    let value = client.read(false)?;
    decode([value.bytes[0], value.bytes[1]])
}
pub async fn temperature() -> Option<i16> {
    // A timed-out driver call cannot be cancelled. Bound outstanding work to one.
    static BUSY: AtomicBool = AtomicBool::new(false);
    if BUSY.swap(true, Ordering::Acquire) {
        return None;
    }
    struct Guard;
    impl Drop for Guard {
        fn drop(&mut self) {
            BUSY.store(false, Ordering::Release)
        }
    }
    let guard = Guard;
    let task = tokio::task::spawn_blocking(move || {
        let _guard = guard;
        package()
    });
    tokio::time::timeout(Duration::from_millis(500), task)
        .await
        .ok()?
        .ok()?
}
#[test]
fn signed_fixed_point_and_missing_values() {
    assert_eq!(decode([42, 127]), Some(42));
    assert_eq!(decode([42, 128]), Some(43));
    assert_eq!(decode([125, 0]), Some(125));
    for raw in [[0, 0], [0, 255], [125, 1], [127, 255], [255, 0]] {
        assert_eq!(decode(raw), None)
    }
}
#[tokio::test]
#[ignore = "requires a readable AppleSMC TC0D sp78 sensor"]
async fn native_package_sensor() {
    for _ in 0..3 {
        let value = temperature().await.expect("TC0D missing");
        assert!((1..=125).contains(&value));
        println!("TC0D {value} °C");
    }
}
