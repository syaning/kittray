use crate::*;
use chrono::{DateTime, Datelike, Duration, LocalResult, NaiveDate, NaiveDateTime, TimeZone, Utc};
use chrono_tz::Tz;
use std::str::FromStr;

fn tz(s: &str) -> Result<Tz> {
    s.parse()
        .map_err(|_| anyhow::anyhow!("Unknown IANA time zone: {s}"))
}
fn parse(s: &str, zone: Tz, dis: &str) -> Result<DateTime<Tz>> {
    if let Ok(d) = DateTime::parse_from_rfc3339(s.trim()) {
        if d.timestamp_subsec_nanos() >= 1_000_000_000 {
            bail!("Leap-second input is not supported")
        };
        return Ok(d.with_timezone(&zone));
    }
    let n = NaiveDateTime::parse_from_str(s.trim(), "%Y-%m-%d %H:%M:%S%.f")
        .or_else(|_| NaiveDateTime::parse_from_str(s.trim(), "%Y-%m-%dT%H:%M:%S%.f"))
        .or_else(|_| {
            NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").map(|d| d.and_hms_opt(0, 0, 0).unwrap())
        })?;
    match zone.from_local_datetime(&n) {
        LocalResult::Single(d) => Ok(d),
        LocalResult::Ambiguous(a, b) => match dis {
            "earlier" => Ok(a.min(b)),
            "later" => Ok(a.max(b)),
            _ => bail!("Ambiguous daylight-saving time; choose earlier or later"),
        },
        LocalResult::None => {
            bail!("This local time does not exist in the selected time zone (daylight-saving gap)")
        }
    }
}
fn unit(s: &str) -> Result<i128> {
    match s {
        "s" => Ok(1_000_000_000),
        "ms" => Ok(1_000_000),
        "us" => Ok(1_000),
        "ns" => Ok(1),
        _ => bail!("Unit must be s / ms / us / ns"),
    }
}
fn ns(d: DateTime<Tz>) -> i128 {
    d.timestamp() as i128 * 1_000_000_000 + d.timestamp_subsec_nanos() as i128
}
fn time_result(d: DateTime<Tz>) -> Output {
    Output::json(
        json!({"date":d.to_rfc3339(),"timezone":d.timezone().name(),"unixSeconds":d.timestamp().to_string(),"unixMilliseconds":(ns(d)/1_000_000).to_string(),"unixMicroseconds":(ns(d)/1000).to_string(),"unixNanoseconds":ns(d).to_string(),"weekday":d.weekday().to_string(),"dayOfYear":d.ordinal()}),
    )
}
pub fn run(r: &Request) -> Result<Output> {
    let z = tz(r.s("timezone", "UTC"))?;
    let dis = r.s("disambiguation", "reject");
    match r.tool.as_str() {
        "timestamp" => {
            if op(r, "from-unix") == "from-unix" {
                let n = r
                    .input
                    .trim()
                    .parse::<i128>()?
                    .checked_mul(unit(r.s("unit", "s"))?)
                    .ok_or_else(|| anyhow::anyhow!("Timestamp is out of range"))?;
                let sec = i64::try_from(n.div_euclid(1_000_000_000))?;
                let d = DateTime::<Utc>::from_timestamp(sec, n.rem_euclid(1_000_000_000) as u32)
                    .ok_or_else(|| anyhow::anyhow!("Date is out of range"))?
                    .with_timezone(&z);
                Ok(time_result(d))
            } else if r.op == "to-unix" {
                let d = parse(&r.input, z, dis)?;
                let u = unit(r.s("unit", "s"))?;
                let n = ns(d);
                if n % u != 0 && r.s("rounding", "exact") == "exact" {
                    bail!("Insufficient precision; use a finer unit or explicitly choose floor / truncate")
                }
                let n = if r.s("rounding", "exact") == "floor" {
                    n.div_euclid(u)
                } else {
                    n / u
                };
                Ok(Output::text(n.to_string()))
            } else {
                Err(unsupported(r))
            }
        }
        "timezone" => {
            let from = tz(r.s("from", "UTC"))?;
            let d = parse(&r.input, from, dis)?;
            let targets = r.s("targets", "Asia/Shanghai,America/New_York,Europe/London");
            let rows:Result<Vec<Value>>=targets.split(',').map(|t|Ok(json!({"timezone":t.trim(),"date":d.with_timezone(&tz(t.trim())?).to_rfc3339()}))).collect();
            Ok(Output::json(
                json!({"source":d.to_rfc3339(),"results":rows?}),
            ))
        }
        "datecalc" => {
            let d = parse(&r.input, z, dis)?;
            match op(r, "add") {
                "add" => {
                    let amount = r.n("amount", 1);
                    let kind = r.s("unit", "days");
                    let out = match kind {
                        "days" | "weeks" => {
                            let days = amount
                                .checked_mul(if kind == "weeks" { 7 } else { 1 })
                                .ok_or_else(|| anyhow::anyhow!("Quantity is out of range"))?;
                            let dur = Duration::try_days(days)
                                .ok_or_else(|| anyhow::anyhow!("Day count is out of range"))?;
                            let n = d
                                .naive_local()
                                .checked_add_signed(dur)
                                .ok_or_else(|| anyhow::anyhow!("Date is out of range"))?;
                            parse(&n.to_string(), z, dis)?
                        }
                        "hours" | "minutes" | "seconds" => {
                            let sec = amount
                                .checked_mul(match kind {
                                    "hours" => 3600,
                                    "minutes" => 60,
                                    _ => 1,
                                })
                                .ok_or_else(|| anyhow::anyhow!("Quantity is out of range"))?;
                            d.checked_add_signed(
                                Duration::try_seconds(sec)
                                    .ok_or_else(|| anyhow::anyhow!("Duration is out of range"))?,
                            )
                            .ok_or_else(|| anyhow::anyhow!("Date is out of range"))?
                        }
                        _ => bail!("Unsupported date unit"),
                    };
                    Ok(time_result(out))
                }
                "difference" => {
                    let b = parse(&r.secondary, z, dis)?;
                    let dur = b.signed_duration_since(d);
                    Ok(Output::json(
                        json!({"seconds":dur.num_seconds().to_string(),"milliseconds":dur.num_milliseconds().to_string(),"calendarDays":(b.date_naive()-d.date_naive()).num_days().to_string(),"hours":dur.num_seconds() as f64/3600.0}),
                    ))
                }
                "info" => Ok(time_result(d)),
                _ => Err(unsupported(r)),
            }
        }
        "cron" => {
            let dialect = r.s("dialect", "unix5");
            let fields: Vec<&str> = r.input.split_whitespace().collect();
            let expected = match dialect {
                "unix5" => 5,
                "seconds6" => 6,
                "year7" => 7,
                _ => bail!("Unknown Cron dialect"),
            };
            if fields.len() != expected {
                bail!("Dialect and field count do not match: expected {expected} fields")
            }
            if fields.iter().any(|s| s.contains('?') || s.contains('#')) {
                bail!("Quartz ? / L / W / # extensions are not supported")
            }
            let mut normalized = if expected == 5 {
                let mut v = vec!["0".to_string()];
                v.extend(fields.iter().map(|s| s.to_string()));
                v
            } else {
                fields.iter().map(|s| s.to_string()).collect::<Vec<_>>()
            };
            if expected != 7 {
                normalized[5] = unix_weekday(&normalized[5])?;
            }
            let mut expressions = vec![normalized.join(" ")];
            if expected != 7 && fields[expected - 3] != "*" && fields[expected - 1] != "*" {
                let mut dom = normalized.clone();
                dom[5] = "*".into();
                let mut dow = normalized.clone();
                dow[3] = "*".into();
                expressions = vec![dom.join(" "), dow.join(" ")];
            }
            let default_start = r.now.as_deref().unwrap_or("2026-01-01T00:00:00Z");
            let start = parse(
                if r.s("start", "").is_empty() {
                    default_start
                } else {
                    r.s("start", "")
                },
                z,
                dis,
            )?;
            let count = r.count(10)?;
            if count > 100 {
                bail!("Cron preview supports at most 100 occurrences")
            }
            let mut dates = std::collections::BTreeSet::new();
            for expr in expressions {
                let schedule = cron::Schedule::from_str(&expr)?;
                dates.extend(schedule.after(&start).take(count));
            }
            let dates = dates
                .into_iter()
                .take(count)
                .map(|d| d.to_rfc3339())
                .collect::<Vec<_>>();
            let labels = if expected == 5 {
                vec!["Minute", "Hour", "Day of month", "Month", "Day of week"]
            } else if expected == 6 {
                vec![
                    "Second",
                    "Minute",
                    "Hour",
                    "Day of month",
                    "Month",
                    "Day of week",
                ]
            } else {
                vec![
                    "Second",
                    "Minute",
                    "Hour",
                    "Day of month",
                    "Month",
                    "Day of week",
                    "Year",
                ]
            };
            Ok(Output::json(
                json!({"dialect":dialect,"timezone":z.name(),"fields":labels.into_iter().zip(fields).map(|(name,value)|json!({"name":name,"expression":value})).collect::<Vec<_>>(),"next":dates,"note":if expected==7{"7 fields: day-of-month AND day-of-week; weekdays 1=Sunday, 7=Saturday; not full Quartz"}else{"Unix semantics: weekdays 0/7=Sunday; OR when day-of-month and day-of-week are both restricted"}}),
            ))
        }
        _ => Err(unsupported(r)),
    }
}

