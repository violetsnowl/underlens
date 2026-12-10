use reqwest::header::{HeaderMap, HeaderName, HeaderValue, AUTHORIZATION, CONTENT_TYPE};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProxyRequest {
    pub base_url: String,
    pub api_key: String,
    pub payload: Value,
    pub timeout_secs: Option<u64>,
    pub extra_headers: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProxyResponse {
    pub ok: bool,
    pub status: u16,
    pub latency_ms: u128,
    pub body: Value,
    pub error: Option<String>,
}

fn normalize_completions_url(base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    if trimmed.ends_with("/chat/completions") {
        trimmed.to_string()
    } else {
        format!("{trimmed}/chat/completions")
    }
}

fn build_headers(api_key: &str, extra: &Option<HashMap<String, String>>) -> Result<HeaderMap, String> {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    if !api_key.trim().is_empty() {
        let auth = format!("Bearer {}", api_key.trim());
        headers.insert(
            AUTHORIZATION,
            HeaderValue::from_str(&auth).map_err(|e| format!("无效 API Key 字符: {e}"))?,
        );
    }
    if let Some(map) = extra {
        for (k, v) in map {
            if k.trim().is_empty() {
                continue;
            }
            let name = HeaderName::from_bytes(k.trim().as_bytes())
                .map_err(|e| format!("无效请求头名称 {k}: {e}"))?;
            let val = HeaderValue::from_str(v.trim())
                .map_err(|e| format!("无效请求头值 {k}: {e}"))?;
            headers.insert(name, val);
        }
    }
    Ok(headers)
}

#[tauri::command]
pub async fn ai_chat_completion(request: AiProxyRequest) -> Result<AiProxyResponse, String> {
    let url = normalize_completions_url(&request.base_url);
    let timeout = Duration::from_secs(request.timeout_secs.unwrap_or(45).clamp(5, 180));
    let headers = build_headers(&request.api_key, &request.extra_headers)?;

    let client = reqwest::Client::builder()
        .timeout(timeout)
        .build()
        .map_err(|e| format!("构建 HTTP 客户端失败: {e}"))?;

    let start = Instant::now();
    let resp = client
        .post(&url)
        .headers(headers)
        .json(&request.payload)
        .send()
        .await;

    let latency_ms = start.elapsed().as_millis();

    match resp {
        Ok(r) => {
            let status = r.status().as_u16();
            let ok = r.status().is_success();
            let raw_text = r.text().await.unwrap_or_default();
            let body: Value = serde_json::from_str(&raw_text)
                .unwrap_or_else(|_| json!({ "rawText": raw_text }));
            let error = if ok {
                None
            } else {
                Some(
                    body["error"]["message"]
                        .as_str()
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("HTTP {status}: {}", raw_text.chars().take(240).collect::<String>())),
                )
            };
            Ok(AiProxyResponse {
                ok,
                status,
                latency_ms,
                body,
                error,
            })
        }
        Err(e) => Ok(AiProxyResponse {
            ok: false,
            status: 0,
            latency_ms,
            body: Value::Null,
            error: Some(format!("网络请求失败: {e}")),
        }),
    }
}

#[tauri::command]
pub async fn ai_ping_provider(
    base_url: String,
    api_key: String,
    model: String,
    extra_headers: Option<HashMap<String, String>>,
) -> Result<AiProxyResponse, String> {
    let payload = json!({
        "model": model,
        "messages": [
            { "role": "user", "content": "ping" }
        ],
        "max_tokens": 4,
        "temperature": 0
    });
    ai_chat_completion(AiProxyRequest {
        base_url,
        api_key,
        payload,
        timeout_secs: Some(20),
        extra_headers,
    })
    .await
}
