//! A voz da Ânima no próprio aparelho (PC ou celular), sem internet: o modelo
//! de linguagem roda pelo llama.cpp (`motor.rs`); o núcleo monta a conversa e
//! confere a saída. Aqui: baixar o modelo, guardar, gerar.
//!
//! O modelo mora em `<dados do app>/voz/`, fora do cofre de propósito: são
//! gigabytes que não podem ir para a sincronização. Baixar é sempre um pedido
//! explícito da pessoa (na tela da Ânima), só de huggingface.co, com retomada
//! e conferência do SHA-256.

pub mod motor;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, Runtime};

static CANCELAR_DOWNLOAD: AtomicBool = AtomicBool::new(false);
static BAIXANDO: AtomicBool = AtomicBool::new(false);

fn pasta<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let p = app.path().app_data_dir().map_err(|e| e.to_string())?.join("voz");
    std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}

/// Só nomes simples de arquivo .gguf (nada de caminho).
fn arquivo_valido(nome: &str) -> Result<&str, String> {
    let ok = nome.ends_with(".gguf")
        && nome.len() < 120
        && nome.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        && !nome.starts_with('.');
    ok.then_some(nome).ok_or_else(|| format!("nome de modelo inválido: {nome}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModeloNoAparelho {
    arquivo: String,
    bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstadoVoz {
    modelos: Vec<ModeloNoAparelho>,
    /// arquivo carregado na memória agora
    carregado: Option<String>,
    baixando: bool,
    /// download interrompido: arquivo e quanto já veio
    parcial: Option<ModeloNoAparelho>,
}

#[tauri::command]
pub fn voz_estado<R: Runtime>(app: AppHandle<R>) -> Result<EstadoVoz, String> {
    let dir = pasta(&app)?;
    let mut modelos = Vec::new();
    let mut parcial = None;
    for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
        let nome = e.file_name().to_string_lossy().to_string();
        let bytes = e.metadata().map(|m| m.len()).unwrap_or(0);
        if let Some(base) = nome.strip_suffix(".parte") {
            parcial = Some(ModeloNoAparelho { arquivo: base.to_string(), bytes });
        } else if nome.ends_with(".gguf") {
            modelos.push(ModeloNoAparelho { arquivo: nome, bytes });
        }
    }
    let carregado = motor::motor()
        .carregado()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_string()));
    Ok(EstadoVoz { modelos, carregado, baixando: BAIXANDO.load(Ordering::SeqCst), parcial })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progresso {
    feito: u64,
    total: u64,
    /// "baixando", "conferindo" ou "pronto"
    fase: &'static str,
}

/// Baixa um modelo (retoma de onde parou) e confere o SHA-256 antes de aceitar.
#[tauri::command]
pub async fn voz_baixar<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    arquivo: String,
    bytes: u64,
    sha256: String,
    on_progresso: Channel<Progresso>,
) -> Result<(), String> {
    let arquivo = arquivo_valido(&arquivo)?.to_string();
    let u = url::Url::parse(&url).map_err(|_| "endereço inválido".to_string())?;
    if u.scheme() != "https" || u.host_str() != Some("huggingface.co") {
        return Err("só baixo modelos do huggingface.co".into());
    }
    if BAIXANDO.swap(true, Ordering::SeqCst) {
        return Err("já tem um download em andamento".into());
    }
    CANCELAR_DOWNLOAD.store(false, Ordering::SeqCst);
    let r = baixar(&app, u, &arquivo, bytes, &sha256, &on_progresso).await;
    BAIXANDO.store(false, Ordering::SeqCst);
    r
}

