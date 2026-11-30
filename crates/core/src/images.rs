use crate::*;
use image::{
    metadata::{Cicp, Orientation},
    AnimationDecoder, DynamicImage, ExtendedColorType, ImageDecoder, ImageEncoder, ImageFormat,
    ImageReader, Rgba, RgbaImage,
};
use moxcms::{ColorProfile, DataColorSpace, Layout, TransformOptions};
use std::io::Cursor;

const PIXELS: u64 = 16_000_000;
pub(crate) struct Decoded {
    pub image: DynamicImage,
    format: ImageFormat,
    exif: Option<Vec<u8>>,
    icc: Option<Vec<u8>>,
    animated: bool,
    oriented: bool,
    converted_color: bool,
}

fn animated(bytes: &[u8], format: ImageFormat) -> Result<bool> {
    Ok(match format {
        ImageFormat::Gif => {
            let mut options = gif::DecodeOptions::new();
            options.skip_frame_decoding(true);
            let mut decoder = options.read_info(Cursor::new(bytes))?;
            decoder.next_frame_info()?.is_some() && decoder.next_frame_info()?.is_some()
        }
        ImageFormat::WebP => {
            image::codecs::webp::WebPDecoder::new(Cursor::new(bytes))?.has_animation()
        }
        ImageFormat::Png => image::codecs::png::PngDecoder::new(Cursor::new(bytes))?.is_apng()?,
        _ => false,
    })
}

pub(crate) fn decode(r: &Request) -> Result<Decoded> {
    let bytes = r.bytes()?;
    let mut reader = ImageReader::new(Cursor::new(&bytes)).with_guessed_format()?;
    let format = reader
        .format()
        .ok_or_else(|| anyhow::anyhow!("Unrecognized image format"))?;
    if format == ImageFormat::Jpeg && jpeg_components(&bytes) == Some(4) {
        bail!("Unsupported image color space; use an RGB or grayscale image")
    }
    if ![
        ImageFormat::Png,
        ImageFormat::Jpeg,
        ImageFormat::WebP,
        ImageFormat::Bmp,
        ImageFormat::Gif,
        ImageFormat::Ico,
    ]
    .contains(&format)
    {
        bail!("Supported image inputs are PNG, JPEG, WebP, BMP, GIF, and ICO")
    }
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader.into_decoder()?;
    let (width, height) = decoder.dimensions();
    if u64::from(width) * u64::from(height) > PIXELS {
        bail!("Images must not exceed 16 million pixels or 8192 pixels per side")
    }
    if decoder.color_type().bytes_per_pixel() / decoder.color_type().channel_count() > 1 {
        bail!("High-bit-depth images are not supported; use an 8-bit image")
    }
    let orientation = decoder.orientation()?;
    let mut exif = decoder.exif_metadata()?;
    if let Some(data) = &mut exif {
        let _ = Orientation::remove_from_exif_chunk(data);
    }
    let source_icc = decoder.icc_profile()?;
    if source_icc
        .as_ref()
        .is_some_and(|p| p.len() > 4 * 1024 * 1024)
    {
        bail!("Image color profile exceeds the 4 MiB limit")
    }
    let is_animated = animated(&bytes, format)?;
    if is_animated && r.s("animation", "reject") != "first" {
        bail!("Animated image detected; explicitly choose first-frame extraction")
    }
    let mut img = if is_animated {
        drop(decoder);
        let frame = match format {
            ImageFormat::Gif => {
                let mut decoder = image::codecs::gif::GifDecoder::new(Cursor::new(&bytes))?;
                decoder.set_limits(image_limits())?;
                decoder.into_frames().next().transpose()?
            }
            ImageFormat::WebP => {
                let mut decoder = image::codecs::webp::WebPDecoder::new(Cursor::new(&bytes))?;
                decoder.set_limits(image_limits())?;
                decoder.into_frames().next().transpose()?
            }
            ImageFormat::Png => {
                let mut decoder = image::codecs::png::PngDecoder::new(Cursor::new(&bytes))?;
                decoder.set_limits(image_limits())?;
                decoder.apng()?.into_frames().next().transpose()?
            }
            _ => unreachable!(),
        }
        .ok_or_else(|| anyhow::anyhow!("Animated image contains no decodable frame"))?;
        DynamicImage::ImageRgba8(frame.into_buffer())
    } else {
        DynamicImage::from_decoder(decoder)?
    };
    let mut output_icc = None;
    let mut converted_color = false;
    if let Some(icc) = source_icc {
        let profile = ColorProfile::new_from_slice(&icc)
            .map_err(|_| anyhow::anyhow!("Invalid or unsupported image color profile"))?;
        let srgb = ColorProfile::new_srgb();
        let (layout, source) = match profile.color_space {
            DataColorSpace::Rgb => (Layout::Rgba, img.to_rgba8().into_raw()),
            DataColorSpace::Gray => (Layout::GrayAlpha, img.to_luma_alpha8().into_raw()),
            _ => bail!("Unsupported image color space; use an RGB or grayscale image"),
        };
        let transform = profile
            .create_transform_8bit(layout, &srgb, Layout::Rgba, TransformOptions::default())
            .map_err(|_| anyhow::anyhow!("Invalid or unsupported image color profile"))?;
        let mut output = vec![0; (u64::from(width) * u64::from(height) * 4) as usize];
        transform
            .transform(&source, &mut output)
            .map_err(|_| anyhow::anyhow!("Unable to convert the image color profile to sRGB"))?;
        img = DynamicImage::ImageRgba8(RgbaImage::from_raw(width, height, output).unwrap());
        output_icc = Some(srgb.encode()?);
        converted_color = true;
    } else if img.color_space() != Cicp::SRGB {
        img.apply_color_space(Cicp::SRGB, image::ConvertColorOptions::default())?;
        converted_color = true;
    }
    img.apply_orientation(orientation);
    Ok(Decoded {
        image: img,
        format,
        exif,
        icc: output_icc,
        animated: is_animated,
        oriented: orientation != Orientation::NoTransforms,
        converted_color,
    })
}

