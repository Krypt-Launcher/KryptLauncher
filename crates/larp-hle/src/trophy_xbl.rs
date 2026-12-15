//! Achievement reports a title sends to the Xbox network, read locally.
//!
//! A title that manages its own achievements tells the Xbox service with
//! `POST https://achievements.xboxlive.com/users/xuid(..)/achievements/{scid}/update`
//! and a JSON body such as
//! `{"action":"progressUpdate","achievements":[{"id":"3","percentComplete":100}]}`.
//! Krypt never sends that request anywhere: the network layer hands the URL
//! and body here, and every achievement at 100 % becomes a trophy unlock.

/// Achievement ids the request completes, or `None` when it is not an
/// achievement update.
pub fn completed(host: &str, path: &str, body: &[u8]) -> Option<Vec<String>> {
    if !host.eq_ignore_ascii_case("achievements.xboxlive.com") {
        return None;
    }
    let path = path.split('?').next().unwrap_or(path).to_ascii_lowercase();
    if !path.contains("/achievements/") || !path.ends_with("/update") {
        return None;
    }
    let text = std::str::from_utf8(body).ok()?;
    let value = Parser {
        s: text.as_bytes(),
        i: 0,
    }
    .value()?;
    let Value::Object(fields) = value else {
        return None;
    };
    let list = fields.iter().find(|(k, _)| k == "achievements")?;
    let Value::Array(items) = &list.1 else {
        return None;
    };
    let mut done = Vec::new();
    for item in items {
        let Value::Object(f) = item else { continue };
        let get = |name: &str| f.iter().find(|(k, _)| k == name).map(|(_, v)| v);
        let id = match get("id") {
            Some(Value::Str(s)) => s.clone(),
            Some(Value::Num(n)) => format!("{n}"),
            _ => continue,
        };
        let pct = match get("percentComplete") {
            Some(Value::Num(n)) => *n,
            Some(Value::Str(s)) => s.trim().parse().unwrap_or(0.0),
            _ => 0.0,
        };
        if pct >= 100.0 && !done.contains(&id) {
            done.push(id);
        }
    }
    Some(done)
}

/// The achievement a game event completes: `AchievementUpdate` with an
/// `AchievementId` and a `PercentComplete` of 100, in its dimensions or
/// measurements (JSON objects), as a title reports event-based progress
/// through `XGameEventWrite`.
pub fn event_completed(name: &str, dimensions: &str, measurements: &str) -> Option<String> {
    if !name.eq_ignore_ascii_case("AchievementUpdate") {
        return None;
    }
    let mut fields = Vec::new();
    for text in [dimensions, measurements] {
        let parsed = Parser { s: text.as_bytes(), i: 0 }.value();
        if let Some(Value::Object(f)) = parsed {
            fields.extend(f);
        }
    }
    let get = |key: &str| fields.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)).map(|(_, v)| v);
    let id = match get("AchievementId")? {
        Value::Str(s) if !s.trim().is_empty() => s.trim().to_owned(),
        Value::Num(n) => format!("{n}"),
        _ => return None,
    };
    let percent = match get("PercentComplete")? {
        Value::Num(n) => *n,
        Value::Str(s) => s.trim().parse().ok()?,
        _ => return None,
    };
    (percent >= 100.0).then_some(id)
}

#[derive(Debug)]
enum Value {
    Null,
    Bool,
    Num(f64),
    Str(String),
    Array(Vec<Value>),
    Object(Vec<(String, Value)>),
}

/// A small JSON reader: enough for request bodies, with a depth limit.
struct Parser<'a> {
    s: &'a [u8],
    i: usize,
}

