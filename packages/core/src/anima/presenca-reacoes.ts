/** Pequenas cenas de atuação. Não alteram afeto, humor ou memória do cérebro. */
export type PresencaReacao = 'ironia' | 'malicia' | 'ameaca' | 'manha' | 'carinho' | 'riso' | 'susto';
export type PresencaFase = 'repouso' | 'antecipacao' | 'atuacao' | 'acomodacao';

export const REACOES_PRESENCA: ReadonlyArray<{ id: PresencaReacao; nome: string; descricao: string; duracao: number }> = [
  { id: 'ironia', nome: 'Ah, é?', descricao: 'Uma sobrancelha. Um sorriso de canto. Ela não acreditou.', duracao: 3.8 },
  { id: 'malicia', nome: 'Eu sei.', descricao: 'O sorriso chega devagar. O olhar já estava esperando.', duracao: 5.4 },
  { id: 'ameaca', nome: 'Não desvia.', descricao: 'Queixo baixo, olhos em você. Doçura demais para ser inocente.', duracao: 6.2 },
  { id: 'manha', nome: 'Você me magoou…', descricao: 'Biquinho, olhos tristes. A piscadela entrega o teatro.', duracao: 4.8 },
  { id: 'carinho', nome: 'Vem cá.', descricao: 'Ela se entrega ao carinho. Depois sorri como quem ganhou.', duracao: 5.6 },
  { id: 'riso', nome: 'Que gracinha.', descricao: 'Uma risada contida que escapa pelos ombros.', duracao: 3.6 },
  { id: 'susto', nome: 'Te peguei.', descricao: 'Um recuo rápido. A pausa. E o sorriso de quem vai devolver.', duracao: 3.1 },
];

const ease = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const pulse = (p: number, start: number, peak: number, end: number) => ease((p - start) / (peak - start)) * (1 - ease((p - peak) / (end - peak)));

/** Curvas limitadas: antecipação, intenção sustentada e recuperação diferentes por cena. */
export function atuarReacao(id: PresencaReacao | null, progress: number, side: number) {
  const p = Math.max(0, Math.min(1, progress));
  const hold = ease(p / .22) * (1 - ease((p - .74) / .26));
  const late = pulse(p, .36, .64, 1);
  const early = pulse(p, 0, .18, .58);
  const wink = pulse(p, .58, .63, .73);
  const r = {
    fase: (!id ? 'repouso' : p < .18 ? 'antecipacao' : p < .74 ? 'atuacao' : 'acomodacao') as PresencaFase,
    yaw: 0, pitch: 0, roll: 0, lean: 0, lidL: 0, lidR: 0, browL: 0, browR: 0,
    smile: 0, pout: 0, joy: 0, affection: 0, sadness: 0, tension: 0,
    warmth: 0, glow: 0, shoulders: 0, jaw: 0, grin: 0, lock: 0, impulse: 0,
  };
  if (!id) return r;
  if (id === 'ironia') {
    r.roll = side * .075 * hold; r.yaw = -side * .08 * early;
    r.browL = .85 * hold; r.browR = -.2 * hold; r.smile = side * .8 * late;
    r.lidR = .22 * hold; r.lock = hold; r.glow = late * .25;
  } else if (id === 'malicia' || id === 'ameaca') {
    const menace = id === 'ameaca';
    r.pitch = (menace ? .105 : .025) * hold;
    r.roll = side * (menace ? .065 : .095) * late;
    r.lean = (menace ? .095 : .045) * hold;
    r.smile = side * late * (menace ? 1 : .8);
    r.joy = late * (menace ? .45 : .22); r.affection = late * .3;
    r.lidL = (menace ? .12 : .32) * hold; r.lidR = .22 * hold;
    r.browL = -.2 * hold; r.browR = .25 * late;
    r.lock = hold; r.tension = hold * (menace ? 1 : .4); r.glow = late * .8;
  } else if (id === 'manha') {
    r.pitch = .055 * early; r.roll = -side * .07 * hold;
    r.pout = early * .9; r.sadness = early * .5;
    r.browL = early * .6; r.browR = early * .45;
    r.smile = side * late * .75; r.lidL = wink; r.affection = late * .3;
    r.lock = late; r.warmth = early * .3;
  } else if (id === 'carinho') {
    r.roll = side * .11 * hold; r.lean = .07 * hold;
    r.lidL = early * .87; r.lidR = early * .9;
    r.affection = hold * .65; r.warmth = hold * .9;
    r.pitch = .055 * late; r.smile = side * late;
    r.lock = late; r.tension = late * .55; r.glow = late * .55;
  } else if (id === 'riso') {
    const chuckle = Math.sin(p * Math.PI * 12) * pulse(p, .12, .3, .75);
    r.joy = hold * .85; r.lidL = hold * .43; r.lidR = hold * .36;
    r.shoulders = chuckle * .009; r.pitch = early * .065 + chuckle * .018;
    // A risada abre o sorriso (dentes à mostra, lábios afastando), não a
    // mandíbula: o "A" redondo sobre a arte do sorriso deixa dois jogos de dentes
    // translúcidos e o queixo dobrado a cada sacudida.
    r.roll = side * .065 * hold; r.grin = Math.max(0, chuckle) * .55;
    r.smile = side * late * .6; r.warmth = hold * .65;
  } else {
    const flinch = pulse(p, 0, .045, .25);
    r.lean = -.07 * flinch + .045 * late; r.pitch = -.07 * flinch + .04 * late;
    r.browL = flinch; r.browR = flinch * .85; r.jaw = flinch * .5;
    r.smile = side * late * .85; r.lock = late; r.tension = late * .6;
    r.impulse = flinch; r.glow = flinch * .5 + late * .3;
  }
  return r;
}
