import type { ElementId } from './elements';

export type CardCategory = 'creature' | 'spell' | 'relic';
export type Rarity = 'comum' | 'incomum' | 'rara' | 'mitica';

export type TalentId =
  | 'ember_instinct'     // +1 ATK when attacking wounded creatures
  | 'cinder_fury'        // +1 ATK when an ally is defeated (or permanent +1 on kill)
  | 'solar_surge'        // Deals 1 splash damage to enemy core on attack
  | 'obsidian_shell'     // Reduces first damage taken each turn by 1
  | 'tide_recovery'      // Restores 1 DEF at start of owner's turn
  | 'abyssal_strike'     // +1 ATK when attacking full-HP creatures
  | 'mist_veil'          // Reduces first incoming damage once by 1 and heals core 1 on evolve
  | 'spirit_link'        // Draws 1 card when evolving into this form
  | 'blazing_tempo';     // +1 ATK on the turn it attacks a position with no barrier

export type SpellEffectId =
  | 'direct_damage_2'
  | 'aoe_ember_1'
  | 'buff_attack_2'
  | 'heal_creature_3'
  | 'tide_shield_2'
  | 'cleanse_and_draw';

export type RelicEffectId =
  | 'atk_plus_1'
  | 'def_plus_2'
  | 'ember_blade'        // +2 ATK, -0 DEF
  | 'basalt_aegis'       // +0 ATK, +2 DEF, +1 shell
  | 'pearl_amulet'       // +1 DEF, heal core 1 on turn end
  | 'tidal_lens';        // +1 ATK, +1 DEF

export interface CardDef {
  id: string;
  version: number;
  name: string;
  element: ElementId;
  category: CardCategory;
  lineage?: 'ignis' | 'nympha' | 'relic_neutral';
  stage?: 1 | 2 | 3;
  cost: number; // Summon cost (Stage I/spell/relic) OR Evolution cost (Stage II/III)
  attack?: number;
  defense?: number;
  talent?: TalentId;
  talentName?: string;
  talentText?: string;
  spellEffect?: SpellEffectId;
  relicEffect?: RelicEffectId;
  evolutions?: string[]; // Direct evolution targets from this creature
  evolvesFrom?: string;
  evolutionCondition?: 'natural' | 'elemental' | 'especial';
  evolutionConditionText?: string;
  archetypeRole?: string;
  rarity: Rarity;
  description: string;
  imagePath?: string; // Generated painterly art if assigned
  videoPath?: string; // Action animation MP4 when assigned
  videoCropTop?: boolean; // Subtle top-edge zoom crop to frame out corner watermark
  artVariant: string; // Bespoke inline SVG fallback/variant key
}

export const HERO_ART = {
  titleBg: '/src/assets/images/arcana_cover_desktop_1797857596123.jpg',
  titleBgWebp: '/src/assets/images/arcana_cover_desktop_1797857596123.webp',
  titleBgMobile: '/src/assets/images/arcana_cover_mobile_1797857593617.jpg',
  arenaTable: '/src/assets/images/arena_table_1797829000854.jpg',
  cardBack: '/assets/aistudio/1798270474340_132f0714.jpg',
  ignisBase: '/assets/aistudio/ignis_001_903bc512.jpeg',
  ignisApex: '/assets/aistudio/ignis_009_ff03e41c.jpeg',
  nymphaBase: '/assets/aistudio/nympha_001_4a7933c6.jpeg',
  nymphaApex: '/assets/aistudio/nympha_009_4be80340.jpeg',
};

/**
 * Conjunto inicial exato do GDD 0.1 (§21):
 * - 6 criaturas iniciais (Estágio I: 3 da família IGNIS, 3 da família NYMPHA)
 * - 12 formas evoluídas (Estágios II e III com ramificações A/B/C)
 * = 18 cartas de criaturas
 * - 6 magias
 * - 6 relíquias
 * TOTAL: 30 cartas únicas
 */
