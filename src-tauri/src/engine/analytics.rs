use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeCategoryInput {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeTaskActivityInput {
    pub category_id: String,
    pub completed: bool,
    pub estimated_minutes: u32,
    pub completed_date_iso: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeHabitInput {
    pub id: String,
    pub category_id: String,
    pub completed_dates: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePomodoroInput {
    pub category_id: Option<String>,
    pub date_iso: String,
    pub minutes: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeNoteMoodInput {
    pub date_iso: String,
    pub mood: u8,
    pub has_content: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelYearNativeRequest {
    pub year_start_iso: String,
    pub year_end_iso: String,
    pub task_counts: HashMap<String, u32>,
    pub habits: Vec<NativeHabitInput>,
    pub logs: Vec<NativePomodoroInput>,
    pub notes: Vec<NativeNoteMoodInput>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelYearNativeResponse {
    pub duration_ms: f64,
    pub score_by_iso: HashMap<String, u32>,
    pub mood_by_iso: HashMap<String, u8>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsNativeRequest {
    pub categories: Vec<NativeCategoryInput>,
    pub tasks: Vec<NativeTaskActivityInput>,
    pub habits: Vec<NativeHabitInput>,
    pub logs: Vec<NativePomodoroInput>,
    pub start_iso: String,
    pub end_iso: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LifeBalanceNativePillar {
    pub category_id: String,
    pub name: String,
    pub color: String,
    pub score: u32,
    pub completed_tasks: u32,
    pub focus_minutes: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsNativeResponse {
    pub duration_ms: f64,
    pub total_focus_minutes: u32,
    pub best_habit_streak_estimate: usize,
    pub balance_index: u32,
    pub pillars: Vec<LifeBalanceNativePillar>,
}

pub fn compute_pixel_year_native_sync(req: PixelYearNativeRequest) -> PixelYearNativeResponse {
    let t0 = std::time::Instant::now();
    let mut scores = req.task_counts;
    let mut moods: HashMap<String, u8> = HashMap::new();

    for l in &req.logs {
        if l.date_iso >= req.year_start_iso && l.date_iso <= req.year_end_iso {
            *scores.entry(l.date_iso.clone()).or_insert(0) += 1;
        }
    }
    for h in &req.habits {
        let unique: HashSet<&String> = h.completed_dates.iter().collect();
        for d in unique {
            if *d >= req.year_start_iso && *d <= req.year_end_iso {
                *scores.entry((*d).clone()).or_insert(0) += 1;
            }
        }
    }
    for n in &req.notes {
        if n.date_iso >= req.year_start_iso && n.date_iso <= req.year_end_iso {
            if n.has_content {
                *scores.entry(n.date_iso.clone()).or_insert(0) += 1;
            }
            moods.insert(n.date_iso.clone(), n.mood);
        }
    }

    PixelYearNativeResponse {
        duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
        score_by_iso: scores,
        mood_by_iso: moods,
    }
}

pub fn compute_analytics_native_sync(req: AnalyticsNativeRequest) -> AnalyticsNativeResponse {
    let t0 = std::time::Instant::now();
    let mut task_done_by_cat: HashMap<String, u32> = HashMap::new();
    let mut focus_by_cat: HashMap<String, u32> = HashMap::new();
    let mut habit_hits_by_cat: HashMap<String, u32> = HashMap::new();
    let mut total_focus_minutes = 0u32;

    for t in &req.tasks {
        if t.completed {
            if let Some(d) = &t.completed_date_iso {
                if *d >= req.start_iso && *d <= req.end_iso {
                    *task_done_by_cat.entry(t.category_id.clone()).or_insert(0) += 1;
                }
            }
        }
    }

    for l in &req.logs {
        if l.date_iso >= req.start_iso && l.date_iso <= req.end_iso {
            total_focus_minutes += l.minutes;
            if let Some(cid) = &l.category_id {
                *focus_by_cat.entry(cid.clone()).or_insert(0) += l.minutes;
            }
        }
    }

    let mut best_habit_len = 0usize;
    for h in &req.habits {
        let mut count_in_range = 0u32;
        for d in &h.completed_dates {
            if *d >= req.start_iso && *d <= req.end_iso {
                count_in_range += 1;
            }
        }
        if count_in_range > 0 {
            *habit_hits_by_cat.entry(h.category_id.clone()).or_insert(0) += count_in_range;
        }
        best_habit_len = best_habit_len.max(h.completed_dates.len());
    }

    let mut raw_scores: Vec<(usize, f64, u32, u32)> = Vec::with_capacity(req.categories.len());
    let mut max_raw = 25.0f64;
    for (idx, c) in req.categories.iter().enumerate() {
        let done = *task_done_by_cat.get(&c.id).unwrap_or(&0);
        let mins = *focus_by_cat.get(&c.id).unwrap_or(&0);
        let habs = *habit_hits_by_cat.get(&c.id).unwrap_or(&0);
        let raw = (done as f64) * 12.0 + (mins as f64) * 0.4 + (habs as f64) * 10.0;
        if raw > max_raw {
            max_raw = raw;
        }
        raw_scores.push((idx, raw, done, mins));
    }

    let pillars: Vec<LifeBalanceNativePillar> = raw_scores
        .into_iter()
        .map(|(idx, raw, done, mins)| {
            let cat = &req.categories[idx];
            LifeBalanceNativePillar {
                category_id: cat.id.clone(),
                name: cat.name.clone(),
                color: cat.color.clone(),
                score: ((raw / max_raw) * 100.0).round().clamp(0.0, 100.0) as u32,
                completed_tasks: done,
                focus_minutes: mins,
            }
        })
        .collect();

    let n = pillars.len().max(1) as f64;
    let mean = pillars.iter().map(|p| p.score as f64).sum::<f64>() / n;
    let avg_dev = pillars
        .iter()
        .map(|p| (p.score as f64 - mean).abs())
        .sum::<f64>()
        / n;
    let balance_index = (100.0 - avg_dev * 1.4).round().clamp(0.0, 100.0) as u32;

    AnalyticsNativeResponse {
        duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
        total_focus_minutes,
        best_habit_streak_estimate: best_habit_len,
        balance_index,
        pillars,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aggregates_pixel_year_and_balance() {
        let mut counts = HashMap::new();
        counts.insert("2026-12-03".to_string(), 2);
        let px = compute_pixel_year_native_sync(PixelYearNativeRequest {
            year_start_iso: "2026-03-21".to_string(),
            year_end_iso: "2027-03-20".to_string(),
            task_counts: counts,
            habits: vec![NativeHabitInput {
                id: "h1".into(),
                category_id: "c1".into(),
                completed_dates: vec!["2026-12-03".into()],
            }],
            logs: vec![NativePomodoroInput {
                category_id: Some("c1".into()),
                date_iso: "2026-12-03".into(),
                minutes: 25,
            }],
            notes: vec![NativeNoteMoodInput {
                date_iso: "2026-12-03".into(),
                mood: 5,
                has_content: true,
            }],
        });
        assert_eq!(px.score_by_iso.get("2026-12-03"), Some(&5));
        assert_eq!(px.mood_by_iso.get("2026-12-03"), Some(&5));
    }
}
