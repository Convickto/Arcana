export type ElementId = 'fire' | 'water' | 'earth' | 'air' | 'nature' | 'arcane';

export interface ElementMeta {
  id: ElementId;
  name: string;
  englishKey: string;
  color: string;
  surface: string;
  border: string;
  identity: string;
  archetype: string;
  specialNote: string;
}

export const ELEMENTS: Record<ElementId, ElementMeta> = {
  fire: {
    id: 'fire',
    name: 'Fogo',
    englishKey: 'fire',
    color: '#E05230',
    surface: '#2A1511',
    border: '#6E2A1C',
    identity: 'Pressão ofensiva, explosão e combustão progressiva.',
    archetype: 'Agressivo / Tempo',
    specialNote: 'Ganha +1 em alvos Natureza ou já feridos com talentos de brasa.'
  },
  water: {
    id: 'water',
    name: 'Água',
    englishKey: 'water',
    color: '#3A9BBF',
    surface: '#10212A',
    border: '#1F5368',
    identity: 'Adaptação, cura parcial, controle e flexibilidade.',
    archetype: 'Controle / Midrange',
    specialNote: 'Mitiga dano de Fogo e converte defesa em sustentabilidade.'
  },
  earth: {
    id: 'earth',
    name: 'Terra',
    englishKey: 'earth',
    color: '#B58B4C',
    surface: '#241D12',
    border: '#5A4525',
    identity: 'Resistência, armadura, proteção e domínio de posição.',
    archetype: 'Defensivo / Baluarte',
    specialNote: 'Reduz dano físico direto de Fogo, mas sofre com mobilidade de Ar.'
  },
  air: {
    id: 'air',
    name: 'Ar',
    englishKey: 'air',
    color: '#7FB2C2',
    surface: '#152227',
    border: '#355A66',
    identity: 'Velocidade, evasão, precisão e iniciativa.',
    archetype: 'Veloz / Evasivo',
    specialNote: 'Perfura fortificações lentas de Terra e pune alvos isolados.'
  },
  nature: {
    id: 'nature',
    name: 'Natureza',
    englishKey: 'nature',
    color: '#57A06E',
    surface: '#122218',
    border: '#2A5739',
    identity: 'Crescimento, regeneração e sinergia de tabuleiro.',
    archetype: 'Crescimento / Enxame',
    specialNote: 'Recupera fôlego contra Água e escala melhor quando permanece em campo.'
  },
  arcane: {
    id: 'arcane',
    name: 'Arcano',
    englishKey: 'arcane',
    color: '#9A7CCF',
    surface: '#1D162B',
    border: '#4A366E',
    identity: 'Manipulação, transformação e alteração de regras.',
    archetype: 'Combo / Especialista',
    specialNote: 'Modificador assimétrico neutro contra bases, porém forte contra efeitos e estágios altos.'
  }
};

export const ELEMENT_ORDER: ElementId[] = ['fire', 'water', 'earth', 'air', 'nature', 'arcane'];

/**
 * Matriz elemental assimétrica — NÃO é um ciclo pedra-papel-tesoura.
 * Valores representam o MODIFICADOR DE DANO ADITIVO ao atacar (em vez de multiplicadores 2x),
 * evitando one-shots injustos em um jogo com Núcleo de 20 HP e criaturas de 2-8 DEF.
 *
 * +1 = Vantagem tática (+1 dano ao atacante)
 *  0 = Interação neutra
 * -1 = Resistência elemental (-1 dano recebido, mínimo 1 se ATQ >= 1)
 */
export interface MatchupCell {
  modifier: -1 | 0 | 1;
  reason: string;
}