fn unix_weekday(field: &str) -> Result<String> {
    if field == "*" {
        return Ok("*".into());
    }
    let value = |s: &str| -> Result<u32> {
        let n = match s.to_uppercase().as_str() {
            "SUN" => 0,
            "MON" => 1,
            "TUE" => 2,
            "WED" => 3,
            "THU" => 4,
            "FRI" => 5,
            "SAT" => 6,
            _ => s.parse::<u32>()?,
        };
        if n > 7 {
            bail!("Weekday must be 0–7")
        };
        Ok(n)
    };
    let mut values = std::collections::BTreeSet::new();
    for part in field.split(',') {
        let (range, step) = if let Some((a, b)) = part.split_once('/') {
            (a, b.parse::<u32>()?)
        } else {
            (part, 1)
        };
        if step == 0 || step > 7 {
            bail!("Weekday step must be 1–7")
        }
        let (a, b) = if range == "*" {
            (0, 6)
        } else if let Some((a, b)) = range.split_once('-') {
            (value(a)?, value(b)?)
        } else {
            let a = value(range)?;
            (a, if part.contains('/') { 6 } else { a })
        };
        if a > b {
            bail!("Weekday range start cannot exceed its end")
        };
        for x in (a..=b).step_by(step as usize) {
            values.insert(x % 7 + 1);
        }
    }
    Ok(values
        .into_iter()
        .map(|v| v.to_string())
        .collect::<Vec<_>>()
        .join(","))
}
