//! O motor da voz: um modelo de linguagem (GGUF) rodando pelo llama.cpp numa
//! thread só dele, no próprio aparelho, sem internet.
//!
//! - Um modelo carregado por vez. Carregar leva segundos, então ele fica na
//!   memória entre as mensagens e é solto depois de alguns minutos parado
//!   (no celular, 2 a 3 GB presos sem uso fazem o sistema matar o app).
//! - O começo da conversa que não mudou desde a última resposta não é
//!   processado de novo: o cache KV continua de onde parou.
//! - A resposta sai aos pedaços (`token`), em UTF-8 inteiro, e segura o fim que
//!   ainda pode virar uma das sequências de parada.
//!
//! Sem Tauri aqui: a sonda de qualidade do PC compila este arquivo sozinho.

use std::num::NonZeroU32;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use llama_cpp_2::context::params::LlamaContextParams;
use llama_cpp_2::context::LlamaContext;
use llama_cpp_2::llama_backend::LlamaBackend;
use llama_cpp_2::llama_batch::LlamaBatch;
use llama_cpp_2::model::params::LlamaModelParams;
use llama_cpp_2::model::{LlamaChatMessage, LlamaModel};
use llama_cpp_2::sampling::LlamaSampler;
use llama_cpp_2::token::LlamaToken;
use serde::{Deserialize, Serialize};

/// Tamanho da janela de contexto. O núcleo corta a conversa para caber com folga.
pub const N_CTX: u32 = 2048;
const N_BATCH: usize = 512;
/// Sem mensagem por este tempo, o modelo sai da memória.
const SOLTAR_DEPOIS: Duration = Duration::from_secs(4 * 60);

#[derive(Clone, Debug, Deserialize)]
pub struct Mensagem {
    pub role: String,
    pub content: String,
}

