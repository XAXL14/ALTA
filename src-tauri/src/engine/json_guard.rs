use chrono::{Datelike, NaiveDate};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};

pub const MAX_IMPORT_BYTES: usize = 15 * 1024 * 1024; // 15 MB hard ceiling
pub const MAX_JSON_DEPTH: usize = 32;
pub const MAX_TASKS: usize = 100_000;
pub const MAX_COLLECTION_OTHER: usize = 25_000;
pub const SUPPORTED_SCHEMA_VERSION: u32 = 3;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum IssueSeverity {
    Security,
    Technical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationIssue {
    pub code: String,
    pub severity: IssueSeverity,
    pub path: String,
    pub message_fa: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub tasks_count: usize,
    pub categories_count: usize,
    pub projects_count: usize,
    pub habits_count: usize,
    pub notes_count: usize,
    pub logs_count: usize,
    pub smart_filters_count: usize,
    pub signed_envelope: bool,
    pub computed_sha256: Option<String>,
    pub expected_sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeValidationReport {
    pub ok: bool,
    pub integrity_status: String, // "verified" | "unsigned-valid" | "rejected"
    pub duration_ms: f64,
    pub summary: ImportSummary,
    pub issues: Vec<ValidationIssue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignedExportEnvelope {
    pub app: String,
    pub schema_version: u32,
    pub exported_at: String,
    pub sha256: String,
    pub data: Value,
}

fn push_issue(
    issues: &mut Vec<ValidationIssue>,
    code: &str,
    severity: IssueSeverity,
    path: impl Into<String>,
    message_fa: impl Into<String>,
) {
    if issues.len() < 120 {
        issues.push(ValidationIssue {
            code: code.to_string(),
            severity,
            path: path.into(),
            message_fa: message_fa.into(),
        });
    }
}

/// Deterministic canonical JSON stringifier (sorted object keys recursively),
/// ensuring byte-for-byte parity between Rust and TypeScript SHA-256 checksums.
pub fn canonicalize_json(val: &Value) -> String {
    match val {
        Value::Null => "null".to_string(),
        Value::Bool(b) => if *b { "true" } else { "false" }.to_string(),
        Value::Number(n) => {
            if let Some(f) = n.as_f64() {
                if !f.is_finite() {
                    return "null".to_string();
                }
            }
            n.to_string()
        }
        Value::String(s) => serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string()),
        Value::Array(arr) => {
            let items: Vec<String> = arr.iter().map(canonicalize_json).collect();
            format!("[{}]", items.join(","))
        }
        Value::Object(obj) => {
            let sorted: BTreeMap<&String, &Value> = obj.iter().collect();
            let pairs: Vec<String> = sorted
                .into_iter()
                .map(|(k, v)| {
                    let key_json = serde_json::to_string(k).unwrap_or_else(|_| "\"\"".to_string());
                    format!("{}:{}", key_json, canonicalize_json(v))
                })
                .collect();
            format!("{{{}}}", pairs.join(","))
        }
    }
}

pub fn sha256_canonical_json(val: &Value) -> String {
    let canonical = canonicalize_json(val);
    let mut hasher = Sha256::new();
    hasher.update(canonical.as_bytes());
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{:02x}", b)).collect()
}

pub fn sign_export_json_native(
    data: Value,
    schema_version: u32,
    exported_at: String,
) -> Result<SignedExportEnvelope, String> {
    if schema_version == 0 || schema_version > SUPPORTED_SCHEMA_VERSION {
        return Err(format!("Unsupported schema version: {}", schema_version));
    }
    let sha256 = sha256_canonical_json(&data);
    Ok(SignedExportEnvelope {
        app: "ALTA".to_string(),
        schema_version,
        exported_at,
        sha256,
        data,
    })
}

fn contains_disallowed_control_or_bidi(s: &str) -> Option<&'static str> {
    for ch in s.chars() {
        let code = ch as u32;
        if ch == '\0' {
            return Some("کاراکتر مخرب NUL (\\u0000) شناسایی شد");
        }
        if (0x202A..=0x202E).contains(&code) || (0x2066..=0x2069).contains(&code) {
            return Some("کاراکتر مخفی تغییر جهت متن (Unicode BiDi Override) شناسایی شد");
        }
        if code < 0x20 && ch != '\t' && ch != '\n' && ch != '\r' {
            return Some("کاراکتر کنترلی غیرمجاز در متن شناسایی شد");
        }
    }
    None
}

fn contains_xss_or_dangerous_uri(s: &str) -> bool {
    let lower = s.to_lowercase();
    if lower.contains("<script")
        || lower.contains("</script")
        || lower.contains("javascript:")
        || lower.contains("vbscript:")
        || lower.contains("data:text/html")
    {
        return true;
    }
    // Check inline event handlers like onclick=, onerror=, onload=
    let bytes = lower.as_bytes();
    let mut i = 0;
    while i + 3 < bytes.len() {
        let boundary_ok = i == 0 || !bytes[i - 1].is_ascii_alphanumeric();
        if boundary_ok && bytes[i] == b'o' && bytes[i + 1] == b'n' {
            let mut j = i + 2;
            while j < bytes.len() && bytes[j].is_ascii_alphabetic() {
                j += 1;
            }
            if j > i + 2 {
                let mut k = j;
                while k < bytes.len() && bytes[k] == b' ' {
                    k += 1;
                }
                if k < bytes.len() && bytes[k] == b'=' {
                    return true;
                }
            }
        }
        i += 1;
    }
    false
}

fn validate_url_or_location(val: &str) -> bool {
    let trimmed = val.trim();
    if trimmed.is_empty() {
        return true;
    }
    let lower = trimmed.to_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        return trimmed.len() > 8 && !trimmed.contains(char::is_whitespace);
    }
    // Reject any explicit URI scheme prefix (ftp:, file:, intent:, custom:, etc.)
    if let Some(colon_idx) = trimmed.find(':') {
        let prefix = &trimmed[..colon_idx];
        let is_scheme = !prefix.is_empty()
            && prefix
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '-' || c == '.');
        let after = &trimmed[colon_idx + 1..];
        if is_scheme && (after.starts_with("//") || !trimmed[..colon_idx].chars().all(|c| c.is_ascii_digit())) {
            // Allow plain labels like "ساعت 10:30" or Persian text, reject URI schemes like file:// or foo:bar without spaces
            if !prefix.chars().any(|c| !c.is_ascii()) && !trimmed.contains(' ') {
                return false;
            }
        }
    }
    true
}

