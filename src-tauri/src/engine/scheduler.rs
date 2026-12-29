use serde::{Deserialize, Serialize};

const TIMELINE_START_MINUTES: i32 = 6 * 60;
const TIMELINE_END_MINUTES: i32 = 24 * 60;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleTaskInput {
    pub id: String,
    pub is_all_day: bool,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub estimated_minutes: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledBlockLayout {
    pub id: String,
    pub start_minutes: i32,
    pub end_minutes: i32,
    pub column_index: usize,
    pub column_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleFreeGap {
    pub start_minutes: i32,
    pub end_minutes: i32,
    pub duration_minutes: i32,
    pub start_time: String,
    pub end_time: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeScheduleResponse {
    pub duration_ms: f64,
    pub blocks: Vec<ScheduledBlockLayout>,
    pub free_gaps: Vec<ScheduleFreeGap>,
    pub conflict_pairs: Vec<(String, String)>,
}

fn parse_hhmm(s: &str) -> Option<i32> {
    if s.len() != 5 || &s[2..3] != ":" {
        return None;
    }
    let h = s[0..2].parse::<i32>().ok()?;
    let m = s[3..5].parse::<i32>().ok()?;
    if (0..=23).contains(&h) && (0..=59).contains(&m) {
        Some(h * 60 + m)
    } else {
        None
    }
}

fn fmt_hhmm(mins: i32) -> String {
    let c = mins.clamp(0, 23 * 60 + 59);
    format!("{:02}:{:02}", c / 60, c % 60)
}

pub fn analyze_schedule_native_sync(tasks: Vec<ScheduleTaskInput>) -> AnalyzeScheduleResponse {
    let t0 = std::time::Instant::now();
    let mut events: Vec<(String, i32, i32)> = tasks
        .into_iter()
        .filter(|t| !t.is_all_day)
        .filter_map(|t| {
            let s = parse_hhmm(t.start_time.as_deref()?)?;
            let e_raw = t
                .end_time
                .as_deref()
                .and_then(parse_hhmm)
                .unwrap_or_else(|| s + t.estimated_minutes.max(15));
            let s_clamped = s.max(TIMELINE_START_MINUTES);
            let e_clamped = e_raw.min(TIMELINE_END_MINUTES).max(s_clamped + 15);
            Some((t.id, s_clamped, e_clamped))
        })
        .collect();

    events.sort_by(|a, b| a.1.cmp(&b.1).then(a.2.cmp(&b.2)));

    let mut conflict_pairs: Vec<(String, String)> = Vec::new();
    for i in 0..events.len() {
        for j in (i + 1)..events.len() {
            if events[j].1 >= events[i].2 {
                break;
            }
            conflict_pairs.push((events[i].0.clone(), events[j].0.clone()));
        }
    }

    // Connected clusters for side-by-side non-overlapping columns
    let mut clusters: Vec<Vec<(String, i32, i32, usize)>> = Vec::new();
    let mut curr: Vec<(String, i32, i32, usize)> = Vec::new();
    let mut cluster_end = -1i32;

    for (id, s, e) in &events {
        if curr.is_empty() || *s < cluster_end {
            curr.push((id.clone(), *s, *e, 0));
            cluster_end = cluster_end.max(*e);
        } else {
            clusters.push(curr);
            curr = vec![(id.clone(), *s, *e, 0)];
            cluster_end = *e;
        }
    }
    if !curr.is_empty() {
        clusters.push(curr);
    }

    let mut blocks: Vec<ScheduledBlockLayout> = Vec::with_capacity(events.len());
    for mut cl in clusters {
        let mut col_ends: Vec<i32> = Vec::new();
        for item in &mut cl {
            if let Some(pos) = col_ends.iter().position(|&ce| ce <= item.1) {
                col_ends[pos] = item.2;
                item.3 = pos;
            } else {
                item.3 = col_ends.len();
                col_ends.push(item.2);
            }
        }
        let col_count = col_ends.len().max(1);
        for item in cl {
            blocks.push(ScheduledBlockLayout {
                id: item.0,
                start_minutes: item.1,
                end_minutes: item.2,
                column_index: item.3,
                column_count: col_count,
            });
        }
    }

    // Contiguous free gaps within [08:00, 22:00]
    let win_start = 8 * 60;
    let win_end = 22 * 60;
    let mut occupied: Vec<(i32, i32)> = events
        .iter()
        .map(|(_, s, e)| ((*s).max(win_start), (*e).min(win_end)))
        .filter(|(s, e)| e > s)
        .collect();
    occupied.sort_by_key(|x| x.0);

    let mut merged: Vec<(i32, i32)> = Vec::new();
    for iv in occupied {
        if let Some(prev) = merged.last_mut() {
            if iv.0 <= prev.1 {
                prev.1 = prev.1.max(iv.1);
                continue;
            }
        }
        merged.push(iv);
    }

    let mut free_gaps = Vec::new();
    let mut cursor = win_start;
    for (s, e) in merged {
        if s - cursor >= 30 {
            free_gaps.push(ScheduleFreeGap {
                start_minutes: cursor,
                end_minutes: s,
                duration_minutes: s - cursor,
                start_time: fmt_hhmm(cursor),
                end_time: fmt_hhmm(s),
            });
        }
        cursor = cursor.max(e);
    }
    if win_end - cursor >= 30 {
        free_gaps.push(ScheduleFreeGap {
            start_minutes: cursor,
            end_minutes: win_end,
            duration_minutes: win_end - cursor,
            start_time: fmt_hhmm(cursor),
            end_time: fmt_hhmm(win_end),
        });
    }

    AnalyzeScheduleResponse {
        duration_ms: t0.elapsed().as_secs_f64() * 1000.0,
        blocks,
        free_gaps,
        conflict_pairs,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_overlapping_columns_and_gaps() {
        let out = analyze_schedule_native_sync(vec![
            ScheduleTaskInput {
                id: "a".into(),
                is_all_day: false,
                start_time: Some("09:00".into()),
                end_time: Some("11:00".into()),
                estimated_minutes: 120,
            },
            ScheduleTaskInput {
                id: "b".into(),
                is_all_day: false,
                start_time: Some("10:00".into()),
                end_time: Some("12:00".into()),
                estimated_minutes: 120,
            },
        ]);
        assert_eq!(out.conflict_pairs.len(), 1);
        assert_eq!(out.blocks[0].column_count, 2);
        assert!(!out.free_gaps.is_empty());
    }
}
