//! The two timestamp forms OKF defines: a date and time with an offset, and a
//! date alone, which means the start of that day in UTC.
//!
//! Anything else, such as a time without an offset, names no moment and does not
//! parse.

use regex::Regex;
use std::sync::LazyLock;
use std::time::{SystemTime, UNIX_EPOCH};

const SECONDS_PER_DAY: i64 = 86_400;

static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^(?<date>[0-9]{4}-[0-9]{2}-[0-9]{2})(?:[Tt](?<hour>[0-9]{2}):(?<minute>[0-9]{2}):(?<second>[0-9]{2})(?:\.(?<fraction>[0-9]+))?(?:[Zz]|(?<sign>[+-])(?<ahead_hour>[0-9]{2}):(?<ahead_minute>[0-9]{2})))?$",
    )
    .expect("valid timestamp pattern")
});

/// A moment in time, ordered from earlier to later.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Timestamp {
    seconds: i64,
    nanos: u32,
}

impl Timestamp {
    pub fn parse(text: &str) -> Option<Self> {
        let parts = PATTERN.captures(text)?;
        let midnight = days_since_epoch(&parts["date"])? * SECONDS_PER_DAY;
        if parts.name("hour").is_none() {
            return Some(Self {
                seconds: midnight,
                nanos: 0,
            });
        }
        let below = |name: &str, limit: i64| {
            parts
                .name(name)
                .map_or(Some(0), |digits| digits.as_str().parse().ok())
                .filter(|value| *value < limit)
        };
        let clock = below("hour", 24)? * 3_600 + below("minute", 60)? * 60 + below("second", 60)?;
        let ahead = below("ahead_hour", 24)? * 3_600 + below("ahead_minute", 60)? * 60;
        let ahead = match parts.name("sign").map(|sign| sign.as_str()) {
            Some("-") => -ahead,
            _ => ahead,
        };
        let nanos = parts.name("fraction").map_or("", |digits| digits.as_str());
        Some(Self {
            seconds: midnight + clock - ahead,
            nanos: format!("{nanos:0<9.9}").parse().ok()?,
        })
    }

    pub fn now() -> Self {
        SystemTime::now().into()
    }

    /// Milliseconds since 1970, which is how the webview counts time.
    pub fn epoch_millis(self) -> i64 {
        self.seconds * 1_000 + i64::from(self.nanos / 1_000_000)
    }
}

impl From<SystemTime> for Timestamp {
    fn from(time: SystemTime) -> Self {
        let elapsed = time.duration_since(UNIX_EPOCH).unwrap_or_default();
        Self {
            seconds: i64::try_from(elapsed.as_secs()).unwrap_or(i64::MAX),
            nanos: elapsed.subsec_nanos(),
        }
    }
}

/// Whether a value is a calendar date without a time.
pub fn is_date(text: &str) -> bool {
    text.len() == 10 && Timestamp::parse(text).is_some()
}

/// Days from 1970-01-01 to a `YYYY-MM-DD` date, or `None` when the calendar has
/// no such day.
fn days_since_epoch(date: &str) -> Option<i64> {
    let mut parts = date.split('-').map(|part| part.parse::<i64>().ok());
    let (year, month, day) = (parts.next()??, parts.next()??, parts.next()??);
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let month_length = match month {
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        1..=12 => 31,
        _ => return None,
    };
    if year == 0 || !(1..=month_length).contains(&day) {
        return None;
    }
    // Counting years from March puts the leap day at the end, so the days before
    // each month follow one formula.
    let (year, month) = if month > 2 {
        (year, month - 3)
    } else {
        (year - 1, month + 9)
    };
    let days_before_year = year * 365 + year / 4 - year / 100 + year / 400;
    let days_before_month = (month * 153 + 2) / 5;
    // 1970-01-01 is day 719468 of that count.
    Some(days_before_year + days_before_month + day - 1 - 719_468)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn millis(text: &str) -> Option<i64> {
        Timestamp::parse(text).map(Timestamp::epoch_millis)
    }

    #[test]
    fn reads_both_forms_as_a_moment_in_utc() {
        for (text, expected) in [
            ("1970-01-01", 0),
            ("1969-12-31T23:59:59Z", -1_000),
            ("2000-02-29", 951_782_400_000),
            ("2026-06-30T14:00:00Z", 1_782_828_000_000),
            ("2026-06-30t14:00:00.25z", 1_782_828_000_250),
            ("2026-06-30T16:00:00+02:00", 1_782_828_000_000),
            ("2026-06-30T08:30:00-05:30", 1_782_828_000_000),
            ("0001-01-01", -62_135_596_800_000),
            ("9999-12-31T23:59:59Z", 253_402_300_799_000),
        ] {
            assert_eq!(millis(text), Some(expected), "{text}");
        }
    }

    #[test]
    fn rejects_what_names_no_moment() {
        for text in [
            "",
            "90d",
            "2026",
            "2026-6-1",
            "2026-06-30 14:00:00Z",
            "2026-06-30T14:00:00",
            "2026-06-30T14:00Z",
            "2026-06-30T14:00:00+0200",
            "2026-06-30T14:00:00.Z",
            "2026-02-29",
            "2026-04-31",
            "2026-13-01",
            "2026-00-10",
            "0000-01-01",
            "2026-06-30T24:00:00Z",
            "2026-06-30T14:60:00Z",
            "2026-06-30T14:00:60Z",
            "2026-06-30T14:00:00+24:00",
            "2026-06-30T14:00:00+02:60",
            " 2026-06-30",
            "2026-06-30\n",
            "٢٠٢٦-٠٦-٣٠",
        ] {
            assert_eq!(millis(text), None, "{text:?}");
        }
    }

    #[test]
    fn orders_by_moment_and_not_by_text() {
        let parse = |text| Timestamp::parse(text).expect("timestamp");
        assert!(parse("2026-06-30T23:00:00-05:00") > parse("2026-07-01T01:00:00Z"));
        assert!(parse("2026-06-30T10:00:00.000000002Z") > parse("2026-06-30T10:00:00.000000001Z"));
        assert_eq!(parse("2026-06-30"), parse("2026-06-30T02:00:00+02:00"));
    }

    #[test]
    fn tells_a_date_from_a_date_with_a_time() {
        assert!(is_date("2026-06-30"));
        assert!(!is_date("2026-06-31"));
        assert!(!is_date("2026-06-30T00:00:00Z"));
    }
}