export const CARD_CATALOG: CardDef[] = [
  // ===================== FAMÍLIA IGNIS — ESTÁGIO I (3) =====================
  {
    id: 'ignis_001',
    version: 1,
    name: 'Ignis',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 1,
    cost: 1,
    attack: 2,
    defense: 3,
    talent: 'ember_instinct',
    talentName: 'Instinto Predador',
    talentText: '+1 ATQ ao atacar criaturas já feridas.',
    evolutions: ['ignis_002', 'ignis_003', 'ignis_004'],
    archetypeRole: 'Iniciador versátil',
    rarity: 'comum',
    description: 'Pequeno lagarto nascido de fendas basálticas. Guarda uma brasa primordial adormecida sob as escamas.',
    imagePath: '/assets/aistudio/ignis_001_903bc512.jpeg',
    videoPath: '/assets/aistudio/ignis_001_be1858b6.mp4',
    videoCropTop: true,
    artVariant: 'ignis_lizard'
  },
  {
    id: 'ignis_005',
    version: 1,
    name: 'Brasa-Pálida',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 1,
    cost: 2,
    attack: 3,
    defense: 2,
    talent: 'blazing_tempo',
    talentName: 'Ímpeto de Cinza',
    talentText: '+1 ATQ quando ataca o Núcleo diretamente.',
    evolutions: ['ignis_006'],
    archetypeRole: 'Pressão rápida',
    rarity: 'comum',
    description: 'Espírito veloz que desliza sobre brasas frias, especializado em abrir brechas na linha inimiga.',
    imagePath: '/assets/aistudio/ignis_005_c06f2ac4.jpeg',
    videoPath: '/assets/aistudio/ignis_005_e9235b09.mp4',
    videoCropTop: true,
    artVariant: 'ignis_fox'
  },
  {
    id: 'ignis_007',
    version: 1,
    name: 'Carapaça de Magma',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 1,
    cost: 2,
    attack: 1,
    defense: 4,
    talent: 'obsidian_shell',
    talentName: 'Casca Ancestral',
    talentText: 'Reduz em 1 o primeiro dano recebido a cada turno.',
    evolutions: ['ignis_008'],
    archetypeRole: 'Defesa térmica',
    rarity: 'incomum',
    description: 'Quelônio vulcânico cujo dorso resfriado absorve golpes enquanto o núcleo interno acumula calor.',
    imagePath: '/assets/aistudio/ignis_007_24353518.jpeg',
    videoPath: '/assets/aistudio/ignis_007_b1e9dbd9.mp4',
    videoCropTop: true,
    artVariant: 'ignis_tortoise'
  },

  // ===================== FAMÍLIA IGNIS — EVOLUÇÕES (6) =====================
  {
    id: 'ignis_002',
    version: 1,
    name: 'Ignis Draconar',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 2,
    cost: 5,
    attack: 4,
    defense: 4,
    talent: 'ember_instinct',
    talentName: 'Instinto Predador',
    talentText: '+1 ATQ ao atacar criaturas já feridas.',
    evolvesFrom: 'ignis_001',
    evolutions: ['ignis_009'],
    evolutionCondition: 'natural',
    evolutionConditionText: 'Em campo desde o início do turno.',
    archetypeRole: 'Predador ofensivo (Rota A)',
    rarity: 'incomum',
    description: 'Rota A de Ignis. Suas garras se alongam em lâminas de obsidiana incandescente feitas para finalizar presas.',
    imagePath: '/assets/aistudio/ignis_002_b6f5def3.jpeg',
    videoPath: '/assets/aistudio/ignis_002_c379f20a.mp4',
    videoCropTop: true,
    artVariant: 'ignis_predator'
  },
  {
    id: 'ignis_003',
    version: 1,
    name: 'Ignis Bastião',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 2,
    cost: 5,
    attack: 2,
    defense: 6,
    talent: 'obsidian_shell',
    talentName: 'Casca Ancestral',
    talentText: 'Reduz em 1 o primeiro dano recebido a cada turno.',
    evolvesFrom: 'ignis_001',
    evolutionCondition: 'elemental',
    evolutionConditionText: 'Pagar 5 de Energia (Fogo) em campo.',
    archetypeRole: 'Guardião flamejante (Rota B)',
    rarity: 'incomum',
    description: 'Rota B de Ignis. Escamas se fundem em placas de rocha ígnea, trocando velocidade por resistência brutal.',
    imagePath: '/assets/aistudio/ignis_003_4c969774.jpeg',
    videoPath: '/assets/aistudio/ignis_003_5027af2b.mp4',
    videoCropTop: true,
    artVariant: 'ignis_guardian'
  },
  {
    id: 'ignis_004',
    version: 1,
    name: 'Ignis Solarion',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 2,
    cost: 5,
    attack: 3,
    defense: 4,
    talent: 'solar_surge',
    talentName: 'Pulso Solar',
    talentText: 'Ao atacar, causa 1 de dano extra ao Núcleo adversário.',
    evolvesFrom: 'ignis_001',
    evolutions: ['ignis_009'],
    evolutionCondition: 'especial',
    evolutionConditionText: 'Em campo por 1 turno; aceita transcendência.',
    archetypeRole: 'Entidade solar (Rota C)',
    rarity: 'rara',
    description: 'Rota C de Ignis. Canaliza o calor do zênite para atravessar a defesa inimiga e atingir diretamente o Núcleo.',
    imagePath: '/assets/aistudio/ignis_004_ed786f67.jpeg',
    videoPath: '/assets/aistudio/ignis_004_fd0b9417.mp4',
    videoCropTop: true,
    artVariant: 'ignis_solar'
  },
  {
    id: 'ignis_006',
    version: 1,
    name: 'Raposa de Enxofre',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 2,
    cost: 5,
    attack: 5,
    defense: 3,
    talent: 'cinder_fury',
    talentName: 'Fúria Crescente',
    talentText: 'Ao destruir uma criatura, ganha +1 ATQ permanente.',
    evolvesFrom: 'ignis_005',
    evolutionCondition: 'natural',
    evolutionConditionText: 'Em campo desde o início do turno.',
    archetypeRole: 'Finalizador veloz',
    rarity: 'rara',
    description: 'Evolução de Brasa-Pálida. Cada abate alimenta sua cauda de chamas brancas e acelera o fim do duelo.',
    imagePath: '/assets/aistudio/ignis_006_7d037655.jpeg',
    videoPath: '/assets/aistudio/ignis_006_6e550f64.mp4',
    videoCropTop: true,
    artVariant: 'ignis_sulffox'
  },
  {
    id: 'ignis_008',
    version: 1,
    name: 'Colosso de Basalto',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 2,
    cost: 5,
    attack: 3,
    defense: 7,
    talent: 'obsidian_shell',
    talentName: 'Casca Ancestral',
    talentText: 'Reduz em 1 o primeiro dano recebido a cada turno.',
    evolvesFrom: 'ignis_007',
    evolutionCondition: 'elemental',
    evolutionConditionText: 'Pagar 5 de Energia em campo.',
    archetypeRole: 'Muralha vulcânica',
    rarity: 'rara',
    description: 'Evolução de Carapaça de Magma. Um altar ambulante de pedra e brasa capaz de segurar a mesa sozinho.',
    imagePath: '/assets/aistudio/ignis_008_446239d6.jpeg',
    videoPath: '/assets/aistudio/ignis_008_3a52a184.mp4',
    videoCropTop: true,
    artVariant: 'ignis_colossus'
  },
  {
    id: 'ignis_009',
    version: 1,
    name: 'Soberano Ignis-Sol',
    element: 'fire',
    category: 'creature',
    lineage: 'ignis',
    stage: 3,
    cost: 7,
    attack: 6,
    defense: 7,
    talent: 'solar_surge',
    talentName: 'Pulso Solar',
    talentText: 'Ao atacar, causa 100% em sequência e 1 de dano extra ao Núcleo.',
    evolvesFrom: 'ignis_002',
    evolutionCondition: 'especial',
    evolutionConditionText: 'Evoluir de Ignis Draconar ou Ignis Solarion.',
    archetypeRole: 'Transcendência ápice',
    rarity: 'mitica',
    description: 'Forma transcendente da linhagem Ignis. Suas asas de fogo dourado marcam o clímax de uma partida agressiva.',
    imagePath: '/assets/aistudio/ignis_009_ff03e41c.jpeg',
    videoPath: '/assets/aistudio/ignis_009_60822f61.mp4',
    videoCropTop: true,
    artVariant: 'ignis_sovereign'
  },

  // ===================== FAMÍLIA NYMPHA — ESTÁGIO I (3) =====================
  {
    id: 'nympha_001',
    version: 1,
    name: 'Nympha',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 1,
    cost: 1,
    attack: 1,
    defense: 4,
    talent: 'tide_recovery',
    talentName: 'Maré Serena',
    talentText: 'Recupera 1 de DEF no início do seu turno.',
    evolutions: ['nympha_002', 'nympha_003', 'nympha_004'],
    archetypeRole: 'Suporte adaptativo',
    rarity: 'comum',
    description: 'Pequena criatura aquática luminosa que flutua em poças lunares e se molda à pressão do adversário.',
    imagePath: '/assets/aistudio/nympha_001_4a7933c6.jpeg',
    videoPath: '/assets/aistudio/nympha_001_8e54ba57.mp4',
    artVariant: 'nympha_spirit'
  },
  {
    id: 'nympha_005',
    version: 1,
    name: 'Seta de Coral',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 1,
    cost: 2,
    attack: 2,
    defense: 3,
    talent: 'abyssal_strike',
    talentName: 'Farpas Abissais',
    talentText: '+1 ATQ contra criaturas com DEF intacta (sem dano).',
    evolutions: ['nympha_006'],
    archetypeRole: 'Atacante preciso',
    rarity: 'comum',
    description: 'Ser esguio dos recifes escuros, especializado em quebrar defensores intactos logo no primeiro impacto.',
    imagePath: '/assets/aistudio/nympha_005_99422975.jpeg',
    videoPath: '/assets/aistudio/nympha_005_6734adb5.mp4',
    videoCropTop: true,
    artVariant: 'nympha_dart'
  },
  {
    id: 'nympha_007',
    version: 1,
    name: 'Vigia de Orvalho',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 1,
    cost: 2,
    attack: 1,
    defense: 4,
    talent: 'mist_veil',
    talentName: 'Véu de Névoa',
    talentText: 'Ao evoluir, recupera 2 de vida do seu Núcleo.',
    evolutions: ['nympha_008'],
    archetypeRole: 'Sentinela de controle',
    rarity: 'incomum',
    description: 'Condensa a umidade do ar em cortinas de névoa, protegendo o Desperto durante o início da batalha.',
    imagePath: '/assets/aistudio/nympha_007_64c11d7e.jpeg',
    videoPath: '/assets/aistudio/nympha_007_091f6b0e.mp4',
    videoCropTop: true,
    artVariant: 'nympha_sentinel'
  },

  // ===================== FAMÍLIA NYMPHA — EVOLUÇÕES (6) =====================
  {
    id: 'nympha_002',
    version: 1,
    name: 'Nympha Abissal',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 2,
    cost: 5,
    attack: 4,
    defense: 4,
    talent: 'abyssal_strike',
    talentName: 'Farpas Abissais',
    talentText: '+1 ATQ contra criaturas com DEF intacta (sem dano).',
    evolvesFrom: 'nympha_001',
    evolutions: ['nympha_009'],
    evolutionCondition: 'natural',
    evolutionConditionText: 'Em campo desde o início do turno.',
    archetypeRole: 'Predador das profundezas (Rota A)',
    rarity: 'incomum',
    description: 'Rota A de Nympha. Abandonou a superfície por fossas escuras, emergindo apenas para desferir golpes cirúrgicos.',
    imagePath: '/assets/aistudio/nympha_002_4ab850b4.jpeg',
    videoPath: '/assets/aistudio/nympha_002_e6be8556.mp4',
    videoCropTop: true,
    artVariant: 'nympha_abyssal'
  },
  {
    id: 'nympha_003',
    version: 1,
    name: 'Nympha das Marés',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 2,
    cost: 5,
    attack: 2,
    defense: 6,
    talent: 'tide_recovery',
    talentName: 'Maré Serena',
    talentText: 'Recupera 1 de DEF no início do seu turno.',
    evolvesFrom: 'nympha_001',
    evolutionCondition: 'elemental',
    evolutionConditionText: 'Pagar 5 de Energia (Água) em campo.',
    archetypeRole: 'Guardião das marés (Rota B)',
    rarity: 'incomum',
    description: 'Rota B de Nympha. Seu manto aquático fecha feridas a cada turno, exaurindo decks puramente explosivos.',
    imagePath: '/assets/aistudio/nympha_003_a7bfe54a.jpeg',
    videoPath: '/assets/aistudio/nympha_003_8d50eb25.mp4',
    videoCropTop: true,
    artVariant: 'nympha_tide'
  },
  {
    id: 'nympha_004',
    version: 1,
    name: 'Nympha Ancestral',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 2,
    cost: 5,
    attack: 3,
    defense: 5,
    talent: 'spirit_link',
    talentName: 'Elo Espiritual',
    talentText: 'Ao evoluir para esta forma, compra 1 carta.',
    evolvesFrom: 'nympha_001',
    evolutions: ['nympha_009'],
    evolutionCondition: 'especial',
    evolutionConditionText: 'Concede vantagem de cartas ao ascender.',
    archetypeRole: 'Espírito de água (Rota C)',
    rarity: 'rara',
    description: 'Rota C de Nympha. Desperta memórias da nascente primordial e amplia imediatamente o leque tático da mão.',
    imagePath: '/assets/aistudio/nympha_004_20e3ece1.jpeg',
    videoPath: '/assets/aistudio/nympha_004_194b82e2.mp4',
    videoCropTop: true,
    artVariant: 'nympha_elder'
  },
  {
    id: 'nympha_006',
    version: 1,
    name: 'Lança-Maremoto',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 2,
    cost: 5,
    attack: 4,
    defense: 5,
    talent: 'abyssal_strike',
    talentName: 'Farpas Abissais',
    talentText: '+1 ATQ contra criaturas com DEF intacta (sem dano).',
    evolvesFrom: 'nympha_005',
    evolutionCondition: 'natural',
    evolutionConditionText: 'Em campo desde o início do turno.',
    archetypeRole: 'Perfurador marinho',
    rarity: 'rara',
    description: 'Evolução de Seta de Coral. Transforma pressão hidrostática em estocadas capazes de derrubar guardiões.',
    imagePath: '/assets/aistudio/nympha_006_d6bde847.jpeg',
    videoPath: '/assets/aistudio/nympha_006_e2ddf596.mp4',
    videoCropTop: true,
    artVariant: 'nympha_spear'
  },
  {
    id: 'nympha_008',
    version: 1,
    name: 'Oráculo da Cerração',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 2,
    cost: 5,
    attack: 2,
    defense: 6,
    talent: 'mist_veil',
    talentName: 'Véu de Névoa',
    talentText: 'Ao evoluir, recupera 2 de vida do seu Núcleo.',
    evolvesFrom: 'nympha_007',
    evolutionCondition: 'elemental',
    evolutionConditionText: 'Pagar 5 de Energia em campo.',
    archetypeRole: 'Restaurador de controle',
    rarity: 'rara',
    description: 'Evolução de Vigia de Orvalho. Mantém o Núcleo estável mesmo sob intenso bombardeio de Fogo.',
    imagePath: '/assets/aistudio/nympha_008_d802efd9.jpeg',
    videoPath: '/assets/aistudio/nympha_008_27714d15.mp4',
    videoCropTop: true,
    artVariant: 'nympha_oracle'
  },
  {
    id: 'nympha_009',
    version: 1,
    name: 'Leviatã Nympha-Real',
    element: 'water',
    category: 'creature',
    lineage: 'nympha',
    stage: 3,
    cost: 7,
    attack: 5,
    defense: 8,
    talent: 'tide_recovery',
    talentName: 'Maré Serena',
    talentText: 'Causa 100% em sequência e recupera 1 DEF no início do seu turno.',
    evolvesFrom: 'nympha_002',
    evolutionCondition: 'especial',
    evolutionConditionText: 'Evoluir de Nympha Abissal ou Nympha Ancestral.',
    archetypeRole: 'Transcendência ápice',
    rarity: 'mitica',
    description: 'Guardiã ancestral das marés profundas. Coroada por corais raros, rege o ritmo inteiro da arena.',
    imagePath: '/assets/aistudio/nympha_009_4be80340.jpeg',
    videoPath: '/assets/aistudio/nympha_009_2d6fac2a.mp4',
    videoCropTop: true,
    artVariant: 'nympha_leviathan'
  },

  // ===================== MAGIAS (6) =====================
  {
    id: 'spell_001',
    version: 1,
    name: 'Lança de Brasa',
    element: 'fire',
    category: 'spell',
    cost: 2,
    spellEffect: 'direct_damage_2',
    rarity: 'comum',
    description: 'Causa 2 de dano a uma criatura inimiga (ou ao Núcleo se o campo adversário estiver vazio).',
    imagePath: '/assets/aistudio/spell_001_593b1026.jpeg',
    videoPath: '/assets/aistudio/spell_001_4ee602f6.mp4',
    videoCropTop: true,
    artVariant: 'spell_ember'
  },
  {
    id: 'spell_002',
    version: 1,
    name: 'Chuva de Cinzas',
    element: 'fire',
    category: 'spell',
    cost: 3,
    spellEffect: 'aoe_ember_1',
    rarity: 'incomum',
    description: 'Causa 1 de dano a todas as criaturas inimigas em campo. Ativa Instinto Predador.',
    imagePath: '/assets/aistudio/spell_002_7c1cb1a3.jpeg',
    artVariant: 'spell_ash'
  },
  {
    id: 'spell_003',
    version: 1,
    name: 'Fúria da Forja',
    element: 'fire',
    category: 'spell',
    cost: 1,
    spellEffect: 'buff_attack_2',
    rarity: 'comum',
    description: 'Concede +2 ATQ neste turno a uma criatura aliada.',
    imagePath: '/assets/aistudio/spell_003_769ad3c5.jpeg',
    artVariant: 'spell_forge'
  },
  {
    id: 'spell_004',
    version: 1,
    name: 'Orvalho Restaurador',
    element: 'water',
    category: 'spell',
    cost: 2,
    spellEffect: 'heal_creature_3',
    rarity: 'comum',
    description: 'Restaura 3 de DEF de uma criatura aliada ferida (sem ultrapassar sua DEF máxima).',
    imagePath: '/assets/aistudio/spell_004_dff94485.jpeg',
    artVariant: 'spell_dew'
  },
  {
    id: 'spell_005',
    version: 1,
    name: 'Muralha de Maré',
    element: 'water',
    category: 'spell',
    cost: 2,
    spellEffect: 'tide_shield_2',
    rarity: 'incomum',
    description: 'Recupera 2 de vida do seu Núcleo e protege uma criatura aliada (+1 DEF máx. temporário).',
    imagePath: '/assets/aistudio/spell_005_a8e54bde.jpeg',
    artVariant: 'spell_wall'
  },
  {
    id: 'spell_006',
    version: 1,
    name: 'Correntes de Sabedoria',
    element: 'arcane',
    category: 'spell',
    cost: 2,
    spellEffect: 'cleanse_and_draw',
    rarity: 'rara',
    description: 'Compra 2 cartas do grimório. Essencial para consistência de evoluções e combos.',
    imagePath: '/assets/aistudio/spell_006_47b09968.jpeg',
    artVariant: 'spell_wisdom'
  },

  // ===================== RELÍQUIAS (6) =====================
  {
    id: 'relic_001',
    version: 1,
    name: 'Garra de Obsidiana',
    element: 'fire',
    category: 'relic',
    cost: 1,
    relicEffect: 'atk_plus_1',
    rarity: 'comum',
    description: 'Equipamento. Concede +1 ATQ permanente à criatura equipada (mantida ao evoluir).',
    imagePath: '/assets/aistudio/relic_001_012163a3.jpeg',
    videoPath: '/assets/aistudio/relic_001_b8012f4d.mp4',
    videoCropTop: true,
    artVariant: 'relic_claw'
  },
  {
    id: 'relic_002',
    version: 1,
    name: 'Lâmina da Fornalha',
    element: 'fire',
    category: 'relic',
    cost: 2,
    relicEffect: 'ember_blade',
    rarity: 'incomum',
    description: 'Equipamento. Concede +2 ATQ permanente à criatura equipada.',
    imagePath: '/assets/aistudio/relic_002_8c83ffe0.jpeg',
    artVariant: 'relic_blade'
  },
  {
    id: 'relic_003',
    version: 1,
    name: 'Égide de Basalto',
    element: 'earth',
    category: 'relic',
    cost: 2,
    relicEffect: 'basalt_aegis',
    rarity: 'incomum',
    description: 'Equipamento. Concede +2 DEF máxima e restaura 2 de DEF imediata.',
    imagePath: '/assets/aistudio/relic_003_5eae9162.jpeg',
    artVariant: 'relic_shield'
  },
  {
    id: 'relic_004',
    version: 1,
    name: 'Couraça de Coral',
    element: 'water',
    category: 'relic',
    cost: 1,
    relicEffect: 'def_plus_2',
    rarity: 'comum',
    description: 'Equipamento. Concede +2 DEF máxima e cura 1 de dano atual.',
    imagePath: '/assets/aistudio/relic_004_8643449c.jpeg',
    artVariant: 'relic_coral'
  },
  {
    id: 'relic_005',
    version: 1,
    name: 'Amuleto de Pérola',
    element: 'water',
    category: 'relic',
    cost: 2,
    relicEffect: 'pearl_amulet',
    rarity: 'rara',
    description: 'Equipamento. +1 DEF e regenera 1 de vida do seu Núcleo ao encerrar seu turno.',
    imagePath: '/assets/aistudio/relic_005_20e96f95.jpeg',
    artVariant: 'relic_pearl'
  },
  {
    id: 'relic_006',
    version: 1,
    name: 'Lente Arcana',
    element: 'arcane',
    category: 'relic',
    cost: 2,
    relicEffect: 'tidal_lens',
    rarity: 'rara',
    description: 'Equipamento. +1 ATQ e +1 DEF máxima. Sinergia equilibrada para qualquer linhagem.',
    imagePath: '/assets/aistudio/relic_006_a0a91f11.jpeg',
    artVariant: 'relic_lens'
  }
];