async fn baixar<R: Runtime>(
    app: &AppHandle<R>,
    url: url::Url,
    arquivo: &str,
    bytes: u64,
    sha256: &str,
    on_progresso: &Channel<Progresso>,
) -> Result<(), String> {
    use std::io::{Read, Write};
    let dir = pasta(app)?;
    let fim = dir.join(arquivo);
    let parte = dir.join(format!("{arquivo}.parte"));
    // o que já veio entra no hash antes de continuar
    let mut hash = Sha256::new();
    let mut feito: u64 = 0;
    if let Ok(mut f) = std::fs::File::open(&parte) {
        let mut buf = vec![0u8; 1 << 20];
        loop {
            let n = f.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            hash.update(&buf[..n]);
            feito += n as u64;
        }
    }
    if bytes > 0 && feito > bytes {
        let _ = std::fs::remove_file(&parte);
        hash = Sha256::new();
        feito = 0;
    }
    let cliente = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    if bytes == 0 || feito < bytes {
        let mut req = cliente.get(url);
        if feito > 0 {
            req = req.header(reqwest::header::RANGE, format!("bytes={feito}-"));
        }
        let mut resp = req.send().await.map_err(|e| format!("sem conexão: {e}"))?;
        if feito > 0 && resp.status() != reqwest::StatusCode::PARTIAL_CONTENT {
            // o servidor ignorou a retomada: recomeça
            hash = Sha256::new();
            feito = 0;
        }
        let resp_ok = resp.status().is_success();
        if !resp_ok {
            return Err(format!("o servidor respondeu {}", resp.status()));
        }
        let mut f = std::fs::OpenOptions::new()
            .create(true)
            .append(feito > 0)
            .write(true)
            .truncate(feito == 0)
            .open(&parte)
            .map_err(|e| e.to_string())?;
        let mut ultimo = 0u64;
        while let Some(pedaco) = resp.chunk().await.map_err(|e| format!("a conexão caiu: {e}"))? {
            if CANCELAR_DOWNLOAD.load(Ordering::SeqCst) {
                return Err("cancelado".into());
            }
            f.write_all(&pedaco).map_err(|e| format!("sem espaço no aparelho? {e}"))?;
            hash.update(&pedaco);
            feito += pedaco.len() as u64;
            if feito - ultimo >= 4 << 20 {
                ultimo = feito;
                let _ = on_progresso.send(Progresso { feito, total: bytes, fase: "baixando" });
            }
        }
        f.flush().map_err(|e| e.to_string())?;
    }
    let _ = on_progresso.send(Progresso { feito, total: bytes, fase: "conferindo" });
    if bytes > 0 && feito != bytes {
        return Err(format!("veio incompleto ({feito} de {bytes} bytes); tente de novo para continuar"));
    }
    let h = format!("{:x}", hash.finalize());
    if !sha256.is_empty() && !h.eq_ignore_ascii_case(sha256) {
        let _ = std::fs::remove_file(&parte);
        return Err("o arquivo veio corrompido (o SHA-256 não bate); apaguei, baixe de novo".into());
    }
    std::fs::rename(&parte, &fim).map_err(|e| e.to_string())?;
    let _ = on_progresso.send(Progresso { feito, total: bytes, fase: "pronto" });
    Ok(())
}

#[tauri::command]
pub fn voz_cancelar_download() {
    CANCELAR_DOWNLOAD.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub fn voz_apagar<R: Runtime>(app: AppHandle<R>, arquivo: String) -> Result<(), String> {
    let arquivo = arquivo_valido(&arquivo)?;
    motor::motor().soltar();
    let dir = pasta(&app)?;
    for p in [dir.join(arquivo), dir.join(format!("{arquivo}.parte"))] {
        if p.exists() {
            std::fs::remove_file(&p).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Gera a resposta dela; os pedaços chegam por `on_token` enquanto ela "digita".
#[tauri::command]
pub async fn voz_gerar<R: Runtime>(
    app: AppHandle<R>,
    arquivo: String,
    pedido: motor::Pedido,
    on_token: Channel<String>,
) -> Result<motor::Resultado, String> {
    let caminho = pasta(&app)?.join(arquivo_valido(&arquivo)?);
    if !caminho.exists() {
        return Err("o modelo não está no aparelho".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        motor::motor().gerar(caminho, pedido, Box::new(move |t| {
            let _ = on_token.send(t.to_string());
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn voz_parar() {
    motor::motor().parar();
}

#[tauri::command]
pub fn voz_soltar() {
    motor::motor().soltar();
}