/// Pre-parse JSON structural depth scanner so malformed/deeply-nested JSON cannot overflow serde recursion.
fn check_json_depth_and_keys(raw: &str) -> Result<(), (String, String)> {
    let mut depth: usize = 0;
    let mut in_string = false;
    let mut escaped = false;
    for ch in raw.chars() {
        if in_string {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_string = false;
            }
            continue;
        }
        match ch {
            '"' => in_string = true,
            '{' | '[' => {
                depth += 1;
                if depth > MAX_JSON_DEPTH {
                    return Err((
                        "NESTING_TOO_DEEP".to_string(),
                        format!("عمق ساختار JSON بیش از حد مجاز ({} لایه) است.", MAX_JSON_DEPTH),
                    ));
                }
            }
            '}' | ']' => {
                depth = depth.saturating_sub(1);
            }
            _ => {}
        }
    }
    Ok(())
}

/// Traverses parsed AST recursively checking forbidden keys and unsafe string content.
fn audit_ast_security(val: &Value, path: &str, depth: usize, issues: &mut Vec<ValidationIssue>) {
    if depth > MAX_JSON_DEPTH {
        push_issue(
            issues,
            "NESTING_TOO_DEEP",
            IssueSeverity::Security,
            path,
            format!("عمق تودرتویی JSON از {} لایه فراتر رفته است.", MAX_JSON_DEPTH),
        );
        return;
    }

    match val {
        Value::String(s) => {
            if let Some(reason) = contains_disallowed_control_or_bidi(s) {
                push_issue(
                    issues,
                    "CONTROL_OR_BIDI_CHAR",
                    IssueSeverity::Security,
                    path,
                    reason,
                );
            } else if contains_xss_or_dangerous_uri(s) {
                push_issue(
                    issues,
                    "XSS_OR_UNSAFE_URI",
                    IssueSeverity::Security,
                    path,
                    "الگوی خطرناک اسکریپت یا پروتکل ناامن (XSS / javascript:) در داده یافت شد.",
                );
            }
        }
        Value::Array(arr) => {
            for (idx, item) in arr.iter().enumerate() {
                audit_ast_security(item, &format!("{}[{}]", path, idx), depth + 1, issues);
            }
        }
        Value::Object(map) => {
            for (k, v) in map {
                if k == "__proto__" || k == "constructor" || k == "prototype" {
                    push_issue(
                        issues,
                        "PROTOTYPE_POLLUTION_KEY",
                        IssueSeverity::Security,
                        format!("{}.{}", path, k),
                        format!("کلید غیرمجاز آلوده‌کننده آبجکت («{}») شناسایی شد.", k),
                    );
                }
                audit_ast_security(v, &format!("{}.{}", path, k), depth + 1, issues);
            }
        }
        _ => {}
    }
}

fn is_valid_gregorian_iso(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    if !b
        .iter()
        .enumerate()
        .all(|(idx, ch)| idx == 4 || idx == 7 || ch.is_ascii_digit())
    {
        return false;
    }
    if let Ok(d) = NaiveDate::parse_from_str(s, "%Y-%m-%d") {
        let year = d.year();
        return (1970..=2100).contains(&year);
    }
    false
}

fn parse_hhmm(s: &str) -> Option<u32> {
    if s.len() != 5 || &s[2..3] != ":" {
        return None;
    }
    let hh = s[0..2].parse::<u32>().ok()?;
    let mm = s[3..5].parse::<u32>().ok()?;
    if hh <= 23 && mm <= 59 {
        Some(hh * 60 + mm)
    } else {
        None
    }
}

