export type JobType = 'milestone' | 'water' | 'fertilizer' | 'care';
export type Site = 'field' | 'nursery' | 'well' | 'bunds' | 'floor';
export type JobAction =
  | 'plough' | 'sow' | 'dig' | 'build' | 'water' | 'level' | 'transplant'
  | 'weed' | 'spread' | 'inspect' | 'trap' | 'scarecrow' | 'drain' | 'scare' | 'sweep' | 'harvest';

/** One row of a 30-day crop plan. A new crop is a new array of these, not new code. */
export interface CropDay {
  day: number;
  job: string;
  /** Short imperative used on the Today screen. */
  short: string;
  /** One line that says what changed once the job is done. */
  result: string;
  type: JobType;
  site: Site;
  action: JobAction;
}

/** full = a day of work (75% or more), half = 50% to 74%, missed = under 50% or no tasks, rest = the farm stood still. */
export type Outcome = 'full' | 'half' | 'rest' | 'missed';

export interface Task {
  id: string;
  title: string;
  /** The daily list this task is on. Lists count rest days, so this is `listDay`, not the farm day. */
  day: number;
  done: boolean;
  doneAt?: number;
  /** The monthly goal it is for. */
  goalId?: string;
  /** When the task is a goal step pulled into today. */
  stepId?: string;
  /** Only on lists from before version 2: never counts for or against the day. */
  extra?: boolean;
  /** Left over from yesterday: finishes yesterday's farm job, and does nothing for today's. */
  carried?: boolean;
}

export interface Habit {
  id: string;
  title: string;
  goal: boolean;
  /** Season and list day ("2:14") on which it was done. */
  done: Record<string, true>;
  createdKey: string;
}

export interface GoalStep { id: string; title: string; done: boolean; /** Farm day, for showing. */ doneDay?: number; /** List day, for counting goal work. */ doneList?: number; stretch?: boolean }
/** One of the month's goals. */
export interface Goal { id: string; title: string; steps: GoalStep[]; completedDay?: number }
/** What people type before a goal exists. */
export interface GoalDraft { title: string; steps: string[] }
export interface WeekGoal { week: number; title: string; done: boolean }

export interface JobRecord {
  /** Share of the job that got done, anywhere from 0 to 1. */
  credit: number;
  /** The most this job can still reach. Below 1 when it was late. */
  cap: number;
  /** 'no-bag' and 'attack' only appear in seasons from before version 2. */
  why?: 'late' | 'no-bag' | 'attack' | 'partial';
}

/** One closed calendar day. Results are in list order: results[i] closed list i + 1. */
export interface DayResult {
  /** The farm day that was open. A rest day leaves it open, so it can appear more than once. */
  day: number;
  outcome: Outcome;
  done: number;
  total: number;
  goalWork: boolean;
  points: number;
  date: string;
  /** From before version 2: a second half day in a row, which counted as missed. */
  secondHalf?: boolean;
}

export interface Attacks { pests: boolean }
export type SeasonStatus = 'growing' | 'harvested' | 'dead';

export interface Leftover {
  /** Farm day of the job. */
  day: number;
  /** Share of that job done when its day closed. */
  base: number;
  /** Tasks left unfinished. Each one carried over and finished does an equal part of the rest. */
  tasks: number;
  /** Yesterday was a rest day, so the same farm day is still open and the tasks simply move on to today. */
  held?: boolean;
  choice?: 'added' | 'no';
}

export interface Season {
  n: number;
  crop: 'rice';
  startDate: string;
  /** Calendar date of the list that is open now. Closing moves it on by one; a pause moves it further. */
  date: string;
  /** Farm day that is open now, or the last one once the season is over. Rest days and pauses do not move it. */
  day: number;
  lives: number;
  streak: number;
  tokens: number;
  /** Days of goal work since the last free bag. */
  goalDays: number;
  attacks: Attacks;
  status: SeasonStatus;
  /** Share of the crop lost in patches, 0 to 1. */
  damage?: number;
  /** Fertilizer days that passed without a bag. */
  unfed?: number;
  /** Patches that will be lost once there is rice in the field. */
  patchesDue?: number;
  /** Patches lost in the last pest attack, which pesticide can partly save. */
  lastPatches?: number;
  /** Keyed by farm day. */
  jobs: Record<number, JobRecord>;
  results: DayResult[];
  /** What yesterday left undone. Lasts one day. */
  leftover?: Leftover;
  restPlanned?: boolean;
  harvest?: { yield: number; goal: number; points: number; sacks: number };
  /** Only in farms that paused under the old rule of one pause a season. */
  pauseUsed?: boolean;
  pausedUntil?: string;
}

