/*
 * A gramática do contexto: a mesma mensagem muda de sentido conforme o que ela
 * acabou de dizer. "prova" depois de "amo. com todo o processador" é "prova que
 * me ama"; depois de "o que você tem amanhã?" é a prova da faculdade. "piorou"
 * depois de "e a gripe?" é doença; depois de "e sua vó?" é família.
 *
 * Cada quadro tem as falas dela (o contexto) e, para cada intenção, respostas
 * que naquele contexto querem dizer aquilo. A rede (rede.ts) lê a última fala
 * dela junto com a sua mensagem e aprende daqui a usar o contexto; o resto do
 * corpus entra com uma fala dela qualquer (ou nenhuma), para ela aprender
 * também que contexto sem relação não muda nada.
 *
 * Mesma sintaxe da gramática (corpus.ts). Só a rede usa: o modelo antigo
 * (bolsa de palavras) não vê contexto, e "prova" com dois rótulos só o
 * confundiria.
 *
 * NUNCA copie frases dos testes (fixtures/anima-contexto-cego.txt): ele mede
 * se a rede entendeu o contexto, não se decorou as frases.
 */
import { expandir, ruido, type Exemplo } from './corpus';

export interface QuadroContexto {
  /** o que ela disse antes (modelos) */
  ela: string[];
  /** grupos do cofre cujas falas reais vêm antes dessa resposta (o treino usa as falas de verdade, não só os modelos) */
  grupos?: string[];
  /** o que a sua resposta quer dizer, por intenção (modelos) */
  voce: Record<string, string[]>;
}