export const ELEMENT_MATRIX: Record<ElementId, Record<ElementId, MatchupCell>> = {
  fire: {
    fire: { modifier: 0, reason: 'Chamas equivalentes se anulam em calor neutro.' },
    water: { modifier: -1, reason: 'Água absorve o pico térmico da combustão.' },
    earth: { modifier: -1, reason: 'Rocha e casca mineral dissipam dano explosivo.' },
    air: { modifier: 0, reason: 'O vento alimenta a chama, mas também a desvia.' },
    nature: { modifier: 1, reason: 'Combustão pressiona fortemente organismos em crescimento.' },
    arcane: { modifier: 0, reason: 'Energia pura responde de forma estável ao calor.' }
  },
  water: {
    fire: { modifier: 1, reason: 'Fluxo aquático suprime e controla ataques ígneos.' },
    water: { modifier: 0, reason: 'Correntes semelhantes se misturam sem vantagem.' },
    earth: { modifier: 1, reason: 'Erosão contínua desgasta fortificações lentas.' },
    air: { modifier: 0, reason: 'Névoa e vento se equilibram sem impacto extremo.' },
    nature: { modifier: -1, reason: 'Natureza absorve água e a converte em vigor.' },
    arcane: { modifier: -1, reason: 'Arcano reestrutura o fluxo de magias adaptativas.' }
  },
  earth: {
    fire: { modifier: 0, reason: 'Resiste ao Fogo na defesa, mas não pressiona Fogo no ataque.' },
    water: { modifier: -1, reason: 'Erosão reduz a eficiência de golpes pesados de Terra.' },
    earth: { modifier: 0, reason: 'Impasse entre duas muralhas equivalentes.' },
    air: { modifier: -1, reason: 'Evasão aérea dificulta acertar golpes lentos.' },
    nature: { modifier: 1, reason: 'Peso mineral compacta e contém brotos em expansão.' },
    arcane: { modifier: 1, reason: 'Massa mineral ancora e perturba projeções arcanas.' }
  },
  air: {
    fire: { modifier: -1, reason: 'Vento mal direcionado aviva inimigos de Fogo.' },
    water: { modifier: 0, reason: 'Rajadas agitam a superfície sem romper o controle.' },
    earth: { modifier: 1, reason: 'Velocidade e precisão contornam defesas lentas.' },
    air: { modifier: 0, reason: 'Duelo de reflexos simétrico.' },
    nature: { modifier: 0, reason: 'Folhagem flexível absorve rajadas sem ceder.' },
    arcane: { modifier: 0, reason: 'Agilidade e manipulação se neutralizam no ar.' }
  },
  nature: {
    fire: { modifier: -1, reason: 'Atacar Fogo diretamente expõe fibras frágeis.' },
    water: { modifier: 1, reason: 'Crescimento drena e capitaliza energia aquática.' },
    earth: { modifier: 0, reason: 'Raízes e solo coexistem em equilíbrio estável.' },
    air: { modifier: 0, reason: 'Sementes aproveitam o vento para se dispersar.' },
    nature: { modifier: 0, reason: 'Ecossistemas competem sem vantagem estrutural.' },
    arcane: { modifier: 0, reason: 'Matéria viva e teoria arcana se compensam.' }
  },
  arcane: {
    fire: { modifier: 0, reason: 'Manipulação não suprime explosão direta sem preparo.' },
    water: { modifier: 1, reason: 'Arcano quebra ciclos de adaptação e controle.' },
    earth: { modifier: -1, reason: 'Resistência bruta reduz interferências sutis.' },
    air: { modifier: 1, reason: 'Leitura arcana anula evasão e iniciativa.' },
    nature: { modifier: -1, reason: 'Regeneração orgânica contorna distorções pontuais.' },
    arcane: { modifier: 0, reason: 'Paradoxo simétrico entre forças primordiais.' }
  }
};

export function getElementalModifier(attacker: ElementId, defender: ElementId): number {
  return ELEMENT_MATRIX[attacker][defender].modifier;
}

export function getElementBalanceStats(element: ElementId): {
  offensiveSum: number;
  defensiveResistance: number;
  netIndex: number;
} {
  let offensiveSum = 0;
  let defensiveDamageTaken = 0;
  for (const other of ELEMENT_ORDER) {
    offensiveSum += ELEMENT_MATRIX[element][other].modifier;
    defensiveDamageTaken += ELEMENT_MATRIX[other][element].modifier;
  }
  return {
    offensiveSum,
    defensiveResistance: -defensiveDamageTaken,
    netIndex: offensiveSum - defensiveDamageTaken
  };
}
