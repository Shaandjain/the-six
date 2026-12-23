import { critters } from './critters.ts';
import { curb } from './curb.ts';
import { extras } from './extras.ts';
import { food } from './food.ts';
import { furniture } from './furniture.ts';
import { lamps } from './lamps.ts';
import { park } from './park.ts';
import type { Model } from './parts.ts';
import { streets } from './street.ts';
import { works } from './works.ts';

export type { Model };

export const MODELS: Record<string, Model> = {
  ...lamps,
  ...streets,
  ...furniture,
  ...curb,
  ...works,
  ...food,
  ...park,
  ...extras,
  ...critters,
};
