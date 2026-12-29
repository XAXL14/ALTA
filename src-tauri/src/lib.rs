mod engine;

use engine::analytics::{
    compute_analytics_native_sync, compute_pixel_year_native_sync, AnalyticsNativeRequest,
    AnalyticsNativeResponse, PixelYearNativeRequest, PixelYearNativeResponse,
};
use engine::json_guard::{
    sign_export_json_native as sign_export_sync, validate_import_json_native as validate_import_sync,
    NativeValidationReport, SignedExportEnvelope,
};
use engine::scheduler::{
    analyze_schedule_native_sync, AnalyzeScheduleResponse, ScheduleTaskInput,
};
use engine::search::{
    search_workspace_native_sync, SearchWorkspaceRequest, SearchWorkspaceResponse,
};
use serde_json::Value;

#[tauri::command]
async fn validate_import_json_native(raw_text: String) -> Result<NativeValidationReport, String> {
    tauri::async_runtime::spawn_blocking(move || validate_import_sync(&raw_text))
        .await
        .map_err(|e| format!("Native validation task join error: {}", e))
}

#[tauri::command]
async fn sign_export_json_native(
    data: Value,
    schema_version: u32,
    exported_at: String,
) -> Result<SignedExportEnvelope, String> {
    tauri::async_runtime::spawn_blocking(move || sign_export_sync(data, schema_version, exported_at))
        .await
        .map_err(|e| format!("Native export signing join error: {}", e))?
}

#[tauri::command]
async fn compute_analytics_native(
    request: AnalyticsNativeRequest,
) -> Result<AnalyticsNativeResponse, String> {
    tauri::async_runtime::spawn_blocking(move || compute_analytics_native_sync(request))
        .await
        .map_err(|e| format!("Native analytics join error: {}", e))
}

#[tauri::command]
async fn compute_pixel_year_native(
    request: PixelYearNativeRequest,
) -> Result<PixelYearNativeResponse, String> {
    tauri::async_runtime::spawn_blocking(move || compute_pixel_year_native_sync(request))
        .await
        .map_err(|e| format!("Native pixel-year join error: {}", e))
}

#[tauri::command]
async fn search_workspace_native(
    request: SearchWorkspaceRequest,
) -> Result<SearchWorkspaceResponse, String> {
    tauri::async_runtime::spawn_blocking(move || search_workspace_native_sync(request))
        .await
        .map_err(|e| format!("Native search join error: {}", e))
}

#[tauri::command]
async fn analyze_schedule_native(
    tasks: Vec<ScheduleTaskInput>,
) -> Result<AnalyzeScheduleResponse, String> {
    tauri::async_runtime::spawn_blocking(move || analyze_schedule_native_sync(tasks))
        .await
        .map_err(|e| format!("Native scheduler join error: {}", e))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            validate_import_json_native,
            sign_export_json_native,
            compute_analytics_native,
            compute_pixel_year_native,
            search_workspace_native,
            analyze_schedule_native
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