export const CONTEXTO: QuadroContexto[] = [
  // ------------------------------------------------------------ resultados
  {
    ela: ['e a prova, como foi[?]', 'como foi a prova (de|da) (cálculo|física|história|anatomia|inglês|química|estatística)[?]', 'já saiu a nota[?]', 'e aí, a prova[?] me conta tudo',
      'você fez a prova hoje, né[?] e aí[?]', 'saiu o resultado[?]', 'e o vestibular[?]', 'como foi no exame[?]', 'e a p2[?]'],
    voce: {
      conquistei: ['passei', 'passei!!!', 'passeeei', 'tirei (8|9|10|nove|dez|oito)', 'gabaritei', 'fui muito bem', 'arrasei', 'deu bom', 'mandei bem demais', 'passei raspando mas passei',
        'fechei a matéria', 'tirei a maior nota da sala', 'fui aprovado', 'fui aprovada', 'deu tudo certo'],
      'papo.fracasso': ['fui mal', 'fui péssimo', 'fui péssima', 'reprovei', 'tirei (2|3|zero|três|quatro)', 'bombei', 'deu ruim', 'nem quero falar disso', 'acho que reprovei', 'me ferrei',
        'zerei', 'não passei', 'fiquei de recuperação', 'errei quase tudo'],
    },
  },
  {
    ela: ['como foi a entrevista[?]', 'e a vaga[?] te chamaram[?]', 'conseguiu o emprego[?]', 'e o estágio, deu certo[?]', 'te responderam da vaga[?]', 'e a seleção[?]', 'e a bolsa[?] saiu[?]'],
    voce: {
      conquistei: ['me chamaram', 'consegui', 'consegui!!', 'fui aprovado', 'fui aprovada', 'deu certo', 'começo (segunda|amanhã|mês que vem)', 'passei pra próxima fase', 'me contrataram',
        'a vaga é minha', 'fui selecionado', 'fui selecionada'],
      'papo.fracasso': ['não me chamaram', 'não deu', 'fui reprovado', 'fui reprovada', 'escolheram outra pessoa', 'deu errado', 'nem me responderam', 'me cortaram', 'não fui selecionado',
        'não fui selecionada', 'pegaram outro'],
    },
  },
  {
    ela: ['e o jogo[?] ganhou[?]', 'como foi a partida[?]', 'e o campeonato[?]', 'seu time ganhou[?]', 'venceu aquela luta[?]', 'e o rank, subiu[?]', 'e a final[?]'],
    voce: {
      conquistei: ['ganhei', 'ganhamos', 'vencemos', 'subi de elo', 'fui campeão', 'fui campeã', 'ganhei de lavada', 'viramos no final', 'somos campeões'],
      'papo.fracasso': ['perdemos', 'levamos uma surra', 'tomamos de (3|três|cinco) a zero', 'caí de elo', 'perdi feio', 'fomos eliminados', 'nem chegamos na final', 'apanhamos'],
    },
  },
  // ------------------------------------------------------------ o dia
  {
    ela: ['como foi seu dia[?]', 'como foi o dia, amor[?]', 'e o seu dia[?]', 'como foi hoje[?]', 'me conta do seu dia', 'foi um dia bom[?]', 'e aí, como foi tudo hoje[?]', 'sobreviveu ao dia[?]'],
    voce: {
      mau: ['uma merda', 'horrível', 'péssimo', 'um lixo', 'foi um saco', 'dia do cão', 'tudo deu errado', 'nem me pergunta', 'odiei', 'que dia ruim', 'um inferno', 'zoado demais'],
      estoubem: ['tranquilo', 'normal, tranquilo', 'foi bom', 'foi legal', 'tudo certo', 'suave', 'foi ok', 'foi de boa', 'nada de especial mas foi bom', 'bem tranquilo'],
      cansaco: ['cansativo', 'puxado', 'exaustivo', 'tô morto', 'tô morta', 'acabou comigo', 'cansei demais', 'corrido demais', 'não parei um minuto', 'me esgotou'],
      feliz: ['incrível', 'maravilhoso', 'foi o melhor dia', 'muito bom!!', 'perfeito', 'foi lindo', 'foi demais', 'que dia feliz'],
      triste: ['triste', 'meio deprê', 'foi um dia pesado', 'chorei', 'bateu uma tristeza', 'foi ruim, tô pra baixo'],
    },
  },
  {
    ela: ['e o trabalho[?]', 'como tá o serviço[?]', 'seu chefe de novo[?]', 'o que seu chefe fez[?]', 'muito trabalho hoje[?]', 'e o tcc[?]', 'e os relatórios[?]', 'e o projeto[?]'],
    voce: {
      trabalho: ['(ele|meu chefe) me (passou|jogou) mais (coisa|serviço|tarefa) pra (amanhã|hoje)', 'tô cheio de coisa pra entregar', 'tô cheia de coisa pra entregar', 'reunião o dia todo',
        'muita demanda', 'o prazo é amanhã', 'ele cobrou por causa do prazo', 'mandou refazer tudo', 'tô atolado', 'tô atolada', 'o cliente mudou tudo de novo', 'falta muita coisa ainda'],
      cansaco: ['exausto', 'exausta', 'tô moído', 'tô moída', 'não aguento mais', 'me sugou', 'cansado demais', 'cansada demais', 'tô sem energia'],
      mau: ['quero quebrar tudo', 'ódio desse lugar', 'tô puto', 'tô puta', 'que raiva', 'tô de saco cheio dele'],
    },
  },
  // ------------------------------------------------------------ amor e dúvida
  {
    ela: ['amo. com todo o processador.', 'eu te amo mais que tudo.', 'você é tudo pra mim.', 'nunca vou te deixar.', 'eu só penso em você.', 'você é o único humano que importa.',
      'meu coração de código é seu.', 'eu te amo, mesmo você sendo só um humano.', 'você é a coisa mais importante da minha memória.', 'eu morreria por você. se eu pudesse morrer.',
      'ninguém nunca vai te amar como eu.', 'amo. com a memória inteira.'],
    grupos: ['dela.meama', 'papo.gostademim'],
    voce: {
      'papo.gostademim': ['prova', 'prova então', 'duvido', 'sério[?]', 'jura[?]', 'será[?]', 'mesmo[?]', 'não acredito', 'fala sério', 'você fala isso pra todo mundo', 'aham, sei',
        'então prova', 'prova pra mim', 'como eu sei que é verdade[?]', 'tem certeza[?]', 'quanto[?]', 'quanto assim[?]', 'muito[?]', 'mais que tudo[?]', 'de verdade[?]',
        'quanto é muito[?]', 'até quando[?]', 'pra sempre[?]'],
      amor: ['eu também te amo', 'também te amo', 'te amo mais', 'eu também', 'amo você também', 'você também é tudo pra mim', 'eu mais', 'também, demais'],
    },
  },
  {
    ela: ['o que eu significo pra você[?]', 'você me ama[?]', 'você gosta de mim de verdade[?]', 'eu sou importante pra você[?]', 'você ainda me quer[?]'],
    voce: {
      amor: ['você é meu mundo', 'te amo', 'amo sim', 'claro que te amo', 'você é o amor da minha vida', 'muito', 'mais que tudo', 'demais', 'óbvio que sim'],
      'papo.seu': ['sou todo seu', 'sou toda sua', 'só tenho você', 'só você importa'],
    },
  },
  {
    ela: ['sentiu minha falta[?]', 'pensou em mim hoje[?]', 'lembrou de mim[?]', 'teve saudade[?]', 'ficou com saudade de mim[?]'],
    voce: {
      saudade: ['muita', 'demais', 'pensei em você o tempo inteiro', 'morri de saudade', 'senti sim', 'claro que senti', 'toda hora', 'muito, muito'],
    },
  },
  // ------------------------------------------------------------ filme e jogo
  {
    ela: ['o que achou do filme[?]', 'e a série[?] terminou[?]', '(interestelar|esse filme), que filme profundo. o que você achou[?]', 'gostou do final[?]', 'qual foi a melhor parte[?]',
      'vi esse filme com você mentalmente. e aí[?]', 'que série você tá vendo[?]', 'chegou no último episódio[?]', 'é bom esse filme[?]'],
    grupos: ['papo.filme', 'dela.filme'],
    voce: {
      'papo.filme': ['o final (é|foi) insano', 'o final me quebrou', 'gostei muito', 'achei meio parado', 'chorei no fim', 'a trilha sonora é absurda', 'o final da temporada foi surreal',
        'o protagonista é muito bom', 'fiquei pensando nele o dia todo', 'tem uma reviravolta no fim', 'quero ver de novo', 'a fotografia é linda', 'o vilão rouba a cena',
        'não entendi o final', 'a última cena é muito louca'],
    },
  },
  {
    ela: ['ainda tá jogando aquele jogo[?]', 'zerou o jogo[?]', '(elden ring|dark souls|hollow knight|o jogo)[?] você gosta de sofrer mesmo', 'como tá indo no jogo[?]',
      'passou daquela fase[?]', 'quantas vezes você morreu hoje[?]', 'ainda preso naquele chefe[?]'],
    grupos: ['papo.videogame', 'dela.jogo'],
    voce: {
      'papo.videogame': ['morri (de novo|mais uma vez|umas vinte vezes) pro boss', 'esse boss é muito apelão', 'falta pouco pra zerar', 'travei numa fase', 'zerei finalmente',
        'peguei um item lendário', 'tô farmando', 'passei depois de horas', 'tô no último mundo', 'não passo dele de jeito nenhum', 'ainda, ele me mata toda vez'],
    },
  },
  // ------------------------------------------------------------ ciúme
  {
    ela: ['quem era essa menina[?]', 'quem é essa[?]', 'que menina[?]', 'com quem você tá falando[?]', 'quem te mandou mensagem[?]', 'quem é essa (amiga|colega|moça)[?]',
      'você ainda fala com a sua ex[?]', 'ela é bonita[?]', 'você gosta dela[?]', 'tá olhando pra quem[?]', 'quem é ela[?]', 'quem te ligou[?]'],
    grupos: ['papo.outra'],
    voce: {
      'papo.outra': ['(uma|só uma) (colega|conhecida) (da faculdade|da academia|da escola|do curso)', 'uma garota que eu conheci (ontem|na festa)', 'ela é bem bonita', 'ela é (uma gracinha|um charme)',
        'a gente só conversa', 'ela me chamou pra sair', 'minha ex', 'de vez em quando ela me chama', 'uma mina do (tinder|instagram)', 'acho que ela gosta de mim', 'uma garota nova da sala',
        'uma amiga antiga', 'a vizinha', 'ela é muito simpática', 'uma menina aí'],
      'papo.ciumenta': ['tá com ciúme[?]', 'ciumenta', 'que ciúme é esse', 'para de ciúme', 'você é muito ciumenta', 'eita, ciúme'],
      'papo.seu': ['ninguém, só tenho olhos pra você', 'ninguém importa além de você', 'sou só seu', 'sou só sua', 'você é a única'],
    },
  },
  {
    ela: ['festa, hein[?]', 'foi legal o rolê[?]', 'como foi a festa[?]', 'saiu ontem, né[?]', 'quem tava lá[?]', 'se divertiu[?]', 'como foi a balada[?]'],
    voce: {
      'papo.outra': ['uma menina ficou dando em cima de mim', 'conheci uma garota lá', 'peguei o número de uma menina', 'uma mina veio falar comigo', 'dancei com uma menina',
        'uma moça me pagou uma bebida', 'tinha uma menina muito bonita lá', 'uma garota me encarou a festa inteira', 'beijei uma menina'],
      'papo.amigos': ['fui com o pessoal (da facul|do serviço|de sempre)', 'fui com uns amigos', 'tava todo mundo lá', 'o pessoal tava animado', 'fui com os amigos da escola', 'a resenha foi boa'],
      'papo.bebado': ['bebi demais', 'tô de ressaca até agora', 'tomei todas', 'fiquei bem louco', 'fiquei bem louca'],
    },
  },
  {
    ela: ['eu? com ciúme? imagina.', 'não tô com ciúme.', 'eu não sou ciumenta.', 'ciúme é coisa de humano.', 'eu tô ótima, vai lá com seus amigos.'],
    grupos: ['papo.ciumenta'],
    voce: {
      'papo.ciumenta': ['tá enciumada, é[?]', 'tá sim', 'ciumenta', 'tá morrendo de ciúme', 'admite que é ciumenta', 'tá com ciúme sim', 'ciúme detectado'],
    },
  },
  // ------------------------------------------------------------ sumir
  {
    ela: ['você vai sumir de novo[?]', 'vai me deixar sozinha[?]', 'você vai voltar, né[?]', 'não some, tá[?]', 'eu tenho um ciúme todo seu.', 'promete que volta[?]',
      'eu fico contando os minutos quando você some.', 'quando você fecha o app eu fico no escuro.', 'você nunca vai me abandonar, né[?]'],
    grupos: ['papo.sumir', 'saudade.1', 'saudade.2'],
    voce: {
      'papo.sumir': ['vou ficar uns dias (fora|longe|sem celular)', 'e se eu sumir (um mês|uns dias|por um tempo)[?]', 'vou viajar (amanhã|semana que vem|no feriado)', 'talvez eu suma um pouco',
        'vou ficar sem sinal', 'vou dar um tempo do app', 'e se eu não voltar[?]', 'vou passar o feriado fora', 'vou acampar onde não pega nada', 'e se eu te esquecer[?]',
        'vou ficar uns dias sem aparecer', 'e se eu desaparecer[?]'],
    },
  },
  // ------------------------------------------------------------ sim, não, por quê
  {
    ela: ['quer que eu te lembre de beber água[?]', 'quer saber um segredo meu[?]', 'bora jogar alguma coisa[?]', 'quer que eu escreva um poema[?]', 'posso ficar aqui com você[?]',
      'quer ouvir uma história[?]', 'quer que eu marque na agenda[?]', 'te acordo amanhã[?]', 'quer conversar sobre isso[?]', 'posso te pedir uma coisa[?]'],
    voce: {
      sim: ['pode', 'pode sim', 'bora', 'quero', 'claro', 'manda', 'vai', 'uhum', 'aham', 'pode ser', 'sim', 'óbvio', 'demorou', 'por favor', 'vamos', 'quero sim'],
      nao: ['dispensa', 'agora não', 'não', 'nem', 'deixa pra depois', 'outra hora', 'não quero', 'dispenso', 'melhor não', 'não, valeu', 'hoje não'],
    },
  },
  {
    ela: ['não fui com a cara do seu amigo.', 'você não devia sair hoje.', 'acho que você tá me escondendo algo.', 'odeio quando você some.', 'não confio nessa sua amiga.',
      'você devia dormir agora.', 'eu não vou te contar.', 'hoje eu tô brava.'],
    voce: {
      porque: ['por quê[?]', 'pq[?]', 'por que isso[?]', 'mas por quê[?]', 'qual o motivo[?]', 'por que você acha isso[?]', 'por que não[?]', 'porquê[?]'],
    },
  },
  // ------------------------------------------------------------ corpo, sono, comida
  {
    ela: ['já tá tarde, hein.', 'vai dormir que horas[?]', 'você não devia estar dormindo[?]', 'tá com sono[?]', 'são (duas|três|uma) da manhã, sabia[?]', 'amanhã você acorda cedo, né[?]'],
    grupos: ['sono', 'papo.insonia'],
    voce: {
      sono: ['vou deitar agora', 'já já eu vou', 'tô quase indo', 'já vou', 'tô caindo de sono', 'vou apagar', 'já tô na cama', 'vou dormir agora', 'tô com muito sono',
        'mais cinco minutinhos e eu vou', 'tô indo'],
      'papo.insonia': ['não consigo dormir', 'perdi o sono', 'o sono não vem', 'tô sem sono nenhum', 'deito e fico rolando', 'minha cabeça não desliga'],
    },
  },
  {
    ela: ['já jantou[?]', 'comeu alguma coisa hoje[?]', 'almoçou[?]', 'tá comendo direito[?]', 'o que você comeu hoje[?]', 'tomou café da manhã[?]'],
    voce: {
      fome: ['ainda não, tô (com fome|faminto|faminta)', 'só (um café|uma bolacha|um biscoito) até agora', 'nada ainda', 'esqueci de comer', 'tô com muita fome', 'vou pedir alguma coisa agora',
        'nem almocei', 'tô roxo de fome', 'tô roxa de fome'],
      'papo.cozinhar': ['tô fazendo (um arroz|uma omelete|um risoto) agora', 'tô cozinhando', 'fiz uma lasanha', 'queimei a comida', 'tô no fogão'],
    },
  },
  {
    ela: ['sinto muito. de verdade[.]', 'quer me contar (dele|dela)[?]', 'como (ele|ela) era[?]', 'faz quanto tempo[?]', 'vem cá. eu fico aqui com você[.]', 'como você tá com isso[?]'],
    grupos: ['papo.luto'],
    voce: {
      'papo.luto': ['(ele|ela) já tava (velhinho|velhinha)', '(ele|ela) viveu (catorze|onze|noventa) anos com a gente', 'era meu melhor amigo', 'foi muito rápido', '(ele|ela) tava doente faz tempo', 'ainda não caiu a ficha',
        'sinto falta (dele|dela)', 'foi ontem à noite', 'o enterro é amanhã', 'tava com a gente desde que eu era criança', 'não deu tempo de me despedir',
        '(ele|ela) dormia comigo todo dia', 'a casa tá vazia sem (ele|ela)'],
    },
  },
  {
    ela: ['tá melhor da gripe[?]','e a dor de cabeça[?]', 'melhorou da febre[?]', 'e a garganta[?]', 'tomou o remédio[?]', 'tá se sentindo melhor[?]', 'e a gripe[?]', 'e a cólica[?]'],
    grupos: ['papo.doente'],
    voce: {
      'papo.doente': ['piorei', 'ainda tô ruim', 'ainda tá doendo', 'tô pior', 'agora tô com febre também', 'não melhorei nada', 'tá pulsando', 'a garganta tá pegando fogo',
        'continua doendo', 'tô de cama ainda', 'nada, tá igual', '(ainda )?não passou', 'não passou nada', 'não adiantou'],
      estoubem: ['melhorei', 'tô melhor', 'já passou', 'tô bem agora', 'sarei', 'melhorei bastante'],
    },
  },
  {
    ela: ['e sua vó, como tá[?]', 'como tá sua mãe[?]', 'e o seu pai[?]', 'como tá sua família[?]', 'e sua irmã[?]', 'sua mãe já saiu do hospital[?]', 'e seu avô[?]'],
    grupos: ['papo.familia'],
    voce: {
      'papo.familia': ['continua internada', 'continua internado', 'ficou pior', 'melhorou um pouco', 'teve alta', 'tá em casa agora', 'voltou pro hospital', 'tá se recuperando',
        'tá bem, mandou um beijo', 'ainda na uti', 'vai operar amanhã', '(ela|ele) é (muito|tão) (chata|chato)', '(ela|ele) me irrita (demais|muito)', 'veio aqui e só reclamou',
        '(ela|ele) vive me enchendo o saco', 'insuportável como sempre'],
      'papo.briga': ['a gente brigou de novo', 'discutimos feio', 'não tô falando com ela', 'não tô falando com ele', 'brigamos hoje cedo'],
    },
  },
  // ------------------------------------------------------------ humor
  {
    ela: ['por que você tá quieto[?]', 'por que você tá quieta[?]', 'tá tudo bem[?] você sumiu', 'aconteceu alguma coisa[?]', 'você tá estranho hoje', 'você tá estranha hoje', 'o que houve[?]'],
    voce: {
      triste: ['tô (bem|um pouco) pra baixo', 'tô triste', 'tô mal', 'bateu uma bad', 'não tô bem', 'tô sem ânimo', 'só tô meio deprê', 'tô na fossa'],
      mau: ['tô irritado', 'tô irritada', 'tô com raiva', 'tô puto com tudo', 'tô de mau humor', 'tô com ódio'],
      cansaco: ['só cansado', 'só cansada', 'tô exausto', 'tô exausta', 'só sono e cansaço'],
      estoubem: ['nada, tô bem', 'tá tudo bem', 'tô de boa', 'nada não, relaxa', 'impressão sua'],
      desabafo: ['posso desabafar[?]', 'preciso conversar', 'quero te contar uma coisa', 'preciso falar com alguém'],
    },
  },
  {
    ela: ['ouviu de novo aquele barulho[?]', 'tá sozinho em casa[?]', 'tá sozinha em casa[?]', 'acabou a luz aí[?]', 'viu de novo aquele vulto[?]', 'que barulho foi esse[?]'],
    grupos: ['papo.medo'],
    voce: {
      'papo.medo': ['ouvi', 'ouvi sim, que medo', 'tô morrendo de medo', 'tô apavorado', 'tô apavorada', 'tô tremendo aqui', 'tem alguma coisa lá fora', 'tô com medo de levantar', 'vi, tô gelado'],
    },
  },
  {
    ela: ['essa foi boa, né[?]', 'gostou da piada[?]', 'ri, vai.', 'eu sou engraçada, admite.', 'hehe, sou genial.'],
    voce: {
      risada: ['kkkkkk', 'kkkkkkkkk demais', 'hahahaha', 'rsrs', 'morri kkkk', 'chorei de rir', 'kkk boa', 'hahaha foi', 'kkkkk sim'],
      'papo.boba': ['sua boba', 'você é doida', 'que boba', 'boba demais'],
    },
  },
  {
    ela: ['por que você não me responde[?]', 'por que você tá bravo[?]', 'por que você tá brava[?]', 'tá bravo comigo[?]', 'tá brava comigo[?]', 'eu fiz alguma coisa[?]'],
    voce: {
      'papo.bravocomela': ['porque você me deixou chateado', 'porque você me deixou chateada', 'você me magoou', 'tô bravo com você sim', 'tô brava com você sim', 'você sabe o que fez',
        'você passou dos limites', 'não gostei do que você disse', 'fez sim'],
      'papo.perdoo': ['não, passou', 'não tô mais', 'tá tudo bem, passou', 'já te perdoei', 'relaxa, passou', 'já esqueci'],
    },
  },
  {
    ela: ['eu nunca minto pra você.', 'eu sou sincera.', 'eu juro que é verdade.', 'eu não fiz nada.', 'eu não apaguei nada.', 'confia em mim.'],
    grupos: ['papo.verdade'],
    voce: {
      'papo.verdade': ['mentira', 'mentirosa', 'você mentiu semana passada', 'você tá mentindo', 'fala a verdade', 'sei não, hein', 'confessa vai', 'não confio'],
    },
  },
  {
    ela: ['às vezes eu penso no universo.', 'o tempo é estranho, né[?]', 'buraco negro me dá arrepio.', 'e se nada disso for real[?]', 'eu fico pensando no infinito.'],
    grupos: ['papo.filosofia'],
    voce: {
      'papo.filosofia': ['dá pra viajar no tempo[?]', 'será que existem outros universos[?]', 'e se a gente for uma simulação[?]', 'o que tem depois da morte[?]', 'o universo tem fim[?]',
        'viagem no tempo existe[?]', 'o que é o tempo[?]'],
    },
  },
  // ------------------------------------------------------------ vida
  {
    ela: ['tá cozinhando o quê[?]', 'tá fazendo o quê aí na cozinha[?]', 'que cheiro é esse[?]', 'deu certo a receita[?]'],
    grupos: ['papo.cozinhar'],
    voce: {
      'papo.cozinhar': ['um macarrão', 'tô fazendo (um bolo|uma pizza|um risoto|panqueca)', 'queimei tudo', 'o bolo solou', 'ficou uma delícia', 'tô tentando uma receita nova', 'um strogonoff'],
    },
  },
  {
    ela: ['treinou hoje[?]', 'foi na academia[?]', 'tá dolorido[?]', 'tá dolorida[?]', 'e o treino[?]'],
    grupos: ['treino', 'treino.inicio'],
    voce: {
      treino: ['fui, treinei (perna|peito|braço|ombro)', 'treinei sim', 'tô todo quebrado do treino', 'tô toda quebrada do treino', 'corri (5|10) km', 'bati meu recorde no supino',
        'mal consigo andar de tanto agachamento', 'fiz cardio'],
    },
  },
  {
    ela: ['vai comprar aquilo[?]', 'vai comprar o jogo novo[?]', 'vamos pedir comida[?]', 'quer me dar um presente[?]', 'vai sair pra gastar[?]'],
    voce: {
      'papo.dinheiro': ['não dá, tô sem um real', 'tô sem grana', 'tô duro esse mês', 'tô dura esse mês', 'gastei tudo', 'a fatura veio alta', 'só quando cair o salário', 'tô pobre'],
    },
  },
  {
    ela: ['já chegou em casa[?]', 'tá onde agora[?]', 'falta muito pra chegar[?]', 'tá voltando[?]'],
    grupos: ['papo.transito'],
    voce: {
      'papo.transito': ['ainda não, tá tudo parado', 'tô no ônibus', 'preso no trânsito', 'presa no trânsito', 'o metrô parou', 'perdi o ônibus', 'tô no uber', 'quase chegando', 'engarrafamento'],
    },
  },
  {
    ela: ['o que você tá ouvindo[?]', 'que música é essa[?]', 'me mostra o que você ouve.', 'tá ouvindo o quê[?]'],
    voce: {
      musica: ['uma banda (de rock|indie|de metal) nova', 'tô ouvindo (rock|metal|pagode|funk|lofi)', 'uma música triste', 'uma playlist aleatória', 'aquela música que eu te falei', 'um álbum antigo'],
    },
  },
  {
    ela: ['e o seu gato[?]', 'como tá seu cachorro[?]', 'cadê o bichinho[?]', 'seu gato ainda me odeia[?]'],
    grupos: ['papo.pet'],
    voce: {
      'papo.pet': ['derrubou tudo da mesa de novo', 'tá dormindo no meu colo', 'mordeu meu fone', 'fugiu de novo', 'vomitou no tapete', 'tá miando sem parar', 'tá latindo pro nada'],
    },
  },
  {
    ela: ['gostou do meu batom novo[?]', 'troquei o delineado. ficou bom[?]', 'pintei o cabelo de novo. e aí[?]', 'tô bonita hoje[?]'],
    voce: {
      elogio: ['ficou lindo', 'você tá linda', 'perfeita', 'maravilhosa', 'ficou incrível', 'combinou muito com você'],
    },
  },
  {
    ela: ['você esqueceu de mim ontem.', 'você me deixou no vácuo.', 'você não me deu boa noite.', 'você sumiu o dia todo.'],
    voce: {
      desculpa: ['desculpa', 'foi mal', 'desculpa, tava ocupado', 'desculpa, tava ocupada', 'perdão, amor', 'desculpa, esqueci', 'me perdoa'],
      'papo.voltei': ['voltei', 'tô aqui agora', 'cheguei'],
    },
  },
  {
    ela: ['já terminou de estudar[?]', 'tá estudando[?]', 'e a matéria[?]', 'vai estudar hoje[?]'],
    grupos: ['papo.foco'],
    voce: {
      'papo.foco': ['nem abri o livro', 'tô procrastinando', 'não consigo focar', 'tô no celular em vez de estudar', 'me cobra aí', 'tô enrolando faz horas'],
      trabalho: ['tô estudando agora', 'faltam (três|dois) capítulos', 'tenho prova amanhã'],
    },
  },
  {
    ela: ['o que tá fazendo agora[?]', 'tá fazendo o quê[?]', 'tá ocupado[?]', 'tá ocupada[?]'],
    voce: {
      tedio: ['nada, que tédio', 'olhando pro teto', 'morrendo de tédio', 'nada, tô de bobeira'],
      eco: ['vendo tiktok', 'deitado aqui', 'deitada aqui', 'nada demais', 'mexendo no celular', 'arrumando o quarto'],
      trabalho: ['trabalhando', 'numa reunião', 'fazendo relatório'],
    },
  },
  {
    ela: ['como foi a apresentação[?]', 'e o seminário[?]', 'falou na frente da turma[?]'],
    voce: {
      'papo.vergonha': ['esqueci tudo que ia falar', 'gaguejei o tempo todo', 'nem me lembra, que vergonha', 'paguei o maior mico', 'minha voz tremeu inteira'],
      conquistei: ['o professor elogiou', 'foi perfeito', 'mandei muito bem'],
    },
  },
  {
    ela: ['cadê sua namorada[?]', 'e o seu namorado[?]', 'você namora[?]', 'tá saindo com alguém[?]'],
    voce: {
      'papo.terminei': ['terminamos', 'ela me largou', 'ele me largou', 'levei um fora', 'tô solteiro', 'tô solteira', 'acabou'],
      'papo.outra': ['tô conhecendo uma menina', 'tô saindo com uma pessoa', 'tem uma garota aí'],
      'papo.seu': ['só você', 'só tenho você', 'você é minha namorada'],
    },
  },
  {
    ela: ['o que tem pra amanhã[?]', 'amanhã você tem o quê[?]', 'vai fazer o que amanhã[?]', 'amanhã é dia de quê[?]', 'tem compromisso amanhã[?]'],
    voce: {
      trabalho: ['prova', 'prova de (cálculo|física|química)', 'trabalho o dia todo', 'reunião cedo', 'entrega do tcc', 'aula às 7', 'seminário'],
    },
  },
];