fn image_limits() -> image::Limits {
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(128 * 1024 * 1024);
    limits
}

// SOF component count is available before decoding; reject CMYK/YCCK explicitly.
fn jpeg_components(bytes: &[u8]) -> Option<u8> {
    let mut offset = 2;
    while offset + 4 <= bytes.len() {
        if bytes[offset] != 0xff {
            return None;
        }
        while bytes.get(offset) == Some(&0xff) {
            offset += 1;
        }
        let marker = *bytes.get(offset)?;
        offset += 1;
        if marker == 0xda || marker == 0xd9 {
            return None;
        }
        if marker == 0x01 || (0xd0..=0xd8).contains(&marker) {
            continue;
        }
        let length = u16::from_be_bytes([*bytes.get(offset)?, *bytes.get(offset + 1)?]) as usize;
        if length < 2 || offset.checked_add(length)? > bytes.len() {
            return None;
        }
        if (0xc0..=0xcf).contains(&marker) && ![0xc4, 0xc8, 0xcc].contains(&marker) {
            return if length >= 8 {
                bytes.get(offset + 7).copied()
            } else {
                None
            };
        }
        offset += length;
    }
    None
}

fn background(r: &Request) -> Result<Rgba<u8>> {
    let value = r.s("background", "#ffffff");
    let value = match value {
        "white" => "ffffff",
        "black" => "000000",
        value => value.trim_start_matches('#'),
    };
    if value.len() != 6 || !value.bytes().all(|b| b.is_ascii_hexdigit()) {
        bail!("Background must be a six-digit HEX color")
    }
    let data = hex::decode(value)?;
    Ok(Rgba([data[0], data[1], data[2], 255]))
}
fn opaque(img: &DynamicImage, color: Rgba<u8>) -> image::RgbImage {
    let mut output = image::RgbImage::new(img.width(), img.height());
    for (x, y, p) in img.to_rgba8().enumerate_pixels() {
        let alpha = p[3] as u32;
        output.put_pixel(
            x,
            y,
            image::Rgb(std::array::from_fn(|i| {
                ((p[i] as u32 * alpha + color[i] as u32 * (255 - alpha) + 127) / 255) as u8
            })),
        );
    }
    output
}
fn metadata<E: ImageEncoder>(encoder: &mut E, d: &Decoded, preserve: bool) -> Result<()> {
    if let Some(icc) = &d.icc {
        encoder.set_icc_profile(icc.clone())?;
    }
    if preserve {
        if let Some(exif) = &d.exif {
            encoder.set_exif_metadata(exif.clone())?;
        }
    }
    Ok(())
}
fn resize(img: DynamicImage, r: &Request) -> Result<DynamicImage> {
    let w = r.n("width", 0);
    let h = r.n("height", 0);
    if w == 0 && h == 0 {
        return Ok(img);
    }
    if !(0..=8192).contains(&w) || !(0..=8192).contains(&h) {
        bail!("Image resize dimensions must be 0–8192; zero keeps the original size")
    }
    let (w, h) = (
        if w == 0 {
            ((img.width() as u64 * h as u64) / img.height() as u64).max(1) as u32
        } else {
            w as u32
        },
        if h == 0 {
            ((img.height() as u64 * w as u64) / img.width() as u64).max(1) as u32
        } else {
            h as u32
        },
    );
    if w > 8192 || h > 8192 || u64::from(w) * u64::from(h) > PIXELS {
        bail!("Images must not exceed 16 million pixels or 8192 pixels per side")
    }
    Ok(if r.b("keepAspect", true) {
        img.resize(w, h, image::imageops::FilterType::Lanczos3)
    } else {
        img.resize_exact(w, h, image::imageops::FilterType::Lanczos3)
    })
}

