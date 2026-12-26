import { ownTasks } from './engine';
import type { GameState } from './types';

/** The words on a photo: today's own tasks, counted at the moment it is taken. */
export function photoCaption(g: GameState): string {
  if (g.season.status === 'harvested') return `Season ${g.season.n} is harvested`;
  if (g.season.status === 'dead') return `The end of season ${g.season.n}`;
  const own = ownTasks(g), done = own.filter((t) => t.done).length;
  if (!own.length) return 'A quiet day on the farm';
  return `${done}/${own.length} ${own.length === 1 ? 'task' : 'tasks'} completed`;
}
/** The small line under it: the farmer's name when there is one, and the day. */
export const photoPlace = (g: GameState) => [g.farmerName, g.season.status === 'growing' ? (g.farmerName ? 'day' : 'Day') + ` ${g.season.day}` : ''].filter(Boolean).join(', ') || 'Growlist';