impl Parser<'_> {
    fn ws(&mut self) {
        while self.s.get(self.i).is_some_and(|c| c.is_ascii_whitespace()) {
            self.i += 1;
        }
    }

    fn eat(&mut self, c: u8) -> bool {
        self.ws();
        if self.s.get(self.i) == Some(&c) {
            self.i += 1;
            true
        } else {
            false
        }
    }

    fn value(&mut self) -> Option<Value> {
        self.nested(0)
    }

    fn nested(&mut self, depth: u32) -> Option<Value> {
        if depth > 32 {
            return None;
        }
        self.ws();
        match *self.s.get(self.i)? {
            b'{' => {
                self.i += 1;
                let mut fields = Vec::new();
                if self.eat(b'}') {
                    return Some(Value::Object(fields));
                }
                loop {
                    self.ws();
                    let key = self.string()?;
                    if !self.eat(b':') {
                        return None;
                    }
                    fields.push((key, self.nested(depth + 1)?));
                    if self.eat(b'}') {
                        return Some(Value::Object(fields));
                    }
                    if !self.eat(b',') {
                        return None;
                    }
                }
            }
            b'[' => {
                self.i += 1;
                let mut items = Vec::new();
                if self.eat(b']') {
                    return Some(Value::Array(items));
                }
                loop {
                    items.push(self.nested(depth + 1)?);
                    if self.eat(b']') {
                        return Some(Value::Array(items));
                    }
                    if !self.eat(b',') {
                        return None;
                    }
                }
            }
            b'"' => self.string().map(Value::Str),
            b't' | b'f' | b'n' => {
                for word in ["true", "false", "null"] {
                    if self.s[self.i..].starts_with(word.as_bytes()) {
                        self.i += word.len();
                        return Some(if word == "null" {
                            Value::Null
                        } else {
                            Value::Bool
                        });
                    }
                }
                None
            }
            _ => {
                let start = self.i;
                while self
                    .s
                    .get(self.i)
                    .is_some_and(|c| c.is_ascii_digit() || b"+-.eE".contains(c))
                {
                    self.i += 1;
                }
                std::str::from_utf8(&self.s[start..self.i])
                    .ok()?
                    .parse()
                    .ok()
                    .map(Value::Num)
            }
        }
    }

    fn string(&mut self) -> Option<String> {
        if self.s.get(self.i) != Some(&b'"') {
            return None;
        }
        self.i += 1;
        let mut out = Vec::new();
        loop {
            let c = *self.s.get(self.i)?;
            self.i += 1;
            match c {
                b'"' => return String::from_utf8(out).ok(),
                b'\\' => {
                    let e = *self.s.get(self.i)?;
                    self.i += 1;
                    match e {
                        b'n' => out.push(b'\n'),
                        b't' => out.push(b'\t'),
                        b'r' => out.push(b'\r'),
                        b'b' => out.push(8),
                        b'f' => out.push(12),
                        b'u' => {
                            let hex = std::str::from_utf8(self.s.get(self.i..self.i + 4)?).ok()?;
                            self.i += 4;
                            let ch = char::from_u32(u32::from_str_radix(hex, 16).ok()?)
                                .unwrap_or('\u{fffd}');
                            out.extend_from_slice(ch.encode_utf8(&mut [0; 4]).as_bytes());
                        }
                        other => out.push(other),
                    }
                }
                c => out.push(c),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{completed, event_completed};

    const PATH: &str =
        "/users/xuid(2533274800000000)/achievements/00000000-0000-0000-0000-000072a8e3d9/update";

    #[test]
    fn reads_completed_achievements() {
        let body = br#"{"action":"progressUpdate","serviceConfigId":"x","titleId":"123","userId":"1",
            "achievements":[{"id":"3","percentComplete":100},{"id":"7","percentComplete":"40"},{"id":12,"percentComplete":"100"},{"id":"3","percentComplete":100}]}"#;
        assert_eq!(
            completed("achievements.xboxlive.com", PATH, body),
            Some(vec!["3".into(), "12".into()])
        );
    }

    #[test]
    fn reads_achievement_update_events() {
        let done = |d: &str, m: &str| event_completed("AchievementUpdate", d, m);
        assert_eq!(done(r#"{"AchievementId":"5","PercentComplete":100}"#, ""), Some("5".into()));
        assert_eq!(done(r#"{"AchievementId":"5"}"#, r#"{"PercentComplete":100}"#), Some("5".into()));
        assert_eq!(done(r#"{"AchievementId":12,"PercentComplete":"100"}"#, "{}"), Some("12".into()));
        assert_eq!(done(r#"{"AchievementId":"5","PercentComplete":40}"#, ""), None);
        assert_eq!(done("{}", "{}"), None);
        assert_eq!(event_completed("HERO_STAT_1", r#"{"AchievementId":"5","PercentComplete":100}"#, ""), None);
    }

    #[test]
    fn ignores_other_requests() {
        let body = br#"{"achievements":[{"id":"3","percentComplete":100}]}"#;
        assert_eq!(completed("userpresence.xboxlive.com", PATH, body), None);
        assert_eq!(
            completed(
                "achievements.xboxlive.com",
                "/users/xuid(1)/achievements",
                body
            ),
            None
        );
        assert_eq!(
            completed("achievements.xboxlive.com", PATH, b"not json"),
            None
        );
        assert_eq!(
            completed(
                "achievements.xboxlive.com",
                PATH,
                b"[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[1]"
            ),
            None
        );
    }

    #[test]
    fn escapes_and_query() {
        let body = br#"{ "achievements" : [ { "percentComplete" : 1e2 , "id" : "ab\"c" } ] }"#;
        assert_eq!(
            completed("Achievements.XboxLive.com", &format!("{PATH}?x=1"), body),
            Some(vec!["ab\"c".into()])
        );
    }
}