pub(crate) fn run(r: &Request) -> Result<Output> {
    let expected = match r.tool.as_str() {
        "image-compress" => "compress",
        "image-icon" => "generate",
        _ => "convert",
    };
    if op(r, expected) != expected {
        return Err(unsupported(r));
    }
    let mut d = decode(r)?;
    let original = (d.image.width(), d.image.height());
    // Move the decoded buffer while retaining its small metadata for encoding.
    let img = std::mem::replace(&mut d.image, DynamicImage::new_rgba8(1, 1));
    let img = resize(img, r)?;
    let fmt = if r.tool == "image-icon" {
        "ico"
    } else {
        r.s("format", "png")
    };
    let fmt = if fmt == "jpg" { "jpeg" } else { fmt };
    let preserve = match r.s("metadata", "strip") {
        "strip" => false,
        "preserve" => true,
        _ => bail!("Metadata mode must be strip or preserve"),
    };
    if preserve && !["png", "jpeg", "webp"].contains(&fmt) {
        bail!("This output format cannot preserve EXIF metadata")
    }
    let mut bytes = Vec::new();
    let mut sizes = vec![];
    match fmt {
        "png" => {
            use image::codecs::png::*;
            let compression = match r.s("compression", "default") {
                "fast" => CompressionType::Fast,
                "default" => CompressionType::Default,
                "best" => CompressionType::Best,
                _ => bail!("PNG compression must be fast, default, or best"),
            };
            let mut encoder =
                PngEncoder::new_with_quality(&mut bytes, compression, FilterType::Adaptive);
            metadata(&mut encoder, &d, preserve)?;
            encoder.write_image(
                img.to_rgba8().as_raw(),
                img.width(),
                img.height(),
                ExtendedColorType::Rgba8,
            )?;
        }
        "jpeg" => {
            let quality = r.n("quality", 85);
            if !(1..=100).contains(&quality) {
                bail!("JPEG quality must be 1–100")
            }
            let mut encoder =
                image::codecs::jpeg::JpegEncoder::new_with_quality(&mut bytes, quality as u8);
            metadata(&mut encoder, &d, preserve)?;
            encoder.encode_image(&DynamicImage::ImageRgb8(opaque(&img, background(r)?)))?;
        }
        "webp" => {
            let mut encoder = image::codecs::webp::WebPEncoder::new_lossless(&mut bytes);
            metadata(&mut encoder, &d, preserve)?;
            encoder.write_image(
                img.to_rgba8().as_raw(),
                img.width(),
                img.height(),
                ExtendedColorType::Rgba8,
            )?;
        }
        "bmp" => {
            let output = opaque(&img, background(r)?);
            image::codecs::bmp::BmpEncoder::new(&mut bytes).write_image(
                output.as_raw(),
                output.width(),
                output.height(),
                ExtendedColorType::Rgb8,
            )?;
        }
        "ico" => {
            use image::codecs::ico::{IcoEncoder, IcoFrame};
            for part in r.s("sizes", "16,32,48,64,128,256").split(',') {
                let size: u32 = part.trim().parse().map_err(|_| {
                    anyhow::anyhow!("ICO sizes must be selected from 16, 32, 48, 64, 128, 256")
                })?;
                if ![16, 32, 48, 64, 128, 256].contains(&size) {
                    bail!("ICO sizes must be selected from 16, 32, 48, 64, 128, 256")
                }
                if !sizes.contains(&size) {
                    sizes.push(size);
                }
            }
            sizes.sort_unstable();
            let mut frames = Vec::new();
            for &size in &sizes {
                let scaled = match r.s("fit", "contain") {
                    "cover" => img
                        .resize_to_fill(size, size, image::imageops::FilterType::Lanczos3)
                        .to_rgba8(),
                    "contain" => img
                        .resize(size, size, image::imageops::FilterType::Lanczos3)
                        .to_rgba8(),
                    _ => bail!("Icon fit must be contain or cover"),
                };
                let mut square = RgbaImage::from_pixel(
                    size,
                    size,
                    if r.b("transparent", true) {
                        Rgba([0, 0, 0, 0])
                    } else {
                        background(r)?
                    },
                );
                image::imageops::overlay(
                    &mut square,
                    &scaled,
                    ((size - scaled.width()) / 2).into(),
                    ((size - scaled.height()) / 2).into(),
                );
                frames.push(IcoFrame::as_png(
                    square.as_raw(),
                    size,
                    size,
                    ExtendedColorType::Rgba8,
                )?);
            }
            IcoEncoder::new(&mut bytes).encode_images(&frames)?;
        }
        _ => bail!("Export supports png / jpeg / webp / bmp / ico"),
    }
    if bytes.len() > 20 * 1024 * 1024 {
        bail!("Output exceeds the 20 MiB limit")
    }
    let mime = match fmt {
        "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        _ => "image/png",
    };
    let mut output = Output::binary(
        &bytes,
        mime,
        &format!("kittray.{}", if fmt == "jpeg" { "jpg" } else { fmt }),
    );
    output.data = Some(
        json!({"width":if fmt=="ico"{*sizes.last().unwrap()}else{img.width()},"height":if fmt=="ico"{*sizes.last().unwrap()}else{img.height()},"sourceWidth":original.0,"sourceHeight":original.1,"sourceFormat":format!("{:?}",d.format).to_lowercase(),"format":fmt,"inputBytes":r.bytes()?.len(),"outputBytes":bytes.len(),"sizes":sizes,"firstFrameOnly":d.animated,"orientationApplied":d.oriented,"colorConverted":d.converted_color,"metadata":if preserve{"preserve"}else{"strip"},"webpEncoding":"lossless"}),
    );
    Ok(output)
}

pub(crate) fn warnings(r: &Request, o: &Output) -> Vec<String> {
    let mut messages = vec![];
    if o.data.as_ref().is_some_and(|d| d["firstFrameOnly"] == true) {
        messages.push("Only the first animation frame was exported");
    }
    if o.data
        .as_ref()
        .is_some_and(|d| d["outputBytes"].as_u64() > d["inputBytes"].as_u64())
    {
        messages.push("The output is larger than the original image");
    }
    messages
        .into_iter()
        .map(|s| i18n::message(&r.locale, s))
        .collect()
}