export const CARD_MAP: Record<string, CardDef> = Object.fromEntries(
  CARD_CATALOG.map((c) => [c.id, c])
);

export const BASE_CREATURES = CARD_CATALOG.filter((c) => c.category === 'creature' && c.stage === 1);
export const EVOLVED_CREATURES = CARD_CATALOG.filter((c) => c.category === 'creature' && (c.stage ?? 1) >= 2);
export const SPELLS = CARD_CATALOG.filter((c) => c.category === 'spell');
export const RELICS = CARD_CATALOG.filter((c) => c.category === 'relic');

/**
 * Deck padrão de 30 cartas usando EVOLUÇÃO DIRETA (formas evoluídas ficam no grimório evolutivo,
 * não ocupam espaço na mão/compra — evitando o "dead draw" apontado na análise do GDD 0.1).
 */
export const DEFAULT_PLAYER_DECK_30: string[] = [
  // Criaturas Estágio I (14 cópias)
  'ignis_001', 'ignis_001', 'ignis_001',
  'ignis_005', 'ignis_005', 'ignis_005',
  'ignis_007', 'ignis_007',
  'nympha_001', 'nympha_001', 'nympha_001',
  'nympha_005', 'nympha_005',
  'nympha_007',
  // Magias (10 cópias)
  'spell_001', 'spell_001',
  'spell_002', 'spell_002',
  'spell_003', 'spell_003',
  'spell_004', 'spell_004',
  'spell_005',
  'spell_006',
  // Relíquias (6 cópias)
  'relic_001', 'relic_001',
  'relic_002',
  'relic_003',
  'relic_004',
  'relic_006',
];

