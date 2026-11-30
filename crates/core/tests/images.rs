use base64::{engine::general_purpose::STANDARD, Engine};
use image::{DynamicImage, GenericImageView, ImageEncoder, ImageFormat, Rgba, RgbaImage};
use kittray_core::{execute, Request};
use serde_json::{json, Value};
use std::io::Cursor;

fn png() -> Vec<u8> {
    let img = RgbaImage::from_fn(8, 4, |x, _| {
        if x < 4 {
            Rgba([255, 0, 0, 0])
        } else {
            Rgba([0, 100, 200, 255])
        }
    });
    let mut bytes = Cursor::new(vec![]);
    DynamicImage::ImageRgba8(img)
        .write_to(&mut bytes, ImageFormat::Png)
        .unwrap();
    bytes.into_inner()
}
fn call(tool: &str, bytes: &[u8], options: Value) -> kittray_core::Response {
    let request: Request = serde_json::from_value(
        json!({"tool":tool,"bytes":STANDARD.encode(bytes),"options":options}),
    )
    .unwrap();
    execute(request)
}
fn output(response: kittray_core::Response) -> Vec<u8> {
    assert!(response.ok, "{:?}", response.error);
    STANDARD
        .decode(response.output.unwrap().binary.unwrap())
        .unwrap()
}
fn oriented_jpeg(orientation: u8) -> Vec<u8> {
    let source = DynamicImage::ImageRgba8(RgbaImage::from_pixel(8, 4, Rgba([80, 120, 180, 255])));
    let mut bytes = Cursor::new(vec![]);
    source.write_to(&mut bytes, ImageFormat::Jpeg).unwrap();
    let tiff = vec![
        b'I',
        b'I',
        42,
        0,
        8,
        0,
        0,
        0,
        1,
        0,
        0x12,
        0x01,
        3,
        0,
        1,
        0,
        0,
        0,
        orientation,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
    ];
    let mut app = b"Exif\0\0".to_vec();
    app.extend(tiff);
    let mut jpeg = vec![0xff, 0xd8, 0xff, 0xe1];
    jpeg.extend(((app.len() + 2) as u16).to_be_bytes());
    jpeg.extend(app);
    jpeg.extend(&bytes.into_inner()[2..]);
    jpeg
}
#[test]
fn output_formats_alpha_and_resize_are_real_encodings() {
    for (format, expected) in [
        ("png", ImageFormat::Png),
        ("webp", ImageFormat::WebP),
        ("bmp", ImageFormat::Bmp),
        ("jpeg", ImageFormat::Jpeg),
        ("jpg", ImageFormat::Jpeg),
    ] {
        let bytes = output(call(
            "image-convert",
            &png(),
            json!({"format":format,"background":"#12ab34","quality":100}),
        ));
        assert_eq!(image::guess_format(&bytes).unwrap(), expected);
        let image = image::load_from_memory(&bytes).unwrap().to_rgba8();
        assert_eq!(image.dimensions(), (8, 4));
        if ["png", "webp"].contains(&format) {
            assert_eq!(image.get_pixel(0, 0)[3], 0);
        } else {
            let pixel = image.get_pixel(0, 0);
            assert!(pixel[1] > 140, "{:?}", pixel);
            assert_eq!(pixel[3], 255);
        }
    }
    let resized = output(call(
        "image-compress",
        &png(),
        json!({"format":"png","width":4,"height":4,"keepAspect":true,"compression":"best"}),
    ));
    assert_eq!(
        image::load_from_memory(&resized).unwrap().dimensions(),
        (4, 2)
    );
    let stretched = output(call(
        "image-convert",
        &png(),
        json!({"format":"png","width":4,"height":4,"keepAspect":false}),
    ));
    assert_eq!(
        image::load_from_memory(&stretched).unwrap().dimensions(),
        (4, 4)
    );
}
#[test]
fn every_exif_orientation_is_applied_and_does_not_rotate_twice() {
    use image::ImageDecoder;
    for orientation in 1..=8 {
        let bytes = output(call(
            "image-convert",
            &oriented_jpeg(orientation),
            json!({"format":"png","metadata":"preserve"}),
        ));
        let image = image::load_from_memory(&bytes).unwrap();
        assert_eq!(
            image.dimensions(),
            if orientation >= 5 { (4, 8) } else { (8, 4) }
        );
        let mut decoder = image::codecs::png::PngDecoder::new(Cursor::new(&bytes)).unwrap();
        assert_eq!(
            decoder.orientation().unwrap(),
            image::metadata::Orientation::NoTransforms
        );
        let second = output(call("image-convert", &bytes, json!({"format":"png"})));
        assert_eq!(
            image::load_from_memory(&second).unwrap().dimensions(),
            image.dimensions()
        );
    }
    let stripped = output(call(
        "image-convert",
        &oriented_jpeg(6),
        json!({"format":"jpeg"}),
    ));
    let mut decoder = image::codecs::jpeg::JpegDecoder::new(Cursor::new(stripped)).unwrap();
    assert!(decoder.exif_metadata().unwrap().is_none());
}
#[test]
fn animations_require_explicit_extraction_and_keep_first_frame() {
    let mut gif = vec![];
    {
        let mut encoder = image::codecs::gif::GifEncoder::new(&mut gif);
        encoder
            .encode_frame(image::Frame::new(RgbaImage::from_pixel(
                4,
                4,
                Rgba([255, 0, 0, 255]),
            )))
            .unwrap();
        encoder
            .encode_frame(image::Frame::new(RgbaImage::from_pixel(
                4,
                4,
                Rgba([0, 0, 255, 255]),
            )))
            .unwrap();
    }
    let rejected = call("image-convert", &gif, json!({}));
    assert!(!rejected.ok);
    assert!(rejected.error.unwrap().message.contains("explicitly"));
    let accepted = call("image-convert", &gif, json!({"animation":"first"}));
    assert!(accepted
        .warnings
        .iter()
        .any(|s| s.contains("first animation frame")));
    let frame = image::load_from_memory(&output(accepted))
        .unwrap()
        .to_rgba8();
    assert_eq!(*frame.get_pixel(0, 0), Rgba([255, 0, 0, 255]));
}
#[test]
fn ico_contains_requested_sizes_and_padding() {
    let bytes = output(call(
        "image-icon",
        &png(),
        json!({"sizes":"256,16,32,16","fit":"contain","transparent":true}),
    ));
    assert_eq!(&bytes[..4], &[0, 0, 1, 0]);
    assert_eq!(u16::from_le_bytes([bytes[4], bytes[5]]), 3);
    for (i, size) in [16u32, 32, 256].iter().enumerate() {
        let entry = 6 + i * 16;
        let offset = u32::from_le_bytes(bytes[entry + 12..entry + 16].try_into().unwrap()) as usize;
        let length = u32::from_le_bytes(bytes[entry + 8..entry + 12].try_into().unwrap()) as usize;
        let image = image::load_from_memory(&bytes[offset..offset + length])
            .unwrap()
            .to_rgba8();
        assert_eq!(image.dimensions(), (*size, *size));
        assert_eq!(image.get_pixel(size / 2, 0)[3], 0);
    }
}
#[test]
fn icc_is_converted_to_srgb_and_invalid_profiles_fail_explicitly() {
    use image::ImageDecoder;
    let source = RgbaImage::from_pixel(2, 2, Rgba([100, 150, 200, 128]));
    let mut bytes = vec![];
    let mut encoder = image::codecs::png::PngEncoder::new(&mut bytes);
    encoder
        .set_icc_profile(moxcms::ColorProfile::new_display_p3().encode().unwrap())
        .unwrap();
    encoder
        .write_image(source.as_raw(), 2, 2, image::ExtendedColorType::Rgba8)
        .unwrap();
    let res = call("image-convert", &bytes, json!({"format":"png"}));
    assert_eq!(
        res.output.as_ref().unwrap().data.as_ref().unwrap()["colorConverted"],
        true
    );
    let out = output(res);
    let converted = image::load_from_memory(&out).unwrap().to_rgba8();
    assert_eq!(converted.get_pixel(0, 0)[3], 128);
    assert_ne!(*converted.get_pixel(0, 0), Rgba([100, 150, 200, 128]));
    let mut decoder = image::codecs::png::PngDecoder::new(Cursor::new(out)).unwrap();
    assert!(decoder.icc_profile().unwrap().is_some());
    let mut bad = vec![];
    let mut encoder = image::codecs::png::PngEncoder::new(&mut bad);
    encoder.set_icc_profile(vec![0; 132]).unwrap();
    encoder
        .write_image(source.as_raw(), 2, 2, image::ExtendedColorType::Rgba8)
        .unwrap();
    assert!(!call("image-convert", &bad, json!({})).ok);
}
#[test]
fn bad_parameters_and_high_bit_depth_do_not_silently_degrade() {
    for options in [
        json!({"format":"heic"}),
        json!({"format":"jpeg","quality":0}),
        json!({"format":"bmp","metadata":"preserve"}),
        json!({"format":"png","compression":"invalid"}),
        json!({"format":"jpeg","background":"red"}),
        json!({"width":99999}),
    ] {
        assert!(!call("image-convert", &png(), options).ok);
    }
    assert!(!call("image-icon", &png(), json!({"sizes":"999"})).ok);
    let mut bytes = Cursor::new(vec![]);
    DynamicImage::ImageLuma16(image::ImageBuffer::from_pixel(
        2,
        2,
        image::Luma([65000u16]),
    ))
    .write_to(&mut bytes, ImageFormat::Png)
    .unwrap();
    assert!(!call("image-convert", &bytes.into_inner(), json!({})).ok);
}
#[test]
fn archive_is_utf8_zip32_and_rejects_path_or_name_conflicts() {
    let bytes = kittray_core::archive::store_zip(vec![
        ("你好.png".into(), png()),
        ("report.json".into(), b"{}".to_vec()),
    ])
    .unwrap();
    assert_eq!(&bytes[..4], b"PK\x03\x04");
    assert_eq!(&bytes[bytes.len() - 22..bytes.len() - 18], b"PK\x05\x06");
    assert!(kittray_core::archive::store_zip(vec![("../x".into(), vec![])]).is_err());
    assert!(
        kittray_core::archive::store_zip(vec![("x".into(), vec![]), ("x".into(), vec![])]).is_err()
    );
}
