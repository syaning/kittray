use crate::*;
use image::{DynamicImage, ImageFormat, ImageReader, Rgba, RgbaImage};
use qrcode::{render::svg, EcLevel, QrCode};
use std::io::Cursor;

fn image_input(r: &Request) -> Result<DynamicImage> {
    let bytes = r.bytes()?;
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);
    Ok(reader.decode()?)
}
fn export(image: &DynamicImage, r: &Request) -> Result<Output> {
    let fmt = r.s("format", "png");
    let mut bytes = Cursor::new(vec![]);
    match fmt {
        "jpeg" => {
            let quality = r.n("quality", 85);
            if !(1..=100).contains(&quality) {
                bail!("JPEG quality must be 1–100")
            }
            let rgb = image.to_rgba8();
            let bg = if r.s("background", "white") == "black" {
                0
            } else {
                255
            };
            let mut out = image::RgbImage::new(rgb.width(), rgb.height());
            for (x, y, p) in rgb.enumerate_pixels() {
                let a = p[3] as u16;
                out.put_pixel(
                    x,
                    y,
                    image::Rgb([
                        ((p[0] as u16 * a + bg * (255 - a)) / 255) as u8,
                        ((p[1] as u16 * a + bg * (255 - a)) / 255) as u8,
                        ((p[2] as u16 * a + bg * (255 - a)) / 255) as u8,
                    ]),
                );
            }
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut bytes, quality as u8)
                .encode_image(&DynamicImage::ImageRgb8(out))?;
        }
        "png" => image.write_to(&mut bytes, ImageFormat::Png)?,
        "webp" => image.write_to(&mut bytes, ImageFormat::WebP)?,
        "bmp" => image.write_to(&mut bytes, ImageFormat::Bmp)?,
        _ => bail!("Export supports png / jpeg / webp / bmp"),
    }
    let mime = match fmt {
        "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        _ => "image/png",
    };
    let mut o = Output::binary(bytes.get_ref(), mime, &format!("kittray.{fmt}"));
    o.data = Some(
        json!({"width":image.width(),"height":image.height(),"outputBytes":bytes.get_ref().len(),"inputBytes":r.bytes()?.len(),"format":fmt,"webpEncoding":"lossless"}),
    );
    Ok(o)
}
pub fn run(r: &Request) -> Result<Output> {
    match r.tool.as_str() {
        "qr" => {
            let input = if op(r, "text") == "wifi" {
                let escape = |s: &str| {
                    s.replace('\\', "\\\\")
                        .replace(';', "\\;")
                        .replace(',', "\\,")
                        .replace(':', "\\:")
                        .replace('"', "\\\"")
                };
                format!(
                    "WIFI:T:{};S:{};P:{};H:{};;",
                    r.s("security", "WPA"),
                    escape(&r.input),
                    escape(&r.secondary),
                    r.b("hidden", false)
                )
            } else if op(r, "text") == "text" {
                r.input.clone()
            } else {
                return Err(unsupported(r));
            };
            if input.len() > 7000 {
                bail!("QR input is too long")
            }
            let level = match r.s("level", "M") {
                "L" => EcLevel::L,
                "M" => EcLevel::M,
                "Q" => EcLevel::Q,
                "H" => EcLevel::H,
                _ => bail!("Error correction level must be L/M/Q/H"),
            };
            let code = QrCode::with_error_correction_level(input.as_bytes(), level)?;
            let scale = r.n("scale", 8);
            if !(1..=20).contains(&scale) {
                bail!("Module scale must be 1–20")
            }
            if r.s("format", "svg") == "svg" {
                let svg = code
                    .render::<svg::Color>()
                    .module_dimensions(scale as u32, scale as u32)
                    .quiet_zone(true)
                    .build();
                Ok(Output::binary(
                    svg.as_bytes(),
                    "image/svg+xml",
                    "qrcode.svg",
                ))
            } else if r.s("format", "svg") == "png" {
                let img = code
                    .render::<image::Luma<u8>>()
                    .module_dimensions(scale as u32, scale as u32)
                    .quiet_zone(true)
                    .build();
                let mut bytes = Cursor::new(vec![]);
                DynamicImage::ImageLuma8(img).write_to(&mut bytes, ImageFormat::Png)?;
                Ok(Output::binary(bytes.get_ref(), "image/png", "qrcode.png"))
            } else {
                bail!("QR export supports svg / png")
            }
        }
        "qr-read" => {
            let img = image_input(r)?.to_luma8();
            let mut prepared = rqrr::PreparedImage::prepare(img);
            let grids = prepared.detect_grids();
            let decoded = grids
                .into_iter()
                .filter_map(|g| g.decode().ok().map(|(_, text)| text))
                .collect::<Vec<_>>();
            if decoded.is_empty() {
                bail!("No decodable QR code found; check image clarity and borders")
            };
            Ok(Output::json(
                json!({"count":decoded.len(),"results":decoded}),
            ))
        }
        "barcode" => {
            if r.input.len() > 128 {
                bail!("Barcode content must not exceed 128 bytes")
            }
            let typ = r.s("type", "code128");
            let bits = match typ {
                "code128" => {
                    barcoders::sym::code128::Code128::new(format!("Ɓ{}", r.input))?.encode()
                }
                "ean13" => barcoders::sym::ean13::EAN13::new(&r.input)?.encode(),
                "code39" => barcoders::sym::code39::Code39::new(&r.input)?.encode(),
                _ => bail!("Supported barcodes: Code128 B, EAN13, Code39"),
            };
            let height = r.n("height", 100);
            let scale = r.n("scale", 2);
            if !(20..=1000).contains(&height) || !(1..=8).contains(&scale) {
                bail!("Barcode height must be 20–1000 and scale 1–8")
            }
            if r.s("format", "svg") == "svg" {
                let mut svg=format!("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {} {}'><rect width='100%' height='100%' fill='white'/>",bits.len()+20,height);
                for (i, v) in bits.iter().enumerate() {
                    if *v == 1 {
                        svg.push_str(&format!(
                            "<rect x='{}' y='0' width='1' height='{height}' fill='black'/>",
                            i + 10
                        ))
                    }
                }
                svg.push_str("</svg>");
                Ok(Output::binary(
                    svg.as_bytes(),
                    "image/svg+xml",
                    "barcode.svg",
                ))
            } else if r.s("format", "svg") == "png" {
                let mut img = RgbaImage::from_pixel(
                    (bits.len() as u32 + 20) * scale as u32,
                    height as u32,
                    Rgba([255, 255, 255, 255]),
                );
                for (i, v) in bits.iter().enumerate() {
                    if *v == 1 {
                        for x in ((i + 10) as u32 * scale as u32)..((i + 11) as u32 * scale as u32)
                        {
                            for y in 0..height as u32 {
                                img.put_pixel(x, y, Rgba([0, 0, 0, 255]));
                            }
                        }
                    }
                }
                let mut out = Cursor::new(vec![]);
                DynamicImage::ImageRgba8(img).write_to(&mut out, ImageFormat::Png)?;
                Ok(Output::binary(out.get_ref(), "image/png", "barcode.png"))
            } else {
                bail!("Barcode export supports svg / png")
            }
        }
        "image-resize" => {
            let mut img = image_input(r)?;
            match op(r, "resize") {
                "info" => {
                    return Ok(Output::json(
                        json!({"width":img.width(),"height":img.height(),"color":format!("{:?}",img.color()),"bytes":r.bytes()?.len()}),
                    ))
                }
                "resize" => {
                    let w = r.n("width", img.width() as i64);
                    let h = r.n("height", img.height() as i64);
                    if !(1..=8192).contains(&w) || !(1..=8192).contains(&h) || w * h > 16_000_000 {
                        bail!("Dimensions must be 1–8192 and no more than 16 million pixels")
                    };
                    img = if r.b("keepAspect", true) {
                        img.resize(w as u32, h as u32, image::imageops::FilterType::Lanczos3)
                    } else {
                        img.resize_exact(w as u32, h as u32, image::imageops::FilterType::Lanczos3)
                    }
                }
                "crop" => {
                    let x = r.n("x", 0);
                    let y = r.n("y", 0);
                    let w = r.n("width", img.width() as i64);
                    let h = r.n("height", img.height() as i64);
                    if x < 0
                        || y < 0
                        || w < 1
                        || h < 1
                        || x.checked_add(w).is_none_or(|n| n > img.width() as i64)
                        || y.checked_add(h).is_none_or(|n| n > img.height() as i64)
                    {
                        bail!("Crop region exceeds the image bounds")
                    };
                    img = img.crop_imm(x as u32, y as u32, w as u32, h as u32)
                }
                "rotate" => {
                    img = match r.s("angle", "90") {
                        "90" => img.rotate90(),
                        "180" => img.rotate180(),
                        "270" => img.rotate270(),
                        _ => bail!("Rotation must be 90/180/270"),
                    }
                }
                _ => return Err(unsupported(r)),
            };
            export(&img, r)
        }
        "image-convert" => export(&image_input(r)?, r),
        _ => Err(unsupported(r)),
    }
}
