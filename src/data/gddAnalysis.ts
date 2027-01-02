export interface CritiqueItem {
  id: string;
  section: string;
  severity: 'alta' | 'media' | 'oportunidade';
  title: string;
  problem: string;
  risk: string;
  alternatives: string[];
  recommendedSolution: string;
  validationPlan: string;
}

export interface EvolutionFaqItem {
  question: string;
  rule: string;
  example: string;
}

export interface CombatExample {
  title: string;
  attacker: string;
  defender: string;
  steps: string[];
  outcome: string;
}

export const GDD_CRITIQUES: CritiqueItem[] = [
  {
    id: 'crit_01',
    section: '§6 & §7.5 — Evolução vs. Cartas na Mão',
    severity: 'alta',
    title: 'Contradição entre escopo de 30 cartas e Evolução como carta na mão',
    problem:
      'O §21 propõe 18 cartas de criaturas (6 bases + 12 evoluções), 6 magias e 6 relíquias, totalizando 30 cartas únicas. Se as evoluções precisarem estar dentro do deck e compradas na mão, um deck de 30 cartas cheio de Estágios II/III trava com frequência extrema ("mão morta").',
    risk:
      'A mecânica principal de ARCANA (evoluir criaturas) se tornaria frustrante por pura variância de compra, como ocorre nos piores turnos de TCGs baseados em evolução na mão.',
    alternatives: [
      'A. Evolução como carta no deck (modelo tradicional de pilha de compra).',
      'B. Evolução Direta no Grimório Evolutivo (o jogador paga Energia e escolhe o ramo A/B/C direto na criatura em campo).',
      'C. Híbrido: Estágio II direto por Energia; Estágio III exige condição especial ou catalisador.'
    ],
    recommendedSolution:
      'Adotar B (Evolução Direta) no protótipo principal. A árvore evolutiva vive vinculada à criatura fora do deck principal, transformando a mão em 100% cartas jogáveis (Bases, Magias e Relíquias) e garantindo que cada partida tenha decisões ramificadas reais.',
    validationPlan:
      'Comparar taxa de evoluções por partida e taxa de "mão travada" no Simulador Matemático (Direct vs Carta na Mão) e medir em playtest quantos jogadores conseguem alcançar Estágio III em 10 partidas.'
  },
  {
    id: 'crit_02',
    section: '§4.7 — Matriz Elemental de 6 Elementos',
    severity: 'alta',
    title: 'Multiplicadores percentuais quebram a matemática de Núcleo 30 HP',
    problem:
      'Usar multiplicadores clássicos (1.5x ou 2x) com criaturas de 2–6 ATQ e 3–8 DEF gera arredondamentos estranhos ou eliminações instantâneas injustas. Além disso, um ciclo circular simples torna a escolha de deck previsível.',
    risk:
      'Se Fogo causar 2x em Natureza, um deck inteiro pode perder por matchup antes mesmo da primeira jogada — destruindo a percepção de habilidade competitiva.',
    alternatives: [
      'A. Multiplicadores 2x / 0.5x (alta variância e matchups polarizados).',
      'B. Modificador aditivo assimétrico (+1 vantagem / 0 neutro / -1 resistência, dano mínimo 1).',
      'C. Sem interação elemental direta, apenas sinergias de keyword.'
    ],
    recommendedSolution:
      'Adotar B (Modificador Aditivo Assimétrico). Ele é imediatamente legível sem calculadora (+1 ou -1), mantém relevância tática e impede derrotas automáticas por matchup. Na matriz implementada, cada elemento soma exatamente 0 ou equilíbrio próximo no índice líquido.',
    validationPlan:
      'Simular 500 duelos entre cada par de elementos monitorando winrate fora da faixa 44%–56%.'
  },
  {
    id: 'crit_03',
    section: '§11 — Semântica de DEF',
    severity: 'alta',
    title: 'Ambiguidade entre DEF como Vida vs. Armadura',
    problem:
      'O documento mantém aberto se DEF representa vida total da criatura, redução de dano ou defesa regenerada por turno. Sem essa definição, é impossível balancear dano de magias, custos de evolução e duração de partida.',
    risk:
      'Se DEF regenerar todo turno em todas as criaturas, duelos empacam em stalemates intermináveis; se for redução fixa, criaturas de 3 ATQ nunca matam defensores de 3 DEF.',
    alternatives: [
      'A. DEF = Vida Total persistente (dano permanece entre turnos, como Hearthstone/LoR).',
      'B. DEF = Vida que regenera todo turno (estilo Magic).',
      'C. DEF = Vida Total persistente + Talento específico (ex.: Maré Serena) para quem regenera.'
    ],
    recommendedSolution:
      'Adotar C. DEF funciona como vida persistente (simples, rastreável e sinérgico com o §6.4 que preserva o dano ao evoluir). Regeneração e redução de dano viram identidade exclusiva de talentos (Água/Terra).',
    validationPlan:
      'Medir duração média em turnos (meta: 7–11 turnos) e taxa de partidas decididas por exaustão vs. combate no protótipo.'
  },
  {
    id: 'crit_04',
    section: '§6.4 — Economia da Evolução',
    severity: 'media',
    title: 'Evolução não pode virar cura grátis nem punição por investir',
    problem:
      'Se a evolução preservar o dano exatamente em número absoluto (ex.: Ignis 3 DEF com 2 de dano → Ignis Bastião 6 DEF com 2 de dano, sobrando 4 DEF), ela aumenta a sobrevida efetiva em +3 por 3 de Energia, o que é ótimo. Porém, se preservar em porcentagem ou curar tudo, o valor de uma carta de Estágio II explode.',
    risk:
      'Cura total gratuita anula decisões de dano parcial (como Chuva de Cinzas). Punição excessiva (perder relíquias ou dano morrer na hora) faz jogadores preferirem invocar duas criaturas baratas.',
    alternatives: [
      'A. Preservar dano absoluto recebido (ex.: 2 dano → continua 2 dano).',
      'B. Cura total ao evoluir (quebra o jogo de desgaste).',
      'C. Preservar dano proporcional.'
    ],
    recommendedSolution:
      'Adotar A (dano absoluto preservado). Se a criatura tomou 2 de dano, continua com 2 de dano acumulado ao subir de DEF máxima (ex.: 3/3 - 2 = 1 → evolui para 6 DEF = 4/6). Simples de explicar e equilibra risco e recompensa.',
    validationPlan:
      'Acompanhar no log da Arena a diferença de taxa de vitória entre partidas com 2+ evoluções vs. 0 evoluções.'
  },
  {
    id: 'crit_05',
    section: '§8 & §9 — Tamanho do Deck (30 vs. 36) e Modelo de Energia',
    severity: 'media',
    title: 'Decidir entre 30/36 cartas e energia automática/carta sem dados',
    problem:
      'Manter 30 e 36 como alternativas abertas junto com três modelos de energia (A/B/C) cria 6 combinações estruturais que mudam completamente o ritmo de cada carta.',
    risk:
      'Cartas de energia na pilha de compra (Modelo B) causam partidas decididas por "mana flood" ou "mana screw" — a principal fonte de abandono em TCGs digitais casuais/competitivos.',
    alternatives: [
      'A. Energia Automática por turno (1 → 10) + Deck de 30 cartas.',
      'B. Cartas de energia no deck (necessário em 60 cartas físicas, hostil no digital 30).',
      'C. Híbrido (1 automática/turno até 6 + cristais opcionais / cartas geradoras).'
    ],
    recommendedSolution:
      'Adotar A (Energia Automática até 10) e Deck de 30 cartas com evolução direta. Zero partidas perdidas por falta de recurso e curva altamente consistente para duelos de 6–9 minutos.',
    validationPlan:
      'Rodar 1.000 iterações no Simulador Matemático comparando consistência de abertura e taxa de turnos ociosos.'
  },
  {
    id: 'crit_06',
    section: '§10 — Campo de 3 Posições',
    severity: 'media',
    title: 'Profundidade tática de 3 slots vs. efeito "bola de neve"',
    problem:
      'Em campos muito pequenos (2 slots), quem limpa o tabuleiro primeiro ganha tempo de mais. Em campos maiores (4–5 slots), partidas mobile perdem legibilidade e a evolução perde destaque individual.',
    risk:
      'Com 3 posições, um atacante direto sem bloqueador causa dano total ao Núcleo (30 HP). Se dois slots ficam abertos no turno 4, a partida pode acabar rápido demais.',
    alternatives: [
      'A. 2 posições (ultra-rápido, baixa decisão posicional).',
      'B. 3 posições (foco no trio de criaturas evoluindo, excelente leitura em desktop e mobile).',
      'C. 4 posições (maior amplitude tática, porém polui telas menores).'
    ],
    recommendedSolution:
      'Manter 3 posições no protótipo! Cada posição vira um palco para uma linha evolutiva inteira. Para evitar derrotas bruscas, manter criaturas de Estágio I com DEF ≥ 3 e ataque direto respeitando bloqueio frontal.',
    validationPlan:
      'Validar no Simulador a média de turnos até letal em 2, 3 e 4 slots e testar legibilidade visual no mobile (390px).'
  },
  {
    id: 'crit_07',
    section: '§12 — Janelas de Resposta e Estrutura de Turno',
    severity: 'oportunidade',
    title: 'Evitar micro-pausas a cada ação sem sacrificar contra-jogo',
    problem:
      'O §12 lista cinco fases formais e menciona "quando o adversário pode reagir". Em jogos digitais síncronos, pausas constantes para "você tem resposta?" destroem o ritmo.',
    risk:
      'Lentidão percebida nas partidas e atrito para novos jogadores que não sabem quando podem agir.',
    alternatives: [
      'A. Stack de respostas em tempo real (complexo e lento, estilo MTG).',
      'B. Turno ativo limpo em 5 fases visuais, sem interrupções fora de turno no protótipo base.',
      'C. Gatilhos automáticos de defesa (relíquias/armadilhas que disparam sozinhas).'
    ],
    recommendedSolution:
      'Adotar B + C no MVP: fases claras (Preparação, Invocação, Evolução, Combate, Encerramento) com resolução fluida e passivas defensivas automáticas (ex.: Casca Ancestral).',
    validationPlan:
      'Cronometrar tempo médio de turno humano durante playtests (meta: 20–35 segundos).'
  },
  {
    id: 'crit_08',
    section: '§15 & §16 — Escopo MVP e Sustentabilidade',
    severity: 'oportunidade',
    title: '10 telas previstas antes de provar diversão do loop central',
    problem:
      'O GDD lista Arena, Expedição, Treinamento, Loja, Conquistas, Perfil, Coleção, Enciclopédia, Deck Builder e Configurações. Construir tudo antes de validar o duelo 1v1 desperdiça meses de produção.',
    risk:
      'Alto custo inicial de engenharia e arte sem comprovar que o núcleo (invocar → evoluir → combater) gera retenção orgânica.',
    alternatives: [
      'A. Desenvolver todos os modos em paralelo (alto risco).',
      'B. Focar MVP em: Arena 1v1 contra IA + Deck Builder + Enciclopédia de Descoberta + Simulador.',
      'C. Apenas protótipo de papel.'
    ],
    recommendedSolution:
      'Executar B primeiro (já operacional neste aplicativo). Para monetização, focar em cosméticos de evolução, artes alternativas de Estágio III e passe temático sem jamais travar cartas competitivas atrás de RNG pago.',
    validationPlan:
      'Medir taxa de replay após a primeira partida e retenção D1/D7 com o conjunto inicial de 30 cartas.'
  }
];