export interface PointsEntry { id: string; amount: number; reason: string; season: number; day: number; at: number; /** Set when a task earned this. */ taskId?: string; list?: number }

export type ShopId =
  | 'farmhand' | 'pesticide' | 'fertilizer'
  | 'flowers' | 'land' | 'cattle'
  | 'hens' | 'dog' | 'peacock' | 'lanterns' | 'swing' | 'colours'
  | DressId | OrnamentId | PlantId;
/** Clothes and ornaments from the shop have the same id here, in `Look` and in `owned`. */
export type DressId = 'silkSaree' | 'silkSkirt' | 'silkVeshti' | 'jubba';
export type OrnamentId = 'templeNecklace' | 'nethiChutti' | 'goldChain' | 'kaappu';
/** Ornamental plants. One is bought for one plot, so there can be several of each. */
export type PlantId = 'hibiscus' | 'croton' | 'oleander' | 'waterLily' | 'reeds';
export type PlotId = 'stepsLeft' | 'stepsRight' | 'sideWall' | 'tulasi' | 'yardEdge' | 'yardCorner' | 'pondFar' | 'pondLeft' | 'pondRight' | 'pondFront';
export interface Planting { id: PlantId; plot: PlotId }

/** Who the farmer is. This decides which choices are offered; 'any' picks from both lists. */
export type Gender = 'woman' | 'man' | 'any';
export type SkinId = 'deep' | 'brown' | 'warm' | 'light' | 'fair';
export type HairId = 'bun' | 'braid' | 'free' | 'doubleBraid' | 'sidePart' | 'slicked' | 'curly' | 'longTied';
export type HairColourId = 'black' | 'darkBrown' | 'brown' | 'grey' | 'plum';
export type BeardId = 'none' | 'moustache' | 'stubble' | 'full';
export type ClothColour = 'pink' | 'white' | 'green' | 'blue' | 'gold' | 'red' | 'violet';
export type TopId = 'blouse' | 'shirt' | 'tshirt' | 'jubba';
export type BottomId = 'saree' | 'halfSaree' | 'veshti' | 'lungi' | 'silkSaree' | 'silkSkirt' | 'silkVeshti';
export type ExtraId = 'rose' | 'jasmine' | 'smallEarrings' | 'jhumka' | 'roundBindi' | 'halfDiamondBindi' | 'glasses' | 'towel' | 'watch' | 'bangles' | OrnamentId;
export interface Garment<Id extends string> { id: Id; colour: ClothColour }
/** What the farmer looks like. The names, colours and rules for each id are in look.ts. */
export interface Look {
  gender: Gender;
  skin: SkinId;
  hair: HairId; hairColour: HairColourId;
  beard: BeardId;
  clothes: { top: Garment<TopId>; bottom: Garment<BottomId> };
  /** Everything worn on top, all at once. At most one per slot, in catalogue order. */
  extras: ExtraId[];
}

export interface FocusSession { id: string; minutes: number; label: string; place: string; at: number }
/** `day` is the list day, so every calendar day has its own pattern. */
export interface KolamEntry { season: number; day: number; seed: number; date: string; coloured: boolean }

/** The last pause. `until` is the date the farm starts again. The reason stays in this browser. */
export interface PauseRecord { from: string; until: string; days: number; cost: number; reason: string }

export interface GameState {
  v: 3;
  /** The farmer's name. Missing until someone from before version 3 has been asked, and empty when they left it out. */
  farmerName?: string;
  /** From before version 3, when farms had names. Kept so nothing is lost, and never shown. */
  oldFarmName?: string;
  look: Look;
  season: Season;
  /** Never empty. */
  goals: Goal[];
  weekGoals: WeekGoal[];
  tasks: Task[];
  habits: Habit[];
  ledger: PointsEntry[];
  bags: number;
  owned: ShopId[];
  /** What grows in each plot by the house and in the pond. Missing in farms from before the shop had plants. */
  plants?: Planting[];
  kolams: KolamEntry[];
  focus: FocusSession[];
  badges: string[];
  pause?: PauseRecord;
  past: { n: number; status: SeasonStatus; /** Titles of all its goals. */ goal: string; yield: number; points: number; endDate: string }[];
}
