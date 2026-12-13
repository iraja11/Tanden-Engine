/*
 * A fala que pressupõe uma situação só sai quando a situação apareceu.
 *
 * Muitas linhas de um grupo abrem com um fragmento que supõe o que aconteceu:
 * "doente? leva no veterinário.", "internado? me conta como tá.", "filhote
 * novo?!", "zerou? parabéns." Sorteadas para "meu cachorro morreu" ou "minha
 * mãe fez lasanha", soam como se ela não tivesse lido. Aqui: se o fragmento de
 * abertura (até 4 palavras antes de "?", "!" ou "...") tem palavra de
 * conteúdo, ela precisa aparecer (pelo começo da palavra) na conversa recente.
 * Se nenhuma linha do grupo sobra, o motor volta ao sorteio de sempre.
 */
import { dobrar } from './texto';

/** Palavras do fragmento que não dizem situação nenhuma. */
const GENERICAS = new Set(`
voce voces comigo contigo quem mais quer quero isso isto onde tudo hoje posso pode hora aqui esse essa este esta
assim bora ainda muito muita coisa minha meus minhas meu como quanto quando pouco conta sabia sabe lembra fala falou
tambem entao agora qual quais exatamente mesmo verdade todas todos alguma algum alguem nada demais olha cade anima
depois pergunta fazer saber outra outro cara real ding aaaa rapido rapidinho direitinho serio seria jura nossa gente
pronto vamos vem vinha sera hein hmmm ahhh aham eita oxe affs tipo nunca sempre jeito agorinha vida amor bebe nenem
dela dele elas eles nossa nosso fica ficou deixa olhe sorte certo certeza claro obvio mentira bobo boba vez vezes
dia noite tarde cedo semana mes ano coisinha mundo novo nova novos novas pessoa quer queria pode podia gostei ouvi
`.split(/\s+/).filter(Boolean));

const INICIO = /^([^.?!…{}]{2,40}?)(\?!?|!+|\.\.\.|…)(\s|$)/;

/** As palavras de conteúdo do fragmento que abre a linha (vazio: a linha não pressupõe nada). */
export function pressuposto(molde: string): string[] {
  const m = INICIO.exec(molde.trim());
  if (!m) return [];
  const ws = dobrar(m[1]!).match(/[a-z]+/g) ?? [];
  if (ws.length > 4) return [];
  return ws.filter((w) => w.length >= 4 && !GENERICAS.has(w));
}

/** Começo comparável: "zerou"/"zerei" → "zer", "internado"/"internada" → "inter". */
const chave = (w: string) => w.slice(0, Math.max(3, Math.min(5, w.length - 2)));

/**
 * O filtro das linhas para uma resposta a `frases` (a mensagem e as de pouco
 * antes): true se a linha não pressupõe nada, ou se o que ela pressupõe está nelas.
 */
export function cabeNaConversa(frases: string[]): (molde: string) => boolean {
  const ws = [...new Set(frases.flatMap((f) => dobrar(f).match(/[a-z]+/g) ?? []).filter((w) => w.length >= 3))];
  const casa = (p: string) => ws.some((w) => w.startsWith(chave(p)) || (w.length >= 5 && p.startsWith(chave(w))));
  return (molde) => {
    const ps = pressuposto(molde);
    return !ps.length || ps.some(casa);
  };
}
