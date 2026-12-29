use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchEntityItem {
    pub id: String,
    pub kind: String, // "task" | "project" | "habit" | "note"
    pub title: String,
    pub body: String,
    pub tags: Vec<String>,
    pub completed: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchWorkspaceRequest {
    pub query: String,
    pub items: Vec<SearchEntityItem>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchWorkspaceHit {
    pub id: String,
    pub kind: String,
    pub score: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchWorkspaceResponse {
    pub duration_ms: f64,
    pub normalized_query: String,
    pub hits: Vec<SearchWorkspaceHit>,
}

/// Normalizes Persian/Arabic characters, numerals, diacritics, and ZWNJ into a unified canonical index form.
pub fn normalize_persian(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut last_space = true;

    for ch in input.chars() {
        let mapped = match ch {
            // Arabic Yeh & Kaf -> Persian Yeh & Kaf
            '\u{064A}' | '\u{0649}' | '\u{0626}' => Some('ی'),
            '\u{0643}' => Some('ک'),
            '\u{0629}' => Some('ه'),
            '\u{0624}' => Some('و'),
            '\u{0622}' | '\u{0623}' | '\u{0625}' => Some('ا'),
            // Persian digits
            '۰'..='۹' => char::from_u32((ch as u32 - '۰' as u32) + '0' as u32),
            // Arabic-Indic digits
            '٠'..='٩' => char::from_u32((ch as u32 - '٠' as u32) + '0' as u32),
            // Strip Arabic diacritics & Tatweel
            '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{0640}' => None,
            // Collapse ZWNJ & whitespace
            '\u{200C}' | '\u{200D}' => Some(' '),
            c if c.is_whitespace() => Some(' '),
            c => Some(c),
        };

        if let Some(m) = mapped {
            if m == ' ' {
                if !last_space {
                    out.push(' ');
                    last_space = true;
                }
            } else {
                for lc in m.to_lowercase() {
                    out.push(lc);
                }
                last_space = false;
            }
        }
    }

    if out.ends_with(' ') {
        out.pop();
    }
    out
}

pub fn search_workspace_native_sync(req: SearchWorkspaceRequest) -> SearchWorkspaceResponse {
    let t0 = std::time::Instant::now();
    let limit = req.limit.unwrap_or(40).clamp(1, 200);
    let q_norm = normalize_persian(&req.query);
    let tokens: Vec<&str> = q_norm.split_whitespace().collect();

    if tokens.is_empty() {
        return SearchWorkspaceResponse {
            duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
            normalized_query: q_norm,
            hits: Vec::new(),
        };
    }

    let mut scored: Vec<SearchWorkspaceHit> = Vec::new();
    for item in &req.items {
        let t_norm = normalize_persian(&item.title);
        let b_norm = normalize_persian(&item.body);
        let tags_norm = normalize_persian(&item.tags.join(" "));

        let mut score = 0i32;
        let mut all_tokens_match = true;

        for tok in &tokens {
            let mut tok_hit = false;
            if t_norm == *tok {
                score += 120;
                tok_hit = true;
            } else if t_norm.starts_with(tok) {
                score += 80;
                tok_hit = true;
            } else if t_norm.contains(tok) {
                score += 55;
                tok_hit = true;
            }
            if tags_norm.contains(tok) {
                score += 45;
                tok_hit = true;
            }
            if b_norm.contains(tok) {
                score += 20;
                tok_hit = true;
            }
            if !tok_hit {
                all_tokens_match = false;
                break;
            }
        }

        if all_tokens_match && score > 0 {
            if !item.completed {
                score += 8;
            }
            scored.push(SearchWorkspaceHit {
                id: item.id.clone(),
                kind: item.kind.clone(),
                score,
            });
        }
    }

    scored.sort_by(|a, b| b.score.cmp(&a.score));
    scored.truncate(limit);

    SearchWorkspaceResponse {
        duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
        normalized_query: q_norm,
        hits: scored,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_arabic_variants_and_persian_digits() {
        assert_eq!(normalize_persian("كتاب‌خواني ۱۲"), "کتاب خوانی 12");
        let res = search_workspace_native_sync(SearchWorkspaceRequest {
            query: "كتاب 12".into(),
            limit: Some(10),
            items: vec![SearchEntityItem {
                id: "1".into(),
                kind: "task".into(),
                title: "کتاب‌خوانی روزانه ۱۲ صفحه".into(),
                body: "".into(),
                tags: vec![],
                completed: false,
            }],
        });
        assert_eq!(res.hits.len(), 1);
        assert_eq!(res.hits[0].id, "1");
    }
}