export const EVOLUTION_FAQ: EvolutionFaqItem[] = [
  {
    question: '1. Uma criatura pode evoluir mais de uma vez no mesmo turno?',
    rule: 'Não. Limite de 1 evolução por criatura por turno.',
    example: 'Ignis (I) evolui para Ignis Draconar (II) no Turno 2; só pode ascender a Soberano Ignis-Sol (III) a partir do Turno 3.'
  },
  {
    question: '2. Uma criatura recém-invocada pode evoluir imediatamente?',
    rule: 'Não. Precisa sobreviver em campo desde o início do turno atual.',
    example: 'Isso cria uma janela clara de contra-jogo: o adversário tem exatamente 1 turno para enfraquecer ou responder à criatura.'
  },
  {
    question: '3. A evolução pode acontecer em resposta a um ataque?',
    rule: 'Não no formato MVP. Evoluções ocorrem apenas na fase principal do dono do turno.',
    example: 'Reduz ambiguidades de resolução e mantém cada combate rápido e previsível.'
  },
  {
    question: '4. O adversário pode interromper uma evolução?',
    rule: 'Apenas preventivamente (destruindo a base antes do turno do dono).',
    example: 'Não existe contra-mágica reativa no MVP; futuramente o elemento Arcano pode receber feitiços de "Selo Evolutivo".'
  },
  {
    question: '5. O que acontece com relíquias / equipamentos?',
    rule: 'Até 2 relíquias por criatura; todas permanecem equipadas e acumulam seus bônus ao evoluir.',
    example: 'Ignis com Garra de Obsidiana (+1 ATQ) ao evoluir para Draconar (4/4) torna-se 5/4.'
  },
  {
    question: '6. O que acontece com efeitos temporários?',
    rule: 'Buffs "neste turno" (ex.: Fúria da Forja) permanecem ativos até o fim do turno atual.',
    example: 'Você pode buffar e evoluir na mesma jogada sem desperdiçar a magia.'
  },
  {
    question: '7. A evolução mantém o histórico de dano?',
    rule: 'Sim — dano absoluto recebido é preservado.',
    example: 'Nympha (4 DEF) com 2 de dano evolui para Nympha das Marés (6 DEF máx.) → fica com 4/6 DEF (não cura de graça).'
  },
  {
    question: '8. Uma criatura pode regredir?',
    rule: 'Não nas regras base. Regressão é espaço de design reservado para cartas futuras de Arcano.',
    example: 'Evita estados confusos de histórico de relíquias e dano.'
  },
  {
    question: '9. O que acontece quando uma criatura evoluída é destruída?',
    rule: 'Ela e suas relíquias vão para o descarte como uma única unidade; o Núcleo não sofre dano excedente por padrão.',
    example: 'Na Enciclopédia, a descoberta evolutiva permanece registrada mesmo se a criatura morrer na partida.'
  },
  {
    question: '10. A evolução exige carta específica na mão?',
    rule: 'Não na solução recomendada (Evolução Direta).',
    example: 'As ramificações A/B/C abrem direto ao clicar na criatura pronta em campo, eliminando compras mortas.'
  }
];