fn is_valid_rrule(rule: &str) -> bool {
    let trimmed = rule.trim();
    if trimmed.is_empty() || trimmed.len() > 220 {
        return false;
    }
    let mut has_freq = false;
    for part in trimmed.split(';') {
        if let Some((k, v)) = part.split_once('=') {
            match k {
                "FREQ" => {
                    if matches!(v, "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY") {
                        has_freq = true;
                    } else {
                        return false;
                    }
                }
                "INTERVAL" | "COUNT" => {
                    if v.parse::<u32>().ok().filter(|&n| n >= 1 && n <= 366).is_none() {
                        return false;
                    }
                }
                "BYDAY" => {
                    if v.split(',')
                        .any(|d| !matches!(d, "SA" | "SU" | "MO" | "TU" | "WE" | "TH" | "FR"))
                    {
                        return false;
                    }
                }
                "BYMONTHDAY" => {
                    if v.split(',').any(|d| {
                        d.parse::<u32>().ok().filter(|&n| n >= 1 && n <= 31).is_none()
                    }) {
                        return false;
                    }
                }
                "UNTIL" => {
                    if v.len() < 8 {
                        return false;
                    }
                }
                "WKST" => {
                    if !matches!(v, "SA" | "SU" | "MO") {
                        return false;
                    }
                }
                _ => return false,
            }
        } else {
            return false;
        }
    }
    has_freq
}

fn get_required_array<'a>(
    obj: &'a Map<String, Value>,
    key: &str,
    path: &str,
    max_len: usize,
    issues: &mut Vec<ValidationIssue>,
) -> Option<&'a Vec<Value>> {
    match obj.get(key) {
        None => {
            push_issue(
                issues,
                "MISSING_COLLECTION",
                IssueSeverity::Technical,
                format!("{}.{}", path, key),
                format!("فیلد ضروری «{}» در ساختار فایل وجود ندارد.", key),
            );
            None
        }
        Some(Value::Array(arr)) => {
            if arr.len() > max_len {
                push_issue(
                    issues,
                    "COLLECTION_LIMIT_EXCEEDED",
                    IssueSeverity::Security,
                    format!("{}.{}", path, key),
                    format!("تعداد آیتم‌های «{}» بیش از سقف مجاز است.", key),
                );
                None
            } else {
                Some(arr)
            }
        }
        Some(_) => {
            push_issue(
                issues,
                "INVALID_TYPE",
                IssueSeverity::Technical,
                format!("{}.{}", path, key),
                format!("فیلد «{}» باید آرایه باشد.", key),
            );
            None
        }
    }
}

fn require_non_empty_str<'a>(
    obj: &'a Map<String, Value>,
    key: &str,
    path: &str,
    issues: &mut Vec<ValidationIssue>,
) -> Option<&'a str> {
    match obj.get(key) {
        Some(Value::String(s)) if !s.trim().is_empty() => Some(s.as_str()),
        _ => {
            push_issue(
                issues,
                "INVALID_REQUIRED_STRING",
                IssueSeverity::Technical,
                format!("{}.{}", path, key),
                format!("فیلد ضروری «{}» نامعتبر یا خالی است.", key),
            );
            None
        }
    }
}

fn is_valid_hex_color(s: &str) -> bool {
    let bytes = s.as_bytes();
    (bytes.len() == 4 || bytes.len() == 7)
        && bytes[0] == b'#'
        && bytes[1..].iter().all(|b| b.is_ascii_hexdigit())
}

