//! A trava da Ânima: com o poder ligado e um jogo offline na hora errada, ela
//! congela o jogo (SIGSTOP nos processos que a Steam abriu para ele) e põe a
//! janela do Tanden por cima de tudo, em tela cheia, até a dívida ser paga.
//! Depois solta (SIGCONT) e devolve a janela ao normal.
//!
//! Segurança antes de tudo: a lista do que foi congelado fica num arquivo, e o
//! app solta tudo ao sair e ao abrir (se ele caiu com o jogo congelado, o jogo
//! volta na próxima abertura). SIGCONT num processo que não está parado não faz
//! nada, então soltar a mais nunca estraga nada.
//!
//! No Windows não há SIGSTOP: lá só a janela trava (por cima, em tela cheia).

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Runtime};

/// PIDs congelados agora.
static CONGELADOS: Mutex<Vec<i32>> = Mutex::new(Vec::new());

fn arquivo<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("trava-congelados.txt"))
}

#[cfg(target_os = "linux")]
mod sinal {
    extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
        fn getpid() -> i32;
    }
    // iguais em x86_64 e aarch64
    pub const PARA: i32 = 19; // SIGSTOP
    pub const CONTINUA: i32 = 18; // SIGCONT
    pub fn enviar(pid: i32, sig: i32) -> bool {
        // SAFETY: kill(2) só recebe inteiros; pid > 1 evita grupo de processos e o init
        pid > 1 && unsafe { kill(pid, sig) } == 0
    }
    pub fn eu() -> i32 {
        // SAFETY: getpid(2) não falha
        unsafe { getpid() }
    }
}

/// Os processos do jogo: os que têm `SteamAppId=<appid>` no ambiente (o jogo, o
/// wine/proton, o runtime). Nunca o próprio Tanden nem o cliente da Steam.
#[cfg(target_os = "linux")]
fn pids_do_jogo(appid: u32) -> Vec<i32> {
    let eu = sinal::eu();
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir("/proc") else { return out };
    for e in rd.flatten() {
        let Some(pid) = e.file_name().to_str().and_then(|s| s.parse::<i32>().ok()) else { continue };
        if pid <= 1 || pid == eu {
            continue;
        }
        let comm = std::fs::read_to_string(e.path().join("comm")).unwrap_or_default();
        let comm = comm.trim();
        if comm == "steam" || comm.starts_with("steamwebhelper") || comm.starts_with("tanden") {
            continue;
        }
        if let Ok(env) = std::fs::read(e.path().join("environ")) {
            if crate::steam::appid_do_environ(&env) == Some(appid) {
                out.push(pid);
            }
        }
    }
    out
}

fn guardar<R: Runtime>(app: &AppHandle<R>, pids: &[i32]) {
    if let Some(a) = arquivo(app) {
        if pids.is_empty() {
            let _ = std::fs::remove_file(a);
        } else {
            if let Some(d) = a.parent() {
                let _ = std::fs::create_dir_all(d);
            }
            let _ = std::fs::write(a, pids.iter().map(|p| p.to_string()).collect::<Vec<_>>().join("\n"));
        }
    }
}

/// Solta tudo o que estiver congelado (agora e de uma sessão que caiu). Devolve quantos.
pub fn soltar_tudo<R: Runtime>(app: &AppHandle<R>) -> usize {
    let mut pids: Vec<i32> = CONGELADOS.lock().map(|mut v| std::mem::take(&mut *v)).unwrap_or_default();
    if let Some(a) = arquivo(app) {
        if let Ok(t) = std::fs::read_to_string(&a) {
            pids.extend(t.lines().filter_map(|l| l.trim().parse::<i32>().ok()));
        }
    }
    pids.sort_unstable();
    pids.dedup();
    #[cfg(target_os = "linux")]
    for &p in &pids {
        sinal::enviar(p, sinal::CONTINUA);
    }
    guardar(app, &[]);
    pids.len()
}

fn janela<R: Runtime>(app: &AppHandle<R>, travada: bool) {
    if let Some(w) = app.get_webview_window("main") {
        if travada {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_always_on_top(true);
            let _ = w.set_fullscreen(true);
            let _ = w.set_focus();
        } else {
            let _ = w.set_fullscreen(false);
            let _ = w.set_always_on_top(false);
        }
    }
}

/// Congela o jogo e trava a janela. Devolve quantos processos pararam (0 no Windows,
/// ou se o jogo não foi achado: a janela trava mesmo assim).
#[tauri::command]
pub fn trava_congelar<R: Runtime>(app: AppHandle<R>, appid: u32) -> Result<usize, String> {
    if appid == 0 {
        return Err("sem jogo".into());
    }
    #[allow(unused_mut)]
    let mut parados: Vec<i32> = Vec::new();
    #[cfg(target_os = "linux")]
    for p in pids_do_jogo(appid) {
        if sinal::enviar(p, sinal::PARA) {
            parados.push(p);
        }
    }
    let todos = {
        let mut v = CONGELADOS.lock().map_err(|e| e.to_string())?;
        v.extend(parados.iter().copied());
        v.clone()
    };
    // grava antes de travar a janela: se o app cair daqui em diante, a próxima abertura solta
    guardar(&app, &todos);
    janela(&app, true);
    Ok(parados.len())
}

/// Solta o jogo e devolve a janela ao normal.
#[tauri::command]
pub fn trava_soltar<R: Runtime>(app: AppHandle<R>) -> usize {
    let n = soltar_tudo(&app);
    janela(&app, false);
    n
}

#[cfg(test)]
mod testes {
    #[cfg(target_os = "linux")]
    #[test]
    fn congela_e_solta_so_o_jogo() {
        let mut filho = std::process::Command::new("sleep").arg("30").env("SteamAppId", "737373").spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(150));
        let pids = super::pids_do_jogo(737373);
        assert_eq!(pids, vec![filho.id() as i32]);
        assert!(super::pids_do_jogo(737374).is_empty());
        assert!(super::sinal::enviar(pids[0], super::sinal::PARA));
        std::thread::sleep(std::time::Duration::from_millis(100));
        let st = std::fs::read_to_string(format!("/proc/{}/stat", pids[0])).unwrap();
        // o estado vem depois do ")" do nome: T = parado
        assert!(st.rsplit(')').next().unwrap().trim_start().starts_with('T'), "{st}");
        assert!(super::sinal::enviar(pids[0], super::sinal::CONTINUA));
        std::thread::sleep(std::time::Duration::from_millis(100));
        let st = std::fs::read_to_string(format!("/proc/{}/stat", pids[0])).unwrap();
        assert!(!st.rsplit(')').next().unwrap().trim_start().starts_with('T'), "{st}");
        let _ = filho.kill();
        let _ = filho.wait();
    }
}