export const AI_DECK_NYMPHA_CONTROL_30: string[] = [
  'nympha_001', 'nympha_001', 'nympha_001',
  'nympha_005', 'nympha_005', 'nympha_005',
  'nympha_007', 'nympha_007', 'nympha_007',
  'ignis_001', 'ignis_001',
  'ignis_007', 'ignis_007', 'ignis_007',
  'spell_001', 'spell_001',
  'spell_004', 'spell_004', 'spell_004',
  'spell_005', 'spell_005',
  'spell_006', 'spell_006',
  'spell_002',
  'relic_003', 'relic_003',
  'relic_004',
  'relic_005', 'relic_005',
  'relic_006',
];

export const AI_DECK_IGNIS_AGGRO_30: string[] = [
  'ignis_001', 'ignis_001', 'ignis_001',
  'ignis_005', 'ignis_005', 'ignis_005',
  'ignis_007', 'ignis_007',
  'nympha_005', 'nympha_005',
  'nympha_001', 'nympha_001', 'nympha_001',
  'ignis_007',
  'spell_001', 'spell_001', 'spell_001',
  'spell_002', 'spell_002',
  'spell_003', 'spell_003', 'spell_003',
  'spell_006',
  'spell_004',
  'relic_001', 'relic_001',
  'relic_002', 'relic_002',
  'relic_003',
  'relic_006',
];