pub fn validate_import_json_native(raw_text: &str) -> NativeValidationReport {
    let t0 = std::time::Instant::now();
    let mut issues: Vec<ValidationIssue> = Vec::new();
    let mut summary = ImportSummary {
        tasks_count: 0,
        categories_count: 0,
        projects_count: 0,
        habits_count: 0,
        notes_count: 0,
        logs_count: 0,
        smart_filters_count: 0,
        signed_envelope: false,
        computed_sha256: None,
        expected_sha256: None,
    };

    if raw_text.len() > MAX_IMPORT_BYTES {
        push_issue(
            &mut issues,
            "PAYLOAD_TOO_LARGE",
            IssueSeverity::Security,
            "$",
            "حجم فایل بیشتر از سقف مجاز ۱۵ مگابایت است.",
        );
    } else if raw_text.trim().is_empty() {
        push_issue(
            &mut issues,
            "EMPTY_PAYLOAD",
            IssueSeverity::Technical,
            "$",
            "فایل JSON انتخاب‌شده خالی است.",
        );
    } else if raw_text.contains('\0') {
        push_issue(
            &mut issues,
            "CONTROL_OR_BIDI_CHAR",
            IssueSeverity::Security,
            "$",
            "کاراکتر مخرب NUL (\\u0000) در محتوای فایل شناسایی شد.",
        );
    } else if let Err((code, msg)) = check_json_depth_and_keys(raw_text) {
        push_issue(&mut issues, &code, IssueSeverity::Security, "$", msg);
    }

    if !issues.is_empty() {
        return NativeValidationReport {
            ok: false,
            integrity_status: "rejected".to_string(),
            duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
            summary,
            issues,
        };
    }

    let parsed: Value = match serde_json::from_str(raw_text) {
        Ok(v) => v,
        Err(err) => {
            push_issue(
                &mut issues,
                "MALFORMED_JSON",
                IssueSeverity::Technical,
                "$",
                format!("ساختار JSON نامعتبر است: {}", err),
            );
            return NativeValidationReport {
                ok: false,
                integrity_status: "rejected".to_string(),
                duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
                summary,
                issues,
            };
        }
    };

    audit_ast_security(&parsed, "$", 1, &mut issues);

    let root_obj = match parsed.as_object() {
        Some(obj) => obj,
        None => {
            push_issue(
                &mut issues,
                "INVALID_ROOT_TYPE",
                IssueSeverity::Technical,
                "$",
                "ریشه فایل JSON باید یک آبجکت باشد.",
            );
            return NativeValidationReport {
                ok: false,
                integrity_status: "rejected".to_string(),
                duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
                summary,
                issues,
            };
        }
    };

    // Unwrap either signed ALTA envelope or direct payload
    let (data_obj, data_path) = if root_obj.contains_key("data") && root_obj.contains_key("app") {
        summary.signed_envelope = true;
        let app_ok = root_obj.get("app").and_then(Value::as_str) == Some("ALTA");
        if !app_ok {
            push_issue(
                &mut issues,
                "INVALID_ENVELOPE_APP",
                IssueSeverity::Security,
                "$.app",
                "شناسهٔ برنامهٔ امضاشده در این فایل پشتیبان متعلق به ALTA نیست.",
            );
        }
        let ver_ok = root_obj
            .get("schemaVersion")
            .and_then(Value::as_u64)
            .map(|v| v >= 1 && v <= SUPPORTED_SCHEMA_VERSION as u64)
            .unwrap_or(false);
        if !ver_ok {
            push_issue(
                &mut issues,
                "UNSUPPORTED_SCHEMA_VERSION",
                IssueSeverity::Technical,
                "$.schemaVersion",
                "نسخهٔ ساختار این فایل پشتیبان پشتیبانی نمی‌شود.",
            );
        }

        let data_val = root_obj.get("data");
        match (root_obj.get("sha256").and_then(Value::as_str), data_val) {
            (Some(expected), Some(dv)) => {
                let computed = sha256_canonical_json(dv);
                summary.expected_sha256 = Some(expected.to_string());
                summary.computed_sha256 = Some(computed.clone());
                if !expected.eq_ignore_ascii_case(&computed) {
                    push_issue(
                        &mut issues,
                        "CHECKSUM_MISMATCH",
                        IssueSeverity::Security,
                        "$.sha256",
                        "امضای یکپارچگی SHA-256 با محتوای فایل مطابقت ندارد (احتمال دست‌کاری فایل).",
                    );
                }
            }
            _ => {
                push_issue(
                    &mut issues,
                    "MISSING_SIGNATURE",
                    IssueSeverity::Security,
                    "$.sha256",
                    "فیلد امضای SHA-256 در بستهٔ پشتیبان معتبر وجود ندارد.",
                );
            }
        }

        match data_val.and_then(Value::as_object) {
            Some(obj) => (obj, "$.data"),
            None => {
                push_issue(
                    &mut issues,
                    "MISSING_DATA_OBJECT",
                    IssueSeverity::Technical,
                    "$.data",
                    "بخش «data» در فایل پشتیبان باید ساختار آبجکت داشته باشد.",
                );
                return NativeValidationReport {
                    ok: false,
                    integrity_status: "rejected".to_string(),
                    duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
                    summary,
                    issues,
                };
            }
        }
    } else {
        if let Some(sha_val) = root_obj.get("sha256") {
            push_issue(
                &mut issues,
                "INVALID_ENVELOPE",
                IssueSeverity::Security,
                "$.sha256",
                "ساختار امضای فایل پشتیبان ناقص است.",
            );
        }
        (root_obj, "$")
    };

    let categories = get_required_array(data_obj, "categories", data_path, MAX_COLLECTION_OTHER, &mut issues);
    let projects = get_required_array(data_obj, "projects", data_path, MAX_COLLECTION_OTHER, &mut issues);
    let tasks = get_required_array(data_obj, "tasks", data_path, MAX_TASKS, &mut issues);
    let habits = get_required_array(data_obj, "habits", data_path, MAX_COLLECTION_OTHER, &mut issues);
    let notes = get_required_array(data_obj, "dailyNotes", data_path, MAX_COLLECTION_OTHER, &mut issues);
    let logs = get_required_array(data_obj, "pomodoroLogs", data_path, MAX_TASKS, &mut issues);

    if let Some(Value::Array(sf)) = data_obj.get("smartFilters") {
        summary.smart_filters_count = sf.len();
    }

    let mut cat_ids = HashSet::new();
    if let Some(cats) = categories {
        summary.categories_count = cats.len();
        for (i, item) in cats.iter().enumerate() {
            let p = format!("{}.categories[{}]", data_path, i);
            let Some(obj) = item.as_object() else {
                push_issue(&mut issues, "INVALID_ENTITY", IssueSeverity::Technical, p, "دسته‌بندی باید آبجکت باشد.");
                continue;
            };
            if let Some(id) = require_non_empty_str(obj, "id", &p, &mut issues) {
                if !cat_ids.insert(id.to_string()) {
                    push_issue(&mut issues, "DUPLICATE_ID", IssueSeverity::Technical, format!("{}.id", p), "شناسه دسته‌بندی تکراری است.");
                }
            }
            require_non_empty_str(obj, "name", &p, &mut issues);
            require_non_empty_str(obj, "createdAt", &p, &mut issues);
            require_non_empty_str(obj, "updatedAt", &p, &mut issues);
            match obj.get("color").and_then(Value::as_str) {
                Some(c) if is_valid_hex_color(c) => {}
                _ => push_issue(&mut issues, "INVALID_COLOR", IssueSeverity::Technical, format!("{}.color", p), "کد رنگ Hex دسته‌بندی نامعتبر است."),
            }
        }
    }

    let mut proj_ids = HashSet::new();
    if let Some(projs) = projects {
        summary.projects_count = projs.len();
        for (i, item) in projs.iter().enumerate() {
            let p = format!("{}.projects[{}]", data_path, i);
            let Some(obj) = item.as_object() else {
                push_issue(&mut issues, "INVALID_ENTITY", IssueSeverity::Technical, p, "پروژه باید آبجکت باشد.");
                continue;
            };
            if let Some(id) = require_non_empty_str(obj, "id", &p, &mut issues) {
                if !proj_ids.insert(id.to_string()) {
                    push_issue(&mut issues, "DUPLICATE_ID", IssueSeverity::Technical, format!("{}.id", p), "شناسه پروژه تکراری است.");
                }
            }
            require_non_empty_str(obj, "name", &p, &mut issues);
            if let Some(cid) = require_non_empty_str(obj, "categoryId", &p, &mut issues) {
                if !cat_ids.contains(cid) {
                    push_issue(&mut issues, "ORPHAN_REFERENCE", IssueSeverity::Technical, format!("{}.categoryId", p), "شناسه دسته‌بندی پروژه در جدول دسته‌بندی‌ها وجود ندارد.");
                }
            }
        }
    }

    let mut task_ids = HashSet::new();
    if let Some(ts) = tasks {
        summary.tasks_count = ts.len();
        for (i, item) in ts.iter().enumerate() {
            let p = format!("{}.tasks[{}]", data_path, i);
            let Some(obj) = item.as_object() else {
                push_issue(&mut issues, "INVALID_ENTITY", IssueSeverity::Technical, p, "آیتم کار باید آبجکت باشد.");
                continue;
            };
            if let Some(id) = require_non_empty_str(obj, "id", &p, &mut issues) {
                if !task_ids.insert(id.to_string()) {
                    push_issue(&mut issues, "DUPLICATE_ID", IssueSeverity::Technical, format!("{}.id", p), "شناسه کار تکراری است.");
                }
            }
            require_non_empty_str(obj, "title", &p, &mut issues);
            require_non_empty_str(obj, "createdAt", &p, &mut issues);
            require_non_empty_str(obj, "updatedAt", &p, &mut issues);

            if let Some(cid) = require_non_empty_str(obj, "categoryId", &p, &mut issues) {
                if !cat_ids.contains(cid) {
                    push_issue(&mut issues, "ORPHAN_REFERENCE", IssueSeverity::Technical, format!("{}.categoryId", p), "شناسه دسته‌بندی کار نامعتبر یا حذف‌شده است.");
                }
            }

            if let Some(pid_val) = obj.get("projectId") {
                if !pid_val.is_null() {
                    match pid_val.as_str() {
                        Some(pid) if proj_ids.contains(pid) => {}
                        _ => push_issue(&mut issues, "ORPHAN_REFERENCE", IssueSeverity::Technical, format!("{}.projectId", p), "شناسه پروژه ارجاع‌شده وجود ندارد."),
                    }
                }
            }

            for dkey in ["dateISO", "recurrenceStartISO", "recurrenceEndISO"] {
                if let Some(dv) = obj.get(dkey) {
                    if !dv.is_null() {
                        match dv.as_str() {
                            Some(ds) if is_valid_gregorian_iso(ds) => {}
                            _ => push_issue(&mut issues, "INVALID_DATE_ISO", IssueSeverity::Technical, format!("{}.{}", p, dkey), format!("تاریخ میلادی ایزو ({}) نامعتبر است (نباید شمسی یا خارج از بازه باشد).", dkey)),
                        }
                    }
                }
            }

            let start_min = match obj.get("startTime") {
                None | Some(Value::Null) => None,
                Some(Value::String(s)) => match parse_hhmm(s) {
                    Some(m) => Some(m),
                    None => {
                        push_issue(&mut issues, "INVALID_TIME", IssueSeverity::Technical, format!("{}.startTime", p), "فرمت ساعت شروع (HH:mm) نامعتبر است.");
                        None
                    }
                },
                _ => {
                    push_issue(&mut issues, "INVALID_TIME", IssueSeverity::Technical, format!("{}.startTime", p), "ساعت شروع باید رشته باشد.");
                    None
                }
            };

            let end_min = match obj.get("endTime") {
                None | Some(Value::Null) => None,
                Some(Value::String(s)) => match parse_hhmm(s) {
                    Some(m) => Some(m),
                    None => {
                        push_issue(&mut issues, "INVALID_TIME", IssueSeverity::Technical, format!("{}.endTime", p), "فرمت ساعت پایان (HH:mm) نامعتبر است.");
                        None
                    }
                },
                _ => {
                    push_issue(&mut issues, "INVALID_TIME", IssueSeverity::Technical, format!("{}.endTime", p), "ساعت پایان باید رشته باشد.");
                    None
                }
            };

            if let (Some(s), Some(e)) = (start_min, end_min) {
                if e <= s {
                    push_issue(&mut issues, "INVALID_TIME_RANGE", IssueSeverity::Technical, format!("{}.endTime", p), "ساعت پایان باید پس از ساعت شروع باشد.");
                }
            }

            match obj.get("priority").and_then(Value::as_str) {
                Some("high" | "medium" | "low") => {}
                _ => push_issue(&mut issues, "INVALID_ENUM", IssueSeverity::Technical, format!("{}.priority", p), "مقدار اولویت کار نامعتبر است."),
            }

            match obj.get("energyLevel").and_then(Value::as_str) {
                Some("deep" | "medium" | "light") => {}
                _ => push_issue(&mut issues, "INVALID_ENUM", IssueSeverity::Technical, format!("{}.energyLevel", p), "مقدار سطح انرژی کار نامعتبر است."),
            }

            if let Some(sub_val) = obj.get("subtasks") {
                if !sub_val.is_array() {
                    push_issue(&mut issues, "INVALID_TYPE", IssueSeverity::Technical, format!("{}.subtasks", p), "فیلد زیرکارها باید آرایه باشد.");
                }
            }
            if let Some(tags_val) = obj.get("tags") {
                if !tags_val.is_array() {
                    push_issue(&mut issues, "INVALID_TYPE", IssueSeverity::Technical, format!("{}.tags", p), "فیلد برچسب‌ها باید آرایه باشد.");
                }
            }

            if let Some(loc_val) = obj.get("locationOrLink").and_then(Value::as_str) {
                if !validate_url_or_location(loc_val) {
                    push_issue(&mut issues, "XSS_OR_UNSAFE_URI", IssueSeverity::Security, format!("{}.locationOrLink", p), "نشانی در فیلد مکان یا پیوند فقط می‌تواند با «http://» یا «https://» آغاز شود.");
                }
            }

            if let Some(rr_val) = obj.get("rrule") {
                if !rr_val.is_null() {
                    match rr_val.as_str() {
                        Some(rr) if is_valid_rrule(rr) => {}
                        _ => push_issue(&mut issues, "INVALID_RRULE", IssueSeverity::Technical, format!("{}.rrule", p), "قانون تکرار RRULE نامعتبر است."),
                    }
                }
            }
        }
    }

    let mut habit_ids = HashSet::new();
    if let Some(hbs) = habits {
        summary.habits_count = hbs.len();
        for (i, item) in hbs.iter().enumerate() {
            let p = format!("{}.habits[{}]", data_path, i);
            let Some(obj) = item.as_object() else {
                push_issue(&mut issues, "INVALID_ENTITY", IssueSeverity::Technical, p, "عادت باید آبجکت باشد.");
                continue;
            };
            if let Some(id) = require_non_empty_str(obj, "id", &p, &mut issues) {
                if !habit_ids.insert(id.to_string()) {
                    push_issue(&mut issues, "DUPLICATE_ID", IssueSeverity::Technical, format!("{}.id", p), "شناسه عادت تکراری است.");
                }
            }
            require_non_empty_str(obj, "title", &p, &mut issues);
            if let Some(cid) = require_non_empty_str(obj, "categoryId", &p, &mut issues) {
                if !cat_ids.contains(cid) {
                    push_issue(&mut issues, "ORPHAN_REFERENCE", IssueSeverity::Technical, format!("{}.categoryId", p), "شناسه دسته‌بندی عادت نامعتبر است.");
                }
            }
            if obj.contains_key("streak") {
                push_issue(&mut issues, "FORBIDDEN_STATIC_STREAK", IssueSeverity::Technical, format!("{}.streak", p), "فیلد «streak» در مدل عادت مجاز نیست؛ پیوستگی به‌صورت پویا از «completedDates» محاسبه می‌شود.");
            }
            match obj.get("completedDates").and_then(Value::as_array) {
                Some(dates) => {
                    for (di, d) in dates.iter().enumerate() {
                        match d.as_str() {
                            Some(ds) if is_valid_gregorian_iso(ds) => {}
                            _ => push_issue(&mut issues, "INVALID_DATE_ISO", IssueSeverity::Technical, format!("{}.completedDates[{}]", p, di), "تاریخ تکمیل عادت باید ایزوی میلادی معتبر باشد."),
                        }
                    }
                }
                None => push_issue(&mut issues, "MISSING_COLLECTION", IssueSeverity::Technical, format!("{}.completedDates", p), "آرایهٔ «completedDates» برای عادت لازم است."),
            }
        }
    }

    let mut note_ids = HashSet::new();
    let mut active_note_dates = HashSet::new();
    if let Some(ns) = notes {
        summary.notes_count = ns.len();
        for (i, item) in ns.iter().enumerate() {
            let p = format!("{}.dailyNotes[{}]", data_path, i);
            let Some(obj) = item.as_object() else {
                push_issue(&mut issues, "INVALID_ENTITY", IssueSeverity::Technical, p, "یادداشت باید آبجکت باشد.");
                continue;
            };
            if let Some(id) = require_non_empty_str(obj, "id", &p, &mut issues) {
                if !note_ids.insert(id.to_string()) {
                    push_issue(&mut issues, "DUPLICATE_ID", IssueSeverity::Technical, format!("{}.id", p), "شناسه یادداشت تکراری است.");
                }
            }
            if let Some(date_s) = require_non_empty_str(obj, "dateISO", &p, &mut issues) {
                if !is_valid_gregorian_iso(date_s) {
                    push_issue(&mut issues, "INVALID_DATE_ISO", IssueSeverity::Technical, format!("{}.dateISO", p), "تاریخ یادداشت باید ایزوی میلادی معتبر باشد.");
                } else if obj.get("deletedAt").map(|v| v.is_null()).unwrap_or(true) && !active_note_dates.insert(date_s.to_string()) {
                    push_issue(&mut issues, "DUPLICATE_NOTE_DATE", IssueSeverity::Technical, format!("{}.dateISO", p), "برای یک تاریخ میلادی بیش از یک یادداشت فعال ثبت شده است.");
                }
            }
            match obj.get("mood").and_then(Value::as_u64) {
                Some(m) if (1..=5).contains(&m) => {}
                _ => push_issue(&mut issues, "INVALID_MOOD", IssueSeverity::Technical, format!("{}.mood", p), "امتیاز رضایت روزانه باید عددی بین ۱ تا ۵ باشد."),
            }
        }
    }

    if let Some(ls) = logs {
        summary.logs_count = ls.len();
        let mut log_ids = HashSet::new();
        for (i, item) in ls.iter().enumerate() {
            let p = format!("{}.pomodoroLogs[{}]", data_path, i);
            let Some(obj) = item.as_object() else {
                push_issue(&mut issues, "INVALID_ENTITY", IssueSeverity::Technical, p, "لاگ پومودورو باید آبجکت باشد.");
                continue;
            };
            if let Some(id) = require_non_empty_str(obj, "id", &p, &mut issues) {
                if !log_ids.insert(id.to_string()) {
                    push_issue(&mut issues, "DUPLICATE_ID", IssueSeverity::Technical, format!("{}.id", p), "شناسه لاگ پومودورو تکراری است.");
                }
            }
            if let Some(date_s) = require_non_empty_str(obj, "dateISO", &p, &mut issues) {
                if !is_valid_gregorian_iso(date_s) {
                    push_issue(&mut issues, "INVALID_DATE_ISO", IssueSeverity::Technical, format!("{}.dateISO", p), "تاریخ لاگ پومودورو نامعتبر است.");
                }
            }
            match obj.get("minutes").and_then(Value::as_u64) {
                Some(m) if (1..=1440).contains(&m) => {}
                _ => push_issue(&mut issues, "INVALID_MINUTES", IssueSeverity::Technical, format!("{}.minutes", p), "مدت دقیقه لاگ پومودورو نامعتبر است."),
            }
        }
    }

    let ok = issues.is_empty();
    let integrity_status = if !ok {
        "rejected"
    } else if summary.signed_envelope {
        "verified"
    } else {
        "unsigned-valid"
    };

    NativeValidationReport {
        ok,
        integrity_status: integrity_status.to_string(),
        duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
        summary,
        issues,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn valid_raw_data() -> Value {
        json!({
            "version": 3,
            "exportedAt": "2026-12-03T10:00:00.000Z",
            "categories": [
                { "id": "cat-1", "name": "فنی", "color": "#38bdf8", "icon": "Code2", "order": 0, "createdAt": "2026-12-01T00:00:00Z", "updatedAt": "2026-12-01T00:00:00Z", "deletedAt": null }
            ],
            "projects": [],
            "tasks": [
                {
                    "id": "task-1",
                    "title": "بررسی معماری ALTA",
                    "description": "",
                    "categoryId": "cat-1",
                    "projectId": null,
                    "subtasks": [],
                    "dateISO": "2026-12-03",
                    "isAllDay": false,
                    "startTime": "09:00",
                    "endTime": "10:30",
                    "estimatedMinutes": 90,
                    "actualMinutes": 0,
                    "priority": "high",
                    "energyLevel": "deep",
                    "isUrgent": true,
                    "isImportant": true,
                    "isTop3": true,
                    "timeOfDay": "day",
                    "tags": ["#rust"],
                    "locationOrLink": "https://github.com/XAXL14/ALTA",
                    "completed": false,
                    "rolloverCount": 0,
                    "order": 0,
                    "rrule": "FREQ=WEEKLY;BYDAY=SA,MO",
                    "createdAt": "2026-12-01T00:00:00Z",
                    "updatedAt": "2026-12-01T00:00:00Z",
                    "deletedAt": null
                }
            ],
            "habits": [
                { "id": "hab-1", "title": "ورزش صبحگاهی", "categoryId": "cat-1", "completedDates": ["2026-12-02", "2026-12-03"], "targetPerWeek": 5, "createdAt": "2026-12-01T00:00:00Z", "updatedAt": "2026-12-01T00:00:00Z", "deletedAt": null }
            ],
            "dailyNotes": [
                { "id": "note-1", "dateISO": "2026-12-03", "content": "عالی پیش رفت", "mood": 5, "createdAt": "2026-12-01T00:00:00Z", "updatedAt": "2026-12-01T00:00:00Z", "deletedAt": null }
            ],
            "pomodoroLogs": [
                { "id": "log-1", "taskId": "task-1", "categoryId": "cat-1", "dateISO": "2026-12-03", "minutes": 25, "createdAt": "2026-12-03T09:25:00Z", "updatedAt": "2026-12-03T09:25:00Z", "deletedAt": null }
            ],
            "smartFilters": []
        })
    }

    #[test]
    fn accepts_valid_signed_envelope() {
        let env = sign_export_json_native(valid_raw_data(), 3, "2026-12-03T10:00:00Z".into()).unwrap();
        let raw = serde_json::to_string(&env).unwrap();
        let rep = validate_import_json_native(&raw);
        assert!(rep.ok, "unexpected issues: {:?}", rep.issues);
        assert_eq!(rep.integrity_status, "verified");
        assert_eq!(rep.summary.tasks_count, 1);
    }

    #[test]
    fn rejects_checksum_tamper() {
        let mut env = sign_export_json_native(valid_raw_data(), 3, "2026-12-03T10:00:00Z".into()).unwrap();
        env.sha256 = "deadbeef".repeat(8);
        let raw = serde_json::to_string(&env).unwrap();
        let rep = validate_import_json_native(&raw);
        assert!(!rep.ok);
        assert!(rep.issues.iter().any(|i| i.code == "CHECKSUM_MISMATCH" && i.severity == IssueSeverity::Security));
    }

    #[test]
    fn rejects_prototype_pollution_and_xss_and_bidi() {
        let mut data = valid_raw_data();
        data["tasks"][0]["title"] = json!("<script>alert(1)</script>");
        data["tasks"][0]["locationOrLink"] = json!("javascript:alert(1)");
        let raw = format!(
            "{{\"categories\":{},\"projects\":[],\"tasks\":{},\"habits\":[],\"dailyNotes\":[],\"pomodoroLogs\":[],\"__proto__\":{{\"polluted\":true}}}}",
            serde_json::to_string(&data["categories"]).unwrap(),
            serde_json::to_string(&data["tasks"]).unwrap()
        );
        let rep = validate_import_json_native(&raw);
        assert!(!rep.ok);
        assert!(rep.issues.iter().any(|i| i.code == "PROTOTYPE_POLLUTION_KEY"));
        assert!(rep.issues.iter().any(|i| i.code == "XSS_OR_UNSAFE_URI"));

        let mut bidi_data = valid_raw_data();
        bidi_data["tasks"][0]["description"] = json!("text \u{202E} spoofing");
        let rep2 = validate_import_json_native(&serde_json::to_string(&bidi_data).unwrap());
        assert!(!rep2.ok);
        assert!(rep2.issues.iter().any(|i| i.code == "CONTROL_OR_BIDI_CHAR"));
    }

    #[test]
    fn rejects_non_gregorian_bad_times_orphans_and_static_streak() {
        let mut data = valid_raw_data();
        data["tasks"][0]["dateISO"] = json!("1405-10-09");
        data["tasks"][0]["startTime"] = json!("14:00");
        data["tasks"][0]["endTime"] = json!("13:00");
        data["tasks"][0]["categoryId"] = json!("missing-cat");
        data["tasks"][0]["rrule"] = json!("FREQ=UNKNOWN");
        data["habits"][0]["streak"] = json!(5);
        let rep = validate_import_json_native(&serde_json::to_string(&data).unwrap());
        assert!(!rep.ok);
        let codes: Vec<_> = rep.issues.iter().map(|i| i.code.as_str()).collect();
        assert!(codes.contains(&"INVALID_DATE_ISO"));
        assert!(codes.contains(&"INVALID_TIME_RANGE"));
        assert!(codes.contains(&"ORPHAN_REFERENCE"));
        assert!(codes.contains(&"INVALID_RRULE"));
        assert!(codes.contains(&"FORBIDDEN_STATIC_STREAK"));
    }

    #[test]
    fn rejects_deep_nesting() {
        let nested = "[".repeat(40) + &"]".repeat(40);
        let rep = validate_import_json_native(&nested);
        assert!(!rep.ok);
        assert_eq!(rep.issues[0].code, "NESTING_TOO_DEEP");
    }
}
