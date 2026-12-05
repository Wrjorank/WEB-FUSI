/** Bentuk yang dikembalikan Laravel di /api/v1. Dijaga agar sama persis. */

export interface Persona {
  name: string;
  level: number;
  arcana: string;
  inherits: string | null;
  unlock: string;
  /** Hadiah Social Link Rank 10 — baru bisa jadi hasil fusi setelah link maks. */
  reward: boolean;
  /** Persona party & DLC tidak pernah bisa jadi target. */
  selectable: boolean;
  note: string | null;
  stats: Stats | null;
  res: Affinities;
  innate: string[];
  learned: { name: string; level: number }[];
}

export interface Stats { st: number; ma: number; en: number; ag: number; lu: number }
export type Affinity = 'weak' | 'resist' | 'null' | 'repel' | 'drain';
/** Elemen netral tidak dicantumkan. */
export type Affinities = Partial<Record<string, Affinity>>;

export type BuildStyle = 'physical' | 'magic' | 'healer' | 'support' | 'hybrid';

export interface PersonaOption {
  persona: string;
  arcana: string;
  level: number;
  stats: Stats;
  res: Affinities;
  /** Skill build yang dipelajari persona ini sendiri. */
  free: number;
  score: number;
  reward: boolean;
  ai_pick: boolean;
}

export interface Skill {
  name: string;
  element: string | null;
  rank: number | null;
  inheritable: boolean;
  desc?: string | null;
  cost?: string | null;
  target?: string | null;
  power?: string | null;
  hits?: string | null;
}

export interface Meta {
  personas: Persona[];
  skills: Skill[];
  maxSkills: number;
}

export type SkillStatus = 'GRATIS' | 'WARISI' | 'MUSTAHIL';

export interface SkillOutcome {
  skill: string;
  status: SkillStatus;
  /** GRATIS: 'innate' atau 'Lv50'. */
  detail?: string;
  /** MUSTAHIL: alasan spesifik, tidak pernah generik. */
  reason?: string;
  donor?: string;
  donor_level?: number;
  n_candidates?: number;
  rf_score?: number | null;
  /** Donor yang sudah ketemu tapi skill-nya tetap gugur di tahap kapasitas. */
  was_donor?: string | null;
}

interface StepBase {
  no: number;
}

export interface GetStep extends StepBase {
  action: 'get';
  persona: string;
  arcana: string;
  base_level: number;
  grind_to: number | null;
  /** Benar-benar tidak punya resep fusi — Shuffle Time / Tartarus. */
  is_root: boolean;
  /** Resepnya memuat dirinya sendiri; harus diambil/difusi terpisah. */
  cycle: boolean;
  /** Batu loncatan yang sengaja tidak dibedah. */
  skipped: boolean;
  can_expand: boolean;
}

export interface ReuseStep extends StepBase {
  action: 'reuse';
  persona: string;
  level: number;
}

export interface FuseStep extends StepBase {
  action: 'fuse';
  /** Sudah berlabel level, contoh: "Orpheus (Lv1)". */
  ingredients: string[];
  /** Nama mentah, untuk mencocokkan langkah get/reuse ke fusi ini. */
  ingredient_names: string[];
  result: string;
  inherit_from: Record<string, string[]>;
  inherit: string[];
  total_skills: number;
  need_total: number;
  filler_need: number;
  pad: Record<string, number>;
  grind_to: number | null;
}

export type Step = GetStep | ReuseStep | FuseStep;

export interface Summary {
  verdict: string;
  got: number;
  wanted: number;
  /** Semua fusi dari nol, bahan dibedah sampai akar. */
  fusions: number;
  /** Fusi wajib kalau semua bahan sudah dimiliki. */
  core_fusions?: number;
  cost: number;
  depth: number;
  nodes: number;
  ms: number;
  rf: boolean;
  rf_rows_scored: number;
  rf_note: string | null;
}

export interface LevelUpEvent {
  level: number;
  skill: string;
  action: string;
}

export interface Plan {
  target: string;
  mc: number;
  skills: SkillOutcome[];
  results: SkillOutcome[];
  steps: Step[];
  summary: Summary;
  levelup_schedule: LevelUpEvent[];
  tree: string[];
  tree_json?: TreeNode;
  mutation_risk: { skill: string; becomes: string; from_level: number | null }[];
  verified: boolean;
  final_skills: string[];
}

export type TreeKind = 'fuse' | 'root' | 'skipped' | 'cycle' | 'leaf';

/** Satu simpul pohon fusi untuk grafik bracket. */
export interface TreeNode {
  id: number;
  name: string;
  arcana: string;
  base_level: number;
  /** Level yang harus dicapai (bisa > base_level kalau perlu grind). */
  level: number;
  /** Skill yang diwarisi node ini dari bahannya. */
  inherit: string[];
  /** Skill yang dipelajari node ini sendiri dan dipakai di rencana. */
  own: string[];
  /** Skill yang node ini turunkan ke induknya. */
  passes: string[];
  /** Diurai hanya untuk menunjukkan cara mendapatkan bahan, bukan bagian inti. */
  filler: boolean;
  special: boolean;
  kind: TreeKind;
  /** Subtree yang sama sudah digambar di tempat lain. */
  ref: boolean;
  children: TreeNode[];
}

export interface PlanRequest {
  persona: string;
  mc: number;
  skills: string[];
  fast: boolean;
  leafdepth: number;
  expandAll: boolean;
  unlocked: boolean;
}

export interface AskRequest {
  prompt: string;
  mc: number | null;
  unlocked: boolean;
  fast: boolean;
  leafdepth: number;
  expandAll: boolean;
}

/** Build yang dipilih AI, sebelum dihitung solver. */
export interface AiBuild {
  persona: string;
  mc: number;
  skills: string[];
  reason: string;
  /** Nama skill dari AI yang tidak ada di database. */
  dropped: string[];
  /** Berapa kali AI merevisi setelah ditolak rule engine. */
  revisions: number;
  /** Penolakan yang masih tersisa setelah revisi terakhir. */
  unresolved: string[];
  reward: boolean;
  style?: BuildStyle;
  resist?: string[];
  ai_pick?: string;
  /** Persona alternatif yang sanggup membawa semua skill, urut skor stat. */
  options?: PersonaOption[];
}

export interface AskResult {
  plan: Plan | null;
  ai: AiBuild | null;
}

/**
 * Satu fusi beserta persona yang harus disiapkan lebih dulu.
 * Bab = fusi, sub-bab = bahan. Dirakit di klien dari daftar langkah yang datar.
 */
export interface Chapter {
  fusion: FuseStep | null;
  prepare: (GetStep | ReuseStep)[];
}
