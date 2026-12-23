/** Which class sings which voice, and how many of each may sound at once. */
import type { VoiceName } from '../catalogue';
import type { Voice } from './voice';
import {
  ApsVoice,
  BeeperVoice,
  CarVoice,
  FireVoice,
  GongVoice,
  HeavyVoice,
  HornVoice,
  SirenVoice,
  SiteVoice,
  TramVoice,
  WhooshVoice,
} from './street';
import {
  BellVoice,
  BirdVoice,
  CicadaVoice,
  CricketVoice,
  CrowdVoice,
  GullVoice,
  LeavesVoice,
  RaccoonVoice,
  TalkVoice,
  ThunderVoice,
  TrainHornVoice,
  WaterVoice,
} from './nature';
import { ImpactVoice, ScrapeVoice } from './impact';
import { ShoutVoice } from './babble';
import { UiVoice } from './ui';

export const POOLS: Record<VoiceName, [make: () => Voice, count: number]> = {
  car: [() => new CarVoice(), 9],
  heavy: [() => new HeavyVoice(), 3],
  tram: [() => new TramVoice(), 3],
  horn: [() => new HornVoice(), 4],
  siren: [() => new SirenVoice(), 2],
  aps: [() => new ApsVoice(), 3],
  beeper: [() => new BeeperVoice(), 1],
  site: [() => new SiteVoice(), 1],
  gull: [() => new GullVoice(), 3],
  raccoon: [() => new RaccoonVoice(), 2],
  cicada: [() => new CicadaVoice(), 3],
  cricket: [() => new CricketVoice(), 2],
  bird: [() => new BirdVoice(), 3],
  leaves: [() => new LeavesVoice(), 3],
  water: [() => new WaterVoice(), 3],
  thunder: [() => new ThunderVoice(), 2],
  trainHorn: [() => new TrainHornVoice(), 1],
  bell: [() => new BellVoice(), 2],
  crowd: [() => new CrowdVoice(), 1],
  talk: [() => new TalkVoice(), 3],
  shout: [() => new ShoutVoice(), 2],
  impact: [() => new ImpactVoice(), 6],
  scrape: [() => new ScrapeVoice(), 1],
  ui: [() => new UiVoice(), 6],
  whoosh: [() => new WhooshVoice(), 4],
  fire: [() => new FireVoice(), 3],
  gong: [() => new GongVoice(), 2],
};
