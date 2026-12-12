/*
 * O cérebro da Ânima (ver cerebro.ts para o caminho de uma mensagem).
 * Exportado como namespace (`cerebro.pensar`, `cerebro.rotina`…) para não
 * brigar com nomes do resto do núcleo.
 */
export { pensar, segmentar, depoisDaAcao, registrarCarinho, cumprirAdiado, quietaAte, lembrancaParecida, quandoFoiDito, PARECIDO } from './cerebro';
export { espelhar, conjugar } from './espelho';
export { converter, datas, pascoa, type Conversao, type RespostaData } from './capacidades';
export { seguimento, fatoDoDito, type Seguimento, type TipoSeguimento } from './seguimento';
export { registrarFala, registrarMensagem, ultimoDela, mensagemAnterior, assuntoRecente, ditoPrincipal, prefixos } from './dialogo';
export { DIALOGO } from './gramatica-dialogo';
export type { Acao, CtxCerebro, Ocorrencia, Pensamento, ResultadoAcao } from './cerebro';
export { rotina, broncaDeTela, eventoCriado, type Poderes } from './rotina';
export { escreverNoMundo, type EscritoMundo, type GeneroEscrito, type MundoInfo } from './escrita';
export { capitulo, CAPITULOS, diasJuntos } from './arco';
export { montarGrafo, deducoes, entenderConsulta, responderConsulta, type Tripla } from './grafo';
export { decidir, motivos, type Decisao, type Desfecho, type Fator } from './vontade';
export { entenderPedido, COMANDOS, type ComandoId, type Pedido, type EventoPedido } from './comandos';
export { sentido, type Sentido, type Categoria } from './semantica';
export { candidatosNota, casarComando, duracaoMs, formulaDado, telaDe, type ComandoApp } from './entidades';
export { normalizar, Lexico, distancia, radical, type Texto } from './texto';
export { sentimento, type Sentimento } from './sentimento';
export { calcular, derivar, numeroExtenso } from './numeros';
export { classificar, modeloPadrao, usarModelo, lexicoBase, amostrar, prepararRede, redePadrao, usarRede, sentido as sentidoDaFrase } from './modelo';
export { carregarRede, preverComRede, vetorDaRede, semelhanca, type Rede } from './rede';
export { PAPO, opcoesDaEscolha } from './papo';
export { treinar, avaliar, calibrar, carregar, serializar, prever, indices, type Modelo, type Previsao } from './classificador';
export { gerarCorpus, ROTULOS, GRAMATICA, SLOTS } from './corpus';
export { lerMemoriaCerebro, novaMemoriaCerebro, type MemoriaCerebro, type Pendencia, type Turno, type Dito } from './memoria';
export { reagirJogo, problemaDoJogo, sono, rival, ROTINA_PADRAO, type JogoAtual, type Rotina, type ProblemaJogo, type ReacaoJogo, type CtxJogo } from './jogos';
export { lerJanela, reagirWeb, contarWeb, saiuDoAdulto, type Pagina, type CategoriaWeb } from './web';
export { reagirMusica, contarFaixa, estiloDe, artistaFavorito, type Faixa, type EstiloMusica, type ReacaoMusica } from './musica';
export {
  entenderMine, responderMine, reagirMine, tickMine, falarMine, paginasDe, itemDoTermo, nomeDoItem, nomeDoMob, biomaDe, limparChat, linhasDePlaca, faltaDe, relativo, ladoDe, rumoDe, minerioDe,
  type EstadoMine, type AcaoMine, type PedidoMine, type MsgParaMine, type EventoMine, type CtxMine, type RespostaMine, type Recurso, type MotivoPlaca,
  type AlvoFaro, type Brincadeira,
} from './minecraft';
export {
  CATALOGO_EXIGE, adiarExige, exigir, responderExige, verExige, tickExige, podeExigir, exigenciasPossiveis, ouviu as ouviuMine, fugiu as fugiuMine, tapa as tapaMine,
  forcaTapa, nivelEquip, modeloExige, ESPERA_RESPOSTA, type IdExige, type ExigeAtiva, type Plano as PlanoMine,
} from './mine-exige';
export { entenderCaca, mobDoTermo, mobDoId, alvoEmPalavras, plural as pluralMob, TODOS as TODOS_CACA, type Mob, type PedidoCaca, type TipoMob } from './caca';