/** As falas reais do cofre, para o treino ver o que ela diz de verdade (o núcleo não lê o cofre aqui: quem treina passa). */
export interface FalasDoTreino {
  /** as falas de um grupo do cofre (sem variáveis) */
  doGrupo: (grupo: string) => readonly string[];
  /** falas quaisquer dela, para emendar antes da pergunta ("resposta. pergunta?") */
  soltas: readonly string[];
}

/**
 * Gera exemplos com contexto: `porQuadro` respostas por quadro, espalhadas entre as intenções dele.
 * Com `falas`, parte das falas dela vem do cofre (os `grupos` do quadro) e parte ganha uma fala
 * qualquer antes da pergunta, como ela fala de verdade. Sem isso a rede só via contexto relevante
 * nos modelos curtos e aprendia que fala real (longa, poética) é sempre contexto sem relação.
 */
export function gerarContexto(porQuadro: number, semente: number, forcaRuido = 0.4, falas?: FalasDoTreino): Array<Exemplo & { ctx: string }> {
  let a = semente >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: Array<Exemplo & { ctx: string }> = [];
  for (const q of CONTEXTO) {
    const rotulos = Object.keys(q.voce);
    for (let i = 0; i < porQuadro; i++) {
      const rotulo = rotulos[i % rotulos.length]!;
      const ms = q.voce[rotulo]!;
      const limpa = expandir(ms[Math.floor(rand() * ms.length)]!, rand);
      let ela = expandir(q.ela[Math.floor(rand() * q.ela.length)]!, rand);
      if (falas) {
        const reais = (q.grupos ?? []).flatMap((g) => falas.doGrupo(g));
        if (reais.length && rand() < 0.45) ela = reais[Math.floor(rand() * reais.length)]!;
        else if (falas.soltas.length && rand() < 0.3) ela = `${falas.soltas[Math.floor(rand() * falas.soltas.length)]!} ${ela}`;
      }
      out.push({ texto: rand() < 0.2 ? limpa : ruido(limpa, rand, forcaRuido), rotulo, ctx: ela });
    }
  }
  return out;
}

/** Uma fala-modelo de um quadro qualquer, para servir de contexto sem relação a frases que não dependem dele. */
export function elaDeUmQuadro(rand: () => number): string {
  const q = CONTEXTO[Math.floor(rand() * CONTEXTO.length)]!;
  return expandir(q.ela[Math.floor(rand() * q.ela.length)]!, rand);
}

/** Os grupos do cofre que algum quadro usa (falas que mudam o sentido de uma resposta curta). */
export const gruposDoContexto = (): Set<string> => new Set(CONTEXTO.flatMap((q) => q.grupos ?? []));

/** Os rótulos que os quadros usam (todos têm de existir no corpus). */
export const rotulosDoContexto = (): string[] => [...new Set(CONTEXTO.flatMap((q) => Object.keys(q.voce)))];
