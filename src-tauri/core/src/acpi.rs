use serde::Serialize;

#[derive(Serialize)]
pub struct Header {
    pub signature: String,
    pub bytes: usize,
    pub declared: Option<u32>,
    pub revision: Option<u8>,
    pub oem: String,
    pub table: String,
    pub compiler: String,
    pub sum: u8,
    pub valid: bool,
    pub digest: String,
}
pub fn inspect(data: &[u8]) -> Header {
    let field = |start, end| {
        data.get(start..end)
            .map(|b| {
                String::from_utf8_lossy(b)
                    .trim_matches([' ', '\0'])
                    .to_string()
            })
            .unwrap_or_default()
    };
    let declared = data
        .get(4..8)
        .and_then(|b| b.try_into().ok())
        .map(u32::from_le_bytes);
    let sum = data.iter().fold(0u8, |n, b| n.wrapping_add(*b));
    let signature = field(0, 4);
    Header {
        valid: data.len() >= 36
            && declared.map(|n| n as usize) == Some(data.len())
            && sum == 0
            && signature.len() == 4
            && signature.bytes().all(|c| c.is_ascii_graphic()),
        bytes: data.len(),
        signature,
        declared,
        revision: data.get(8).copied(),
        oem: field(10, 16),
        table: field(16, 24),
        compiler: field(28, 32),
        sum,
        digest: crate::hash(data),
    }
}
#[test]
fn header_checks() {
    let mut data = [0u8; 36];
    assert!(!inspect(&data[..7]).valid);
    data[..4].copy_from_slice(b"SSDT");
    data[4] = 36;
    data[9] = 0u8.wrapping_sub(inspect(&data).sum);
    assert!(inspect(&data).valid);
    data[8] = 1;
    assert!(!inspect(&data).valid);
    data[4] = 35;
    assert!(!inspect(&data).valid);
}
