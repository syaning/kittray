//! Regenerate tests/fixtures/images.json with the locked image codecs.
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{DynamicImage, ImageEncoder, ImageFormat, Rgba, RgbaImage};
use serde_json::json;
use std::io::Cursor;
fn main() {
    let source = RgbaImage::from_fn(24, 12, |x, y| {
        Rgba([
            if x < 12 { 240 } else { 20 },
            if y < 6 { 40 } else { 190 },
            120,
            if x < 6 { 0 } else { 255 },
        ])
    });
    let mut png = Cursor::new(vec![]);
    DynamicImage::ImageRgba8(source.clone())
        .write_to(&mut png, ImageFormat::Png)
        .unwrap();
    let mut jpg = Cursor::new(vec![]);
    DynamicImage::ImageRgba8(source.clone())
        .write_to(&mut jpg, ImageFormat::Jpeg)
        .unwrap();
    let tiff = vec![
        b'I', b'I', 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
    ];
    let mut exif = b"Exif\0\0".to_vec();
    exif.extend(tiff);
    let mut oriented = vec![0xff, 0xd8, 0xff, 0xe1];
    oriented.extend(((exif.len() + 2) as u16).to_be_bytes());
    oriented.extend(exif);
    oriented.extend(&jpg.into_inner()[2..]);
    let mut gif = vec![];
    {
        let mut encoder = image::codecs::gif::GifEncoder::new(&mut gif);
        encoder
            .encode_frame(image::Frame::new(RgbaImage::from_pixel(
                8,
                8,
                Rgba([255, 0, 0, 255]),
            )))
            .unwrap();
        encoder
            .encode_frame(image::Frame::new(RgbaImage::from_pixel(
                8,
                8,
                Rgba([0, 0, 255, 255]),
            )))
            .unwrap();
    }
    let mut p3 = vec![];
    let mut encoder = image::codecs::png::PngEncoder::new(&mut p3);
    encoder
        .set_icc_profile(moxcms::ColorProfile::new_display_p3().encode().unwrap())
        .unwrap();
    encoder
        .write_image(source.as_raw(), 24, 12, image::ExtendedColorType::Rgba8)
        .unwrap();
    let mut deep = Cursor::new(vec![]);
    DynamicImage::ImageLuma16(image::ImageBuffer::from_pixel(
        2,
        2,
        image::Luma([64000u16]),
    ))
    .write_to(&mut deep, ImageFormat::Png)
    .unwrap();
    println!("{}",serde_json::to_string_pretty(&json!({"transparentPng":STANDARD.encode(png.into_inner()),"orientedJpeg":STANDARD.encode(oriented),"animatedGif":STANDARD.encode(gif),"displayP3Png":STANDARD.encode(p3),"deepPng":STANDARD.encode(deep.into_inner())})).unwrap());
}