fn max_tokens_padrao() -> u32 {
    160
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pedido {
    pub mensagens: Vec<Mensagem>,
    /// texto que já abre a resposta dela; o modelo continua daí
    #[serde(default)]
    pub comeco: String,
    #[serde(default = "max_tokens_padrao")]
    pub max_tokens: u32,
    pub temperatura: f32,
    pub top_p: f32,
    pub min_p: f32,
    /// penalidade de repetição (1 = desligada)
    pub repeticao: f32,
    /// a resposta para antes de qualquer uma destas
    #[serde(default)]
    pub parar: Vec<String>,
    #[serde(default)]
    pub semente: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Resultado {
    pub texto: String,
    pub tokens_prompt: u32,
    /// quantos tokens do começo vieram do cache (não foram processados de novo)
    pub reaproveitados: u32,
    pub tokens_gerados: u32,
    pub ms_carregar: u64,
    pub ms_prompt: u64,
    pub ms_gerar: u64,
    /// "fim" (o modelo encerrou), "parada" (sequência de parada), "tamanho" ou "parado"
    pub motivo: String,
}

pub type Token = Box<dyn FnMut(&str) + Send>;

enum Trabalho {
    Gerar { modelo: PathBuf, pedido: Pedido, token: Token, fim: Sender<Result<Resultado, String>> },
    Soltar,
    Carregado(Sender<Option<PathBuf>>),
}

pub struct Motor {
    tx: Mutex<Sender<Trabalho>>,
    parar: Arc<AtomicBool>,
}

static MOTOR: OnceLock<Motor> = OnceLock::new();

/// O motor (a thread nasce na primeira chamada).
pub fn motor() -> &'static Motor {
    MOTOR.get_or_init(|| {
        let (tx, rx) = channel();
        let parar = Arc::new(AtomicBool::new(false));
        let p = parar.clone();
        std::thread::Builder::new()
            .name("anima-voz".into())
            // o llama.cpp usa bastante pilha ao carregar alguns modelos
            .stack_size(8 * 1024 * 1024)
            .spawn(move || trabalhar(rx, p))
            .expect("thread da voz");
        Motor { tx: Mutex::new(tx), parar }
    })
}

impl Motor {
    /// Gera uma resposta (bloqueia até terminar; chame fora da thread da interface).
    pub fn gerar(&self, modelo: PathBuf, pedido: Pedido, token: Token) -> Result<Resultado, String> {
        let (fim, rx) = channel();
        self.parar.store(false, Ordering::SeqCst);
        self.tx
            .lock()
            .map_err(|_| "motor da voz travado".to_string())?
            .send(Trabalho::Gerar { modelo, pedido, token, fim })
            .map_err(|_| "o motor da voz parou".to_string())?;
        rx.recv().map_err(|_| "o motor da voz parou no meio".to_string())?
    }

    /// Interrompe a resposta em andamento (ela devolve o que já tinha escrito).
    pub fn parar(&self) {
        self.parar.store(true, Ordering::SeqCst);
    }

    /// Tira o modelo da memória agora.
    pub fn soltar(&self) {
        if let Ok(tx) = self.tx.lock() {
            let _ = tx.send(Trabalho::Soltar);
        }
    }

    /// O modelo que está na memória, se houver.
    pub fn carregado(&self) -> Option<PathBuf> {
        let (tx, rx) = channel();
        self.tx.lock().ok()?.send(Trabalho::Carregado(tx)).ok()?;
        rx.recv_timeout(Duration::from_millis(300)).ok().flatten()
    }
}

/// Núcleos para a conta. No celular, só os grandes ajudam: os pequenos atrasam
/// todo mundo (cada passo espera a thread mais lenta).
fn threads() -> i32 {
    let n = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    let t = if cfg!(target_os = "android") { n.clamp(2, 4) } else { (n / 2).clamp(2, 8) };
    t as i32
}

fn trabalhar(rx: Receiver<Trabalho>, parar: Arc<AtomicBool>) {
    let backend = match LlamaBackend::init() {
        Ok(mut b) => {
            b.void_logs();
            Some(b)
        }
        Err(_) => None,
    };
    let mut proximo: Option<Trabalho> = None;
    loop {
        let t = match proximo.take() {
            Some(t) => t,
            None => match rx.recv() {
                Ok(t) => t,
                Err(_) => return,
            },
        };
        let (caminho, t) = match t {
            Trabalho::Soltar => continue,
            Trabalho::Carregado(r) => {
                let _ = r.send(None);
                continue;
            }
            Trabalho::Gerar { ref modelo, .. } => (modelo.clone(), t),
        };
        let Some(backend) = backend.as_ref() else {
            responder_erro(t, "o llama.cpp não iniciou neste aparelho");
            continue;
        };
        let t0 = Instant::now();
        let model = match LlamaModel::load_from_file(backend, &caminho, &LlamaModelParams::default()) {
            Ok(m) => m,
            Err(e) => {
                responder_erro(t, &format!("não consegui abrir o modelo: {e}"));
                continue;
            }
        };
        let n = threads();
        let params = LlamaContextParams::default()
            .with_n_ctx(NonZeroU32::new(N_CTX))
            .with_n_batch(N_BATCH as u32)
            .with_n_threads(n)
            .with_n_threads_batch(n);
        let mut ctx = match model.new_context(backend, params) {
            Ok(c) => c,
            Err(e) => {
                responder_erro(t, &format!("sem memória para o modelo: {e}"));
                continue;
            }
        };
        let mut ms_carregar = t0.elapsed().as_millis() as u64;
        let mut cache: Vec<LlamaToken> = Vec::new();
        let mut atual = Some(t);
        loop {
            let t = match atual.take() {
                Some(t) => t,
                None => match rx.recv_timeout(SOLTAR_DEPOIS) {
                    Ok(t) => t,
                    Err(RecvTimeoutError::Timeout) => break,
                    Err(RecvTimeoutError::Disconnected) => return,
                },
            };
            match t {
                Trabalho::Soltar => break,
                Trabalho::Carregado(r) => {
                    let _ = r.send(Some(caminho.clone()));
                }
                Trabalho::Gerar { ref modelo, .. } if *modelo != caminho => {
                    proximo = Some(t);
                    break;
                }
                Trabalho::Gerar { pedido, mut token, fim, .. } => {
                    let r = gerar(&model, &mut ctx, &mut cache, &pedido, &mut *token, &parar).map(|mut r| {
                        r.ms_carregar = ms_carregar;
                        r
                    });
                    ms_carregar = 0;
                    if r.is_err() {
                        // um erro no meio pode deixar o cache pela metade
                        ctx.clear_kv_cache();
                        cache.clear();
                    }
                    let _ = fim.send(r);
                }
            }
        }
    }
}

/// O formato de conversa do Gemma 4 (`<|turn>papel ... <turn|>`), sem pensamento.
fn gemma4(p: &Pedido) -> String {
    let mut s = String::new();
    for m in &p.mensagens {
        let papel = match m.role.as_str() {
            "assistant" => "model",
            "system" | "developer" => "system",
            _ => "user",
        };
        s.push_str("<|turn>");
        s.push_str(papel);
        s.push('\n');
        s.push_str(m.content.trim());
        s.push_str("<turn|>\n");
    }
    s.push_str("<|turn>model\n");
    s
}

fn responder_erro(t: Trabalho, erro: &str) {
    if let Trabalho::Gerar { fim, .. } = t {
        let _ = fim.send(Err(erro.to_string()));
    }
}

/// O texto exato que vai ao modelo: o formato de conversa que vem dentro do
/// próprio arquivo (Gemma, ChatML/Qwen, Llama…), aberto para a resposta dela.
pub fn montar(model: &LlamaModel, p: &Pedido) -> Result<String, String> {
    let tmpl = model.chat_template(None).map_err(|_| "o modelo não traz o formato de conversa".to_string())?;
    let msgs = p
        .mensagens
        .iter()
        .map(|m| LlamaChatMessage::new(m.role.clone(), m.content.clone()))
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let texto_tmpl = tmpl.to_str().unwrap_or("");
    let mut s = match model.apply_chat_template(&tmpl, &msgs, true) {
        Ok(s) => s,
        // formatos novos que o llama.cpp ainda não reconhece pelo molde
        Err(_) if texto_tmpl.contains("<|turn>") => gemma4(p),
        Err(e) => return Err(format!("formato de conversa: {e}")),
    };
    // modelos que "pensam" antes (Qwen 3/3.5): pensamento vazio, direto à resposta
    if tmpl.to_str().is_ok_and(|t| t.contains("<think>")) && !s.contains("<think>") {
        s.push_str("<think>\n\n</think>\n\n");
    }
    s.push_str(&p.comeco);
    Ok(s)
}

fn gerar(
    model: &LlamaModel,
    ctx: &mut LlamaContext<'_>,
    cache: &mut Vec<LlamaToken>,
    p: &Pedido,
    token: &mut dyn FnMut(&str),
    parar: &AtomicBool,
) -> Result<Resultado, String> {
    let prompt = montar(model, p)?;
    let vocab = model.vocab();
    let toks = vocab.tokenize(prompt.as_bytes(), true, true);
    if toks.is_empty() {
        return Err("conversa vazia".into());
    }
    let max = p.max_tokens as usize;
    if toks.len() + max > N_CTX as usize {
        return Err(format!("conversa longa demais para o modelo ({} tokens)", toks.len()));
    }

    // o que já está no cache e não mudou fica; o resto sai
    let mut comum = cache.iter().zip(&toks).take_while(|(a, b)| a == b).count();
    if comum == toks.len() {
        comum -= 1; // precisa de ao menos um token novo para ter a próxima palavra
    }
    if comum < cache.len() {
        // modelos recorrentes/híbridos não cortam no meio: aí recomeça do zero
        let ok = ctx.clear_kv_cache_seq(Some(0), Some(comum as u32), None).unwrap_or(false);
        if !ok {
            ctx.clear_kv_cache();
            comum = 0;
        }
        cache.truncate(comum);
    }

    let t0 = Instant::now();
    let mut batch = LlamaBatch::new(N_BATCH, 1);
    let mut i = comum;
    while i < toks.len() {
        if parar.load(Ordering::SeqCst) {
            return Err("parado".into());
        }
        batch.clear();
        let fim = (i + N_BATCH).min(toks.len());
        for (k, &t) in toks[i..fim].iter().enumerate() {
            let pos = i + k;
            batch.add(t, pos as i32, &[0], pos == toks.len() - 1).map_err(|e| e.to_string())?;
        }
        ctx.decode(&mut batch).map_err(|e| format!("o modelo engasgou: {e}"))?;
        cache.extend_from_slice(&toks[i..fim]);
        i = fim;
    }
    let ms_prompt = t0.elapsed().as_millis() as u64;

    let mut sampler = LlamaSampler::chain_simple([
        LlamaSampler::penalties(model.n_vocab(), 64, p.repeticao.max(1.0), 0.0, 0.0),
        LlamaSampler::top_k(40),
        LlamaSampler::top_p(p.top_p.clamp(0.05, 1.0), 1),
        LlamaSampler::min_p(p.min_p.clamp(0.0, 0.5), 1),
        LlamaSampler::temp(p.temperatura.max(0.01)),
        LlamaSampler::dist(if p.semente == 0 { rand::random() } else { p.semente }),
    ]);

    let t1 = Instant::now();
    let max_parada = p.parar.iter().map(|s| s.len()).max().unwrap_or(0);
    let mut saida = String::new();
    let mut pendente: Vec<u8> = Vec::new();
    let mut emitido = 0usize;
    let mut gerados = 0usize;
    let mut motivo = "fim";
    let mut idx = batch.n_tokens() - 1;
    let mut pos = toks.len();
    loop {
        if parar.load(Ordering::SeqCst) {
            motivo = "parado";
            break;
        }
        if gerados >= max {
            motivo = "tamanho";
            break;
        }
        let tok = sampler.sample(ctx, idx);
        if vocab.is_eog(tok) {
            break;
        }
        gerados += 1;
        pendente.extend(vocab.token_to_piece(tok, false, None));
        let valido = match std::str::from_utf8(&pendente) {
            Ok(s) => s.len(),
            Err(e) => e.valid_up_to(),
        };
        if valido > 0 {
            let pedaco: Vec<u8> = pendente.drain(..valido).collect();
            saida.push_str(&String::from_utf8_lossy(&pedaco));
            if let Some(corte) = p.parar.iter().filter(|s| !s.is_empty()).filter_map(|s| saida.find(s.as_str())).min() {
                saida.truncate(corte);
                motivo = "parada";
                break;
            }
            // segura o fim que ainda pode virar uma sequência de parada
            let mut seguro = saida.len().saturating_sub(max_parada);
            while !saida.is_char_boundary(seguro) {
                seguro -= 1;
            }
            if seguro > emitido {
                token(&saida[emitido..seguro]);
                emitido = seguro;
            }
        }
        batch.clear();
        batch.add(tok, pos as i32, &[0], true).map_err(|e| e.to_string())?;
        ctx.decode(&mut batch).map_err(|e| format!("o modelo engasgou: {e}"))?;
        cache.push(tok);
        pos += 1;
        idx = 0;
    }
    if saida.len() > emitido {
        token(&saida[emitido..]);
    }
    Ok(Resultado {
        texto: saida,
        tokens_prompt: toks.len() as u32,
        reaproveitados: comum as u32,
        tokens_gerados: gerados as u32,
        ms_carregar: 0,
        ms_prompt,
        ms_gerar: t1.elapsed().as_millis() as u64,
        motivo: motivo.into(),
    })
}
