//! Small ZIP32 writer using stored entries: image formats are already compressed.
use anyhow::{bail, Result};
use std::collections::HashSet;
pub fn store_zip(entries: Vec<(String, Vec<u8>)>) -> Result<Vec<u8>> {
    if entries.len() > 101 {
        bail!("An image batch accepts at most 100 files")
    }
    let mut output = Vec::new();
    let mut directory = Vec::new();
    let mut names = HashSet::new();
    let count = entries.len() as u16;
    for (name, bytes) in entries {
        if name.is_empty()
            || name.contains(['/', '\\'])
            || name == "."
            || name == ".."
            || name.len() > 65535
            || !names.insert(name.clone())
        {
            bail!("Invalid or duplicate archive entry name")
        }
        if output.len() + bytes.len() > 128 * 1024 * 1024 {
            bail!("Image batch output exceeds the 128 MiB limit")
        }
        let crc = crc::Crc::<u32>::new(&crc::CRC_32_ISO_HDLC).checksum(&bytes);
        let offset = output.len() as u32;
        let length = bytes.len() as u32;
        output.extend(0x04034b50u32.to_le_bytes());
        for n in [20u16, 0x800, 0, 0, 33] {
            output.extend(n.to_le_bytes());
        }
        for n in [crc, length, length] {
            output.extend(n.to_le_bytes());
        }
        output.extend((name.len() as u16).to_le_bytes());
        output.extend(0u16.to_le_bytes());
        output.extend(name.as_bytes());
        output.extend(bytes);
        directory.extend(0x02014b50u32.to_le_bytes());
        for n in [20u16, 20, 0x800, 0, 0, 33] {
            directory.extend(n.to_le_bytes());
        }
        for n in [crc, length, length] {
            directory.extend(n.to_le_bytes());
        }
        for n in [name.len() as u16, 0, 0, 0, 0] {
            directory.extend(n.to_le_bytes());
        }
        directory.extend(0u32.to_le_bytes());
        directory.extend(offset.to_le_bytes());
        directory.extend(name.as_bytes());
    }
    let offset = output.len() as u32;
    let size = directory.len() as u32;
    output.extend(directory);
    output.extend(0x06054b50u32.to_le_bytes());
    for n in [0u16, 0, count, count] {
        output.extend(n.to_le_bytes());
    }
    output.extend(size.to_le_bytes());
    output.extend(offset.to_le_bytes());
    output.extend(0u16.to_le_bytes());
    Ok(output)
}
