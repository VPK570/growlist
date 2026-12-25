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

export type Outcome = 'full' | 'half' | 'rest' | 'missed';

export interface Task {
  id: string;
  title: string;
  /** Season day this task belongs to. */
  day: number;
  done: boolean;
  doneAt?: number;
  /** Tied to the monthly goal. */
  goal: boolean;
  /** When the task is a goal step pulled into today. */
  stepId?: string;
  /** Added after the list locked: never counts for or against the day. */
  extra?: boolean;
  /** Left over from yesterday's half day. */
  carried?: boolean;
}

export interface Habit {
  id: string;
  title: string;
  goal: boolean;
  /** Season-qualified day keys ("2:14") on which it was done. */
  done: Record<string, true>;
  createdKey: string;
}

export interface GoalStep { id: string; title: string; done: boolean; doneDay?: number; stretch?: boolean }
export interface Goal { title: string; steps: GoalStep[]; completedDay?: number }
export interface WeekGoal { week: number; title: string; done: boolean }

export interface JobRecord {
  /** 0 = not done, 0.5 = half, 1 = done. */
  credit: number;
  /** The most this job can still reach. Below 1 when it was late, had no fertilizer, or an attack was active. */
  cap: number;
  why?: 'late' | 'no-bag' | 'attack' | 'partial';
}

export interface DayResult {
  day: number;
  outcome: Outcome;
  done: number;
  total: number;
  goalWork: boolean;
  points: number;
  date: string;
  /** Second half day in a row, so it counted as missed. */
  secondHalf?: boolean;
}

export interface Attacks { pests: boolean; drought: boolean }
export type SeasonStatus = 'growing' | 'harvested' | 'dead';

export interface Season {
  n: number;
  crop: 'rice';
  startDate: string;
  day: number;
  lives: number;
  streak: number;
  tokens: number;
  goalDays: number;
  attacks: Attacks;
  status: SeasonStatus;
  jobs: Record<number, JobRecord>;
  results: DayResult[];
  /** Day whose half job is finished if the next day is full. */
  pendingHalf?: number;
  restPlanned?: boolean;
  harvest?: { yield: number; goal: number; points: number; sacks: number };
  pauseUsed?: boolean;
  pausedUntil?: string;
}

export interface PointsEntry { id: string; amount: number; reason: string; season: number; day: number; at: number }

export type ShopId =
  | 'farmhand' | 'pesticide' | 'water' | 'fertilizer'
  | 'flowers' | 'land' | 'cattle'
  | 'hens' | 'dog' | 'peacock' | 'lanterns' | 'swing' | 'colours';

/** Who the farmer is. This decides which choices are offered; 'any' picks from both lists. */
export type Gender = 'woman' | 'man' | 'any';
export type SkinId = 'deep' | 'brown' | 'warm' | 'light' | 'fair';
export type HairId = 'bun' | 'braid' | 'free' | 'doubleBraid' | 'sidePart' | 'slicked' | 'curly' | 'longTied';
export type HairColourId = 'black' | 'darkBrown' | 'brown' | 'grey' | 'plum';
export type BeardId = 'none' | 'moustache' | 'stubble' | 'full';
export type ClothColour = 'pink' | 'white' | 'green' | 'blue' | 'gold' | 'red' | 'violet';
export type TopId = 'blouse' | 'shirt' | 'tshirt';
export type BottomId = 'saree' | 'halfSaree' | 'veshti' | 'lungi';
export type ExtraId = 'rose' | 'jasmine' | 'smallEarrings' | 'jhumka' | 'roundBindi' | 'halfDiamondBindi' | 'glasses' | 'towel' | 'watch' | 'bangles';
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
export interface KolamEntry { season: number; day: number; seed: number; date: string; coloured: boolean }

export interface GameState {
  v: 1;
  farmName: string;
  look: Look;
  season: Season;
  goal: Goal;
  weekGoals: WeekGoal[];
  tasks: Task[];
  habits: Habit[];
  ledger: PointsEntry[];
  bags: number;
  owned: ShopId[];
  kolams: KolamEntry[];
  focus: FocusSession[];
  badges: string[];
  past: { n: number; status: SeasonStatus; goal: string; yield: number; points: number; endDate: string }[];
}