export const COMBAT_EXAMPLES: CombatExample[] = [
  {
    title: 'Exemplo 1: Combate com Vantagem Elemental Assimétrica',
    attacker: 'Ignis Draconar (Fogo · 4 ATQ / 4 DEF)',
    defender: 'Nympha (Água · 1 ATQ / 4 DEF)',
    steps: [
      'Matriz Fogo → Água = -1 (Água mitiga explosão).',
      'Dano efetivo do Ignis = max(1, 4 - 1) = 3 de dano.',
      'Matriz Água → Fogo = +1 (Água pressiona Fogo em retaliação).',
      'Dano de retaliação da Nympha = 1 + 1 = 2 de dano.'
    ],
    outcome: 'Nympha sobrevive com 1/4 DEF; Ignis sofre 2 e cai para 2/4 DEF. A assimetria pune ataques impensados sem criar one-shots.'
  },
  {
    title: 'Exemplo 2: Evolução Preservando Dano + Relíquia',
    attacker: 'Nympha ferida (2/4 DEF) com Couraça de Coral (+2 DEF)',
    defender: 'Evolução para Nympha Ancestral (Estágio II · 3 ATQ / 5 DEF base)',
    steps: [
      'Dano acumulado antes de evoluir: 2.',
      'Nova DEF máxima = 5 (base) + 2 (relíquia) = 7 DEF.',
      'DEF atual após evolução = 7 - 2 (dano preservado) = 5/7 DEF.',
      'Talento Elo Espiritual dispara automaticamente: compra 1 carta.'
    ],
    outcome: 'A criatura evolui de forma justa, mantém a relíquia e premia a escolha tática com vantagem de cartas.'
  },
  {
    title: 'Exemplo 3: Ataque a Posição Vazia (Pressão no Núcleo)',
    attacker: 'Brasa-Pálida (Fogo · 3 ATQ / 2 DEF · Ímpeto de Cinza)',
    defender: 'Slot frontal vazio (Núcleo adversário com 18 HP)',
    steps: [
      'Nenhuma criatura ocupa a posição frontal correspondente.',
      'Ímpeto de Cinza concede +1 ATQ ao atacar diretamente o Núcleo.',
      'Dano ao Núcleo = 3 + 1 = 4 de dano direto.'
    ],
    outcome: 'Núcleo adversário cai de 18 para 14 HP. Posições vazias mantêm pressão constante e aceleram encerramentos.'
  }
];
