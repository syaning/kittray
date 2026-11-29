use crate::*;
use rust_decimal::{prelude::ToPrimitive, Decimal, MathematicalOps};
use std::str::FromStr;

fn d(s: &str) -> Result<Decimal> {
    Ok(Decimal::from_str(s.trim()).or_else(|_| Decimal::from_scientific(s.trim()))?)
}
fn radix(r: &Request) -> Result<Output> {
    let base = r.n("from", 10);
    if ![2, 8, 10, 16].contains(&base) {
        bail!("Source base must be 2/8/10/16")
    };
    let mut s = r.input.trim().replace('_', "");
    if (base == 16 && s.starts_with("0x"))
        || (base == 2 && s.starts_with("0b"))
        || (base == 8 && s.starts_with("0o"))
    {
        s = s[2..].into();
    }
    let width = r.n("width", 64);
    if !(1..=128).contains(&width) {
        bail!("Bit width must be 1–128")
    };
    let signed = r.b("signed", false);
    let negative = s.starts_with('-');
    let raw = u128::from_str_radix(s.trim_start_matches('-'), base as u32)?;
    let max = if width == 128 {
        u128::MAX
    } else {
        (1u128 << width) - 1
    };
    if raw > max {
        bail!("Input exceeds the selected bit width")
    }
    let mut n = raw;
    if negative {
        if !signed {
            bail!("Negative numbers require signed mode")
        };
        let limit = 1u128 << (width - 1);
        if raw > limit {
            bail!("Negative value exceeds the signed range")
        };
        n = (!raw).wrapping_add(1) & max;
    }
    if signed && base == 10 && !negative && raw > (1u128 << (width - 1)) - 1 {
        bail!("Decimal input exceeds the positive signed range")
    }
    let decimal = if signed && (n & (1u128 << (width - 1))) != 0 {
        format!("-{}", (!n & max).wrapping_add(1))
    } else {
        n.to_string()
    };
    Ok(Output::json(
        json!({"decimal":decimal,"binary":format!("{n:b}"),"octal":format!("{n:o}"),"hex":format!("{n:x}"),"width":width,"signed":signed}),
    ))
}
fn size_factor(s: &str) -> Result<Decimal> {
    let (pow, base) = match s {
        "B" => (0, 1000),
        "kB" => (1, 1000),
        "MB" => (2, 1000),
        "GB" => (3, 1000),
        "TB" => (4, 1000),
        "PB" => (5, 1000),
        "KiB" => (1, 1024),
        "MiB" => (2, 1024),
        "GiB" => (3, 1024),
        "TiB" => (4, 1024),
        "PiB" => (5, 1024),
        _ => bail!("Unknown storage unit"),
    };
    Ok(Decimal::from_i128_with_scale((base as i128).pow(pow), 0))
}
fn units(r: &Request) -> Result<Output> {
    let from = r.s("from", "m");
    let to = r.s("to", "km");
    let x = d(&r.input)?;
    let temperature = ["C", "F", "K"];
    if temperature.contains(&from) && temperature.contains(&to) {
        let c = match from {
            "F" => x
                .checked_sub(Decimal::from(32))
                .and_then(|v| v.checked_mul(Decimal::from(5)))
                .and_then(|v| v.checked_div(Decimal::from(9))),
            "K" => x.checked_sub(d("273.15")?),
            _ => Some(x),
        }
        .ok_or_else(|| anyhow::anyhow!("Temperature is out of range"))?;
        if c < d("-273.15")? {
            bail!("Temperature cannot be below absolute zero")
        };
        let y = match to {
            "F" => c
                .checked_mul(Decimal::from(9))
                .and_then(|v| v.checked_div(Decimal::from(5)))
                .and_then(|v| v.checked_add(Decimal::from(32))),
            "K" => c.checked_add(d("273.15")?),
            _ => Some(c),
        }
        .ok_or_else(|| anyhow::anyhow!("Temperature is out of range"))?;
        return Ok(Output::text(y.normalize().to_string()));
    }
    let units = [
        ("mm", "length", "0.001"),
        ("cm", "length", "0.01"),
        ("m", "length", "1"),
        ("km", "length", "1000"),
        ("in", "length", "0.0254"),
        ("ft", "length", "0.3048"),
        ("yd", "length", "0.9144"),
        ("mi", "length", "1609.344"),
        ("mg", "mass", "0.000001"),
        ("g", "mass", "0.001"),
        ("kg", "mass", "1"),
        ("t", "mass", "1000"),
        ("lb", "mass", "0.45359237"),
        ("oz", "mass", "0.028349523125"),
        ("mm2", "area", "0.000001"),
        ("cm2", "area", "0.0001"),
        ("m2", "area", "1"),
        ("km2", "area", "1000000"),
        ("ha", "area", "10000"),
        ("mL", "volume", "0.001"),
        ("L", "volume", "1"),
        ("m3", "volume", "1000"),
        ("ms", "duration", "0.001"),
        ("s", "duration", "1"),
        ("min", "duration", "60"),
        ("h", "duration", "3600"),
        ("day", "duration", "86400"),
        ("week", "duration", "604800"),
    ];
    let a = units
        .iter()
        .find(|x| x.0 == from)
        .ok_or_else(|| anyhow::anyhow!("Unknown source unit"))?;
    let b = units
        .iter()
        .find(|x| x.0 == to)
        .ok_or_else(|| anyhow::anyhow!("Unknown target unit"))?;
    if a.1 != b.1 {
        bail!("Cannot convert between different physical dimensions")
    };
    let y = x
        .checked_mul(d(a.2)?)
        .and_then(|v| v.checked_div(d(b.2).ok()?))
        .ok_or_else(|| anyhow::anyhow!("Value is out of range"))?;
    Ok(Output::text(y.normalize().to_string()))
}
fn color(r: &Request) -> Result<Output> {
    let s = r.input.trim();
    let (red, green, blue, alpha) = if s.starts_with('#') {
        let h = &s[1..];
        let h = match h.len() {
            3 | 4 => h.chars().flat_map(|c| [c, c]).collect::<String>(),
            6 | 8 => h.into(),
            _ => bail!("HEX color length must be 3/4/6/8"),
        };
        let b = hex::decode(h)?;
        (
            b[0] as f64 / 255.,
            b[1] as f64 / 255.,
            b[2] as f64 / 255.,
            if b.len() == 4 { b[3] as f64 / 255. } else { 1. },
        )
    } else {
        let nums = regex::Regex::new(r"[-+]?(?:\d*\.)?\d+")?
            .find_iter(s)
            .map(|m| m.as_str().parse::<f64>())
            .collect::<std::result::Result<Vec<_>, _>>()?;
        if nums.len() < 3 || nums.len() > 4 {
            bail!("Enter HEX, rgb(r,g,b), or hsl(h,s%,l%)")
        };
        let a = nums.get(3).copied().unwrap_or(1.);
        if s.to_lowercase().starts_with("hsl") {
            let h = nums[0].rem_euclid(360.) / 60.;
            let sat = nums[1] / 100.;
            let l = nums[2] / 100.;
            if !(0. ..=1.).contains(&sat) || !(0. ..=1.).contains(&l) {
                bail!("HSL percentages must be 0–100")
            };
            let c = (1. - (2. * l - 1.).abs()) * sat;
            let x = c * (1. - (h % 2. - 1.).abs());
            let m = l - c / 2.;
            let (rr, gg, bb) = match h as u8 {
                0 => (c, x, 0.),
                1 => (x, c, 0.),
                2 => (0., c, x),
                3 => (0., x, c),
                4 => (x, 0., c),
                _ => (c, 0., x),
            };
            (rr + m, gg + m, bb + m, a)
        } else if s.to_lowercase().starts_with("rgb") {
            if s.contains('%') {
                bail!("RGB requires values from 0–255; use HSL for percentages")
            };
            if nums[..3].iter().any(|n| !(0. ..=255.).contains(n)) {
                bail!("RGB values must be 0–255")
            };
            (nums[0] / 255., nums[1] / 255., nums[2] / 255., a)
        } else {
            bail!("Unrecognized color format")
        }
    };
    if !(0. ..=1.).contains(&alpha) {
        bail!("Alpha must be 0–1")
    };
    let max = red.max(green).max(blue);
    let min = red.min(green).min(blue);
    let delta = max - min;
    let l = (max + min) / 2.;
    let sat = if delta == 0. {
        0.
    } else {
        delta / (1. - (2. * l - 1.).abs())
    };
    let hue = if delta == 0. {
        0.
    } else if max == red {
        60. * ((green - blue) / delta).rem_euclid(6.)
    } else if max == green {
        60. * ((blue - red) / delta + 2.)
    } else {
        60. * ((red - green) / delta + 4.)
    };
    let rr = (red * 255.).round() as u8;
    let gg = (green * 255.).round() as u8;
    let bb = (blue * 255.).round() as u8;
    let value = json!({"hex":format!("#{rr:02x}{gg:02x}{bb:02x}"),"hexAlpha":format!("#{rr:02x}{gg:02x}{bb:02x}{:02x}",(alpha*255.).round() as u8),"rgb":format!("rgb({rr}, {gg}, {bb})"),"rgba":format!("rgba({rr}, {gg}, {bb}, {alpha:.3})"),"hsl":format!("hsl({hue:.2}, {:.2}%, {:.2}%)",sat*100.,l*100.),"alpha":alpha});
    let mut output = Output::json(value);
    output.html=Some(format!("<div style='height:130px;border-radius:12px;margin-bottom:20px;background:rgba({rr},{gg},{bb},{alpha})'></div><pre>{}</pre>",esc(&output.text)));
    Ok(output)
}
struct Parser<'a> {
    s: &'a [u8],
    i: usize,
    depth: usize,
}
impl Parser<'_> {
    fn ws(&mut self) {
        while self.i < self.s.len() && self.s[self.i].is_ascii_whitespace() {
            self.i += 1
        }
    }
    fn expr(&mut self, min: u8) -> Result<Decimal> {
        self.depth += 1;
        if self.depth > 64 {
            bail!("Expression nesting is too deep")
        };
        self.ws();
        let mut lhs = if self.i >= self.s.len() {
            bail!("Incomplete expression")
        } else if self.s[self.i] == b'-' || self.s[self.i] == b'+' {
            let sign = self.s[self.i];
            self.i += 1;
            let v = self.expr(3)?;
            if sign == b'-' {
                -v
            } else {
                v
            }
        } else if self.s[self.i] == b'(' {
            self.i += 1;
            let v = self.expr(0)?;
            self.ws();
            if self.s.get(self.i) != Some(&b')') {
                bail!("Missing closing parenthesis")
            };
            self.i += 1;
            v
        } else if self.s[self.i].is_ascii_alphabetic() {
            let start = self.i;
            while self.s.get(self.i).is_some_and(|c| c.is_ascii_alphabetic()) {
                self.i += 1
            }
            let name = std::str::from_utf8(&self.s[start..self.i])?;
            self.ws();
            if self.s.get(self.i) != Some(&b'(') {
                bail!("A function must be followed by parentheses")
            };
            self.i += 1;
            let a = self.expr(0)?;
            self.ws();
            let b = if self.s.get(self.i) == Some(&b',') {
                self.i += 1;
                Some(self.expr(0)?)
            } else {
                None
            };
            self.ws();
            if self.s.get(self.i) != Some(&b')') {
                bail!("Missing closing parenthesis after function arguments")
            };
            self.i += 1;
            match (name, b) {
                ("abs", None) => a.abs(),
                ("sqrt", None) => a.sqrt().ok_or_else(|| {
                    anyhow::anyhow!("Cannot take the square root of a negative value")
                })?,
                ("floor", None) => a.floor(),
                ("ceil", None) => a.ceil(),
                ("round", None) => a.round(),
                ("min", Some(b)) => a.min(b),
                ("max", Some(b)) => a.max(b),
                _ => bail!("Unknown function or incorrect number of arguments: {name}"),
            }
        } else {
            let start = self.i;
            while self
                .s
                .get(self.i)
                .is_some_and(|c| c.is_ascii_digit() || *c == b'.')
            {
                self.i += 1
            }
            if self.s.get(self.i).is_some_and(|c| *c == b'e' || *c == b'E') {
                self.i += 1;
                if self.s.get(self.i).is_some_and(|c| *c == b'+' || *c == b'-') {
                    self.i += 1
                };
                while self.s.get(self.i).is_some_and(u8::is_ascii_digit) {
                    self.i += 1
                }
            }
            if start == self.i {
                bail!("Invalid character at byte position {}", self.i)
            };
            d(std::str::from_utf8(&self.s[start..self.i])?)?
        };
        loop {
            self.ws();
            let Some(&operator) = self.s.get(self.i) else {
                break;
            };
            let prec = match operator {
                b'+' | b'-' => 1,
                b'*' | b'/' | b'%' => 2,
                b'^' => 4,
                _ => break,
            };
            if prec < min {
                break;
            };
            self.i += 1;
            let rhs = self.expr(if operator == b'^' { prec } else { prec + 1 })?;
            lhs = match operator {
                b'+' => lhs.checked_add(rhs),
                b'-' => lhs.checked_sub(rhs),
                b'*' => lhs.checked_mul(rhs),
                b'/' => lhs.checked_div(rhs),
                b'%' => lhs.checked_rem(rhs),
                b'^' => {
                    if !rhs.fract().is_zero() {
                        bail!("Exponent must be an integer")
                    };
                    let exponent = rhs
                        .to_i64()
                        .filter(|x| (-100..=100).contains(x))
                        .ok_or_else(|| anyhow::anyhow!("Exponent must be -100–100"))?;
                    let mut v = Decimal::ONE;
                    for _ in 0..exponent.unsigned_abs() {
                        v = v
                            .checked_mul(lhs)
                            .ok_or_else(|| anyhow::anyhow!("Power is out of range"))?
                    }
                    if exponent < 0 {
                        Decimal::ONE.checked_div(v)
                    } else {
                        Some(v)
                    }
                }
                _ => None,
            }
            .ok_or_else(|| anyhow::anyhow!("Division by zero or value out of range"))?;
        }
        self.depth -= 1;
        Ok(lhs)
    }
}
pub fn run(r: &Request) -> Result<Output> {
    match r.tool.as_str() {
        "radix" => radix(r),
        "storage" => {
            let precision = r.n("precision", 6);
            if !(0..=20).contains(&precision) {
                bail!("Precision must be 0–20")
            };
            let bytes = d(&r.input)?
                .checked_mul(size_factor(r.s("from", "MB"))?)
                .ok_or_else(|| anyhow::anyhow!("Value is out of range"))?;
            let mut out = serde_json::Map::new();
            for name in [
                "B", "kB", "MB", "GB", "TB", "PB", "KiB", "MiB", "GiB", "TiB", "PiB",
            ] {
                let x = bytes
                    .checked_div(size_factor(name)?)
                    .ok_or_else(|| anyhow::anyhow!("Value is out of range"))?;
                out.insert(
                    name.into(),
                    json!(x.round_dp(precision as u32).normalize().to_string()),
                );
            }
            Ok(Output::json(Value::Object(out)))
        }
        "units" => units(r),
        "color" => color(r),
        "calculator" => {
            if r.input.len() > 10000 {
                bail!("Expression is too long")
            };
            let mut p = Parser {
                s: r.input.as_bytes(),
                i: 0,
                depth: 0,
            };
            let n = p.expr(0)?;
            p.ws();
            if p.i != p.s.len() {
                bail!("Unparsed content at byte position {}", p.i)
            };
            Ok(Output::text(n.normalize().to_string()))
        }
        _ => Err(unsupported(r)),
    }
}
