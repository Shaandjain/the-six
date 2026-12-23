/** Contracts between game modules. Types only: no module imports another module's implementation, everything goes
 *  through `Ctx`. World space: right-handed, metres, +Y up, +X grid-east (along Queen), -Z grid-north (up Yonge), +Z
 *  toward the lake. Yaw 0 faces -Z, positive yaw turns left. */
import type { Gpu } from '../gpu/device';
import type { Renderer } from '../render/renderer';
import type { Quat, Vec3 } from '../core/math';
import type { SurfaceTag } from '../materials/table';

/** Every module exports a factory `create<Name>(ctx): Module & Api` and assigns its api onto ctx in init(). Update
 *  order is the registration order in src/main.ts. */
export interface Module {
  name: string;
  init?(): Promise<void> | void;
  /** fixed physics step, h seconds (1/120). Vehicle dynamics sub-steps inside. */
  fixed?(h: number): void;
  /** once per rendered frame before drawing. dt is game time (0 when paused, scaled in slow motion), real is wall-clock
   *  seconds */
  update?(dt: number, real: number): void;
  /** after r.render(): HUD and anything that reads final state */
  late?(dt: number, real: number): void;
  dispose?(): void;
}

export interface Ctx {
  gpu: Gpu;
  r: Renderer;
  canvas: HTMLCanvasElement;
  /** DOM layer above the canvas */
  ui: HTMLElement;
  bus: Bus;
  settings: Settings;
  input: InputApi;
  city: CityApi;
  physics: PhysicsApi;
  player: PlayerApi;
  camera: CameraApi;
  traffic: TrafficApi;
  people: PeopleApi;
  fx: FxApi;
  audio: AudioApi;
  missions: MissionApi;
  hud: HudApi;
  weather: WeatherApi;
  /** fade out, load the area, drop the car there, fade in (teleports, mission starts, "take the subway") */
  travel(pos: Vec3, yaw: number): Promise<void>;
  /** set while menus, map or photo mode own the screen */
  mode: 'boot' | 'title' | 'drive' | 'map' | 'pause' | 'photo' | 'cutscene';
  /** game seconds since start (stops while paused) and interpolation factor between the last two fixed steps */
  time: number;
  alpha: number;
  /** short slow motion (finish line, heavy impact): eases to `scale`, holds for wall-clock seconds, eases back.
   *  timeScale is what runs right now, for audio pitch and the like */
  slowMo(scale: number, seconds: number): void;
  timeScale: number;
}

// ---------------------------------------------------------------- events
export interface Events {
  /** loading progress before the title: done/total steps, label says honestly what is loading */
  'boot': { step: string; label: string; done: number; total: number };
  'collision': {
    pos: Vec3;
    normal: Vec3;
    impulse: number;
    /** m/s closing speed */
    speed: number;
    other: 'building' | 'car' | 'streetcar' | 'pole' | 'barrier' | 'prop' | 'ground' | 'person';
    tag?: SurfaceTag;
  };
  'prop-hit': { type: string; pos: Vec3; speed: number };
  'gear': { from: number; to: number };
  'backfire': { pos: Vec3 };
  'rev-limit': {};
  'surface': { wheel: number; from: SurfaceTag; to: SurfaceTag };
  /** emitted once at the closest approach. gap in metres between the bodies, closing in m/s, side -1 left +1 right of
   *  the player */
  'near-miss': {
    pos: Vec3;
    speed: number;
    other: 'car' | 'streetcar' | 'person';
    gap?: number;
    closing?: number;
    side?: -1 | 1;
    oncoming?: boolean;
    agent?: number;
  };
  /** somebody had to jump out of the way: the skill chain is lost */
  'dodge': { pos: Vec3; id: number };
  'rewind': { on: boolean };
  'red-light': { road: string };
  'speeding': { over: number; limit: number };
  'enter-road': { name: string };
  'enter-hood': { name: string };
  'mission': {
    id: string;
    phase: 'offer' | 'start' | 'stage' | 'complete' | 'fail' | 'quit';
    stage?: number;
    reason?: string;
  };
  'skill': {
    kind: 'drift' | 'near-miss' | 'speed' | 'air' | 'clean' | 'smash' | 'streetcar-slalom';
    points: number;
    label: string;
  };
  /** the running skill chain, sent on every change and ten times a second while it runs. mult 1..7, left/max seconds
   *  until it banks, last = newest skill */
  'chain': {
    base: number;
    mult: number;
    left: number;
    max: number;
    count: number;
    state: 'run' | 'graze' | 'bank' | 'lost';
    last?: string;
  };
  'toast': { title: string; body?: string; icon?: string; seconds?: number };
  /** the radio starts or ends a rush-hour song: while it is on, the skill chain may grow to x7 (game-feel.md 12.1,
   *  14.1) */
  'rush-hour': { on: boolean; seconds: number };
  'teleport': { pos: Vec3; yaw: number };
  'reset': {};
  'horn': { on: boolean };
  'time-of-day': { hour: number };
  'weather': { name: WeatherName };
  /** road graph, lanes, signals, POIs are loaded (once, during boot) */
  'city': {};
  /** a 256 m tile appeared around the player or is about to leave; `tile` is only valid during the call */
  'tile': { key: string; live: boolean; tile: CityTile };
  'settings': { key: keyof Settings };
  'mode': { from: Ctx['mode']; to: Ctx['mode'] };
}

export interface Bus {
  on<K extends keyof Events>(k: K, f: (e: Events[K]) => void): () => void;
  emit<K extends keyof Events>(k: K, e: Events[K]): void;
}

export type WeatherName = 'clear' | 'cloudy' | 'overcast' | 'rain' | 'wet' | 'snow' | 'fog';

// ---------------------------------------------------------------- settings
export interface Settings {
  quality: 'low' | 'medium' | 'high' | 'ultra';
  /** output pixel ratio cap */
  dpr: number;
  renderScale: number;
  dynamicRes: boolean;
  /** frame rate target; 120 only makes sense on a 120 Hz display with a low preset */
  fps: 60 | 120;
  hdr: 'auto' | 'on' | 'off';
  hdrBrightness: number;
  gi: boolean;
  reflections: boolean;
  /** 1 = the 8.3 ms exposure */
  motionBlur: number;
  bloom: number;
  /** vertical degrees of the chase camera at rest on a 16:9 window; speed widens it (game-feel.md 10.1) */
  fov: number;
  units: 'kmh' | 'mph';
  gearbox: 'auto' | 'manual';
  tc: 0 | 1 | 2 | 3;
  abs: boolean;
  stability: 0 | 1 | 2;
  steeringAssist: number;
  brakeAssist: number;
  damage: boolean;
  line: boolean;
  trafficDensity: number;
  peopleDensity: number;
  master: number;
  engine: number;
  ambience: number;
  music: number;
  radio: number;
  minimapNorthUp: boolean;
  hudScale: number;
  /** only the speed stays on screen */
  quietHud: boolean;
  subtitles: boolean;
  /** px */
  subtitleSize: 20 | 24 | 30;
  reduceMotion: boolean;
  /** camera shake 0..1 */
  shake: number;
  /** gamepad: rumble strength 0..1, stick dead zone 0..0.3 */
  rumble: number;
  deadZone: number;
  /** 0.7..1, slows missions down for whoever needs it */
  gameSpeed: number;
  /** car look, ids from src/game/garage.ts */
  paint: string;
  wheelFinish: string;
  caliper: string;
  /** up to 8 characters */
  plate: string;
}

export interface WeatherApi extends Module {
  name: WeatherName;
  /** blend to a preset over some game seconds */
  set(name: WeatherName, seconds?: number): void;
  /** hours of game time per real minute, averaged over a day; 0 freezes the sun */
  dayRate: number;
  /** false: the clock runs slower while the sun is low and faster at noon and at night. true: always dayRate, for
   *  scripted light */
  even: boolean;
  setHour(h: number): void;
}

// ---------------------------------------------------------------- input
export interface InputApi extends Module {
  /** smoothed analogue controls, -1..1 steer (positive = LEFT, same sign as yaw), 0..1 pedals */
  steer: number;
  throttle: number;
  brake: number;
  handbrake: number;
  /** true only on the frame of the press */
  pressed(a: Action): boolean;
  held(a: Action): boolean;
  /** camera look in radians, already scaled */
  look: { x: number; y: number };
  device: 'keyboard' | 'gamepad';
  rumble(strong: number, weak: number, ms: number, triggers?: { left?: number; right?: number }): void;
  /** human-readable binding for prompts, e.g. "E" or "X button" */
  label(a: Action): string;
}

export type Action =
  | 'shiftUp'
  | 'shiftDown'
  | 'camera'
  | 'lookBack'
  | 'horn'
  | 'lights'
  | 'drs'
  | 'reset'
  | 'rewind'
  | 'map'
  | 'pause'
  | 'photo'
  | 'radio'
  | 'interact'
  | 'toggleGI'
  | 'splitGI'
  | 'debug'
  | 'timeForward'
  | 'weatherNext'
  | 'indicatorLeft'
  | 'indicatorRight'
  | 'confirm'
  | 'back'
  | 'up'
  | 'down'
  | 'left'
  | 'right';

// ---------------------------------------------------------------- city
export interface GroundHit {
  y: number;
  n: Vec3;
  tag: SurfaceTag;
  /** on a bridge or elevated expressway */
  deck: boolean;
}

export interface RoadEdge {
  id: number;
  a: number;
  b: number;
  name: string;
  cls: number;
  /** km/h */
  limit: number;
  lanes: number;
  oneway: boolean;
  length: number;
  width: number;
  layer: number;
  /** centreline xyz triplets a->b */
  pts: Float32Array;
  hood: number;
}

export interface RoadNode {
  id: number;
  pos: Vec3;
  edges: number[];
  signal: number;
}

export interface RoadHit {
  edge: RoadEdge;
  /** metres from a */
  s: number;
  /** signed lateral offset, + = right of a->b */
  off: number;
  pos: Vec3;
  yaw: number;
  dist: number;
}

export interface Lane {
  id: number;
  /** road edge, -1 for a connector through an intersection */
  edge: number;
  /** 1 along a->b of the edge, -1 against it, 0 connector */
  dir: -1 | 0 | 1;
  /** drive direction polyline xyz */
  pts: Float32Array;
  length: number;
  limit: number;
  left: number;
  right: number;
  next: number[];
  kind: 'car' | 'streetcar' | 'mixed' | 'bike' | 'parking';
  /** stop line distance from lane end, <0 = none */
  stop: number;
  signal: number;
  group: number;
  turn: 'S' | 'L' | 'R' | 'U';
}

export interface Signal {
  id: number;
  pos: Vec3;
  /** seconds */
  cycle: number;
  offset: number;
  /** for 'walk' groups yellow = flashing hand with countdown; yaw = travel direction of the approach */
  groups: {
    green: [number, number];
    yellow: number;
    kind: 'car' | 'left' | 'walk' | 'streetcar' | 'bike';
    yaw: number;
  }[];
}

export interface Poi {
  id: string;
  name: string;
  kind: string;
  pos: Vec3;
  yaw: number;
  road?: string;
  hood?: string;
}

export interface Route {
  pts: Float32Array;
  length: number;
  turns: { s: number; dir: 'left' | 'right' | 'straight' | 'uturn'; road: string }[];
}

export interface LaneHit {
  lane: Lane;
  /** metres from the lane start */
  s: number;
  /** signed lateral offset, + = right */
  off: number;
  pos: Vec3;
  yaw: number;
  dist: number;
}

/** Walking network. Straight segments, every bend is a node. */
export interface WalkNode {
  id: number;
  pos: Vec3;
  edges: number[];
}

export interface WalkEdge {
  id: number;
  a: number;
  b: number;
  length: number;
  width: number;
  kind: 'sidewalk' | 'crosswalk' | 'path' | 'square';
  /** crosswalks with a signal: signal and its 'walk' group, else -1 */
  signal: number;
  group: number;
  /** road edge beside it or crossed, -1 none */
  edge: number;
}

export interface TransitLine {
  ref: string;
  name: string;
  kind: 'streetcar' | 'subway' | 'rail' | 'ferry';
  color: string;
  parts: Float32Array[];
}

export interface TransitStop {
  id: number;
  pos: Vec3;
  /** where a waiting person looks */
  yaw: number;
  name: string;
  /** "501 301" */
  refs: string;
  kind: 'streetcar' | 'bus' | 'subway' | 'go' | 'ferry';
  /** lane and metres along it where the front of the vehicle stops, -1 none */
  lane: number;
  s: number;
}

/** Flat map shapes: shape i owns points at[i]..at[i+1] of xz, coordinates times `unit` = metres */
export interface MapShapes {
  unit: number;
  at: Uint32Array;
  xz: Int16Array;
  kind: Uint8Array;
}

/** buildings: footprints. areas: 0 water 1 park 2 rail land 3 square 4 beach, +128 = hole in the ring before it. lines:
 *  0 rail 1 ferry 2 path */
export interface CityMap {
  buildings: MapShapes;
  areas: MapShapes;
  lines: MapShapes;
}

export interface CityTile {
  key: string;
  ix: number;
  iz: number;
  /** off-street parking stalls, x y z yaw each */
  stalls: Float32Array;
  /** props: type names, x y z yaw each, seeds */
  propTypes: string[];
  props: Float32Array;
  seeds: Uint32Array;
}

export interface CityApi extends Module {
  edges: RoadEdge[];
  nodes: RoadNode[];
  lanes: Lane[];
  signals: Signal[];
  pois: Poi[];
  hoods: { name: string; poly: Float32Array }[];
  walkNodes: WalkNode[];
  walkEdges: WalkEdge[];
  stops: TransitStop[];
  lines: TransitLine[];
  map: CityMap;
  /** near ring loaded: safe to drop the car */
  ready: boolean;
  bounds: { min: [number, number]; max: [number, number] };
  /** highest drivable surface at or below y + 1.2 (y omitted = topmost ground, ignoring decks). Like all hits here the
   *  result is recycled after 64 further calls: copy what you keep */
  ground(x: number, z: number, y?: number): GroundHit;
  nearestRoad(x: number, z: number, y?: number, maxDist?: number): RoadHit | null;
  /** closest lane a car may use; with yaw only lanes that run roughly that way */
  nearestLane(x: number, z: number, y?: number, yaw?: number, maxDist?: number): LaneHit | null;
  hoodAt(x: number, z: number): string;
  route(from: Vec3, to: Vec3): Route | null;
  poi(id: string): Poi | undefined;
  /** 0 red 1 yellow 2 green for a signal group now */
  signalState(signal: number, group: number): 0 | 1 | 2;
  /** force tiles around a point to load (teleports, mission starts) */
  prefetch(p: Vec3): Promise<void>;
  /** true if there is a deck or tunnel roof overhead (audio, rain) */
  covered(p: Vec3): boolean;
}

// ---------------------------------------------------------------- physics
export interface RayHit {
  dist: number;
  pos: Vec3;
  normal: Vec3;
  tag: SurfaceTag;
  kind: 'ground' | 'building' | 'prop' | 'car' | 'other';
  id: number;
}

export interface PhysicsApi extends Module {
  world: import('@dimforge/rapier3d-simd-compat').World;
  /** static triangles from the city streamer. tags: one SurfaceTag index per triangle (materials/table SURFACE_TAGS) */
  addStatic(
    key: string,
    verts: Float32Array,
    idx: Uint32Array,
    tags: Uint8Array | SurfaceTag,
    kind: 'ground' | 'building' | 'other',
  ): void;
  removeStatic(key: string): void;
  /** poles, bins, bollards, hydrants, mailboxes: knocked over above breakSpeed */
  addProp(p: {
    type: string;
    pos: Vec3;
    yaw: number;
    radius: number;
    height: number;
    mass: number;
    breakSpeed: number;
    onBreak?: (impulse: Vec3) => void;
  }): number;
  removeProp(id: number): void;
  /** solid trunks of a tile, five floats per tree as in the tile data: x y z height crown-radius */
  addTrees?(key: string, tp: Float32Array): void;
  removeTrees?(key: string): void;
  ray(o: Vec3, d: Vec3, max: number, mask?: ('ground' | 'building' | 'prop' | 'car')[]): RayHit | null;
  /** kinematic boxes for traffic and streetcars; they turn dynamic when the player hits them */
  addVehicleBody(half: Vec3, mass: number): VehicleBody;
}

export interface VehicleBody {
  set(pos: Vec3, q: Quat, vel: Vec3): void;
  get(): { pos: Vec3; q: Quat; vel: Vec3; dynamic: boolean };
  setDynamic(on: boolean): void;
  remove(): void;
}

// ---------------------------------------------------------------- player car
export interface WheelState {
  /** world centre */
  pos: Vec3;
  /** spin angle, steer angle, camber (rad) */
  spin: number;
  steer: number;
  camber: number;
  /** rad/s */
  omega: number;
  /** 0..1 suspension travel used */
  travel: number;
  load: number;
  contact: boolean;
  contactPos: Vec3;
  normal: Vec3;
  tag: SurfaceTag;
  slipRatio: number;
  slipAngle: number;
  /** 0 grip .. 1 fully sliding */
  slide: number;
  temp: number;
}

export interface PlayerApi extends Module {
  /** interpolated for rendering */
  pos: Vec3;
  quat: Quat;
  vel: Vec3;
  angVel: Vec3;
  accel: Vec3;
  /** signed forward speed m/s */
  speed: number;
  yaw: number;
  rpm: number;
  gear: number;
  throttle: number;
  brake: number;
  clutch: number;
  steer: number;
  handbrake: number;
  engineOn: boolean;
  drs: number;
  lights: 0 | 1 | 2;
  reversing: boolean;
  indicators: -1 | 0 | 1;
  airborne: number;
  driftAngle: number;
  wheels: WheelState[];
  redline: number;
  maxGear: number;
  odometer: number;
  damage: number;
  /** 0 disables driving input (cutscenes, menus) */
  control: number;
  teleport(pos: Vec3, yaw: number, speed?: number): void;
  reset(): void;
  mass: number;
  dims: { length: number; width: number; height: number; wheelbase: number };
}

// ---------------------------------------------------------------- the rest
export interface CameraApi extends Module {
  mode: 'chase' | 'chaseFar' | 'hood' | 'cockpit' | 'bumper' | 'cinematic' | 'photo' | 'scripted';
  next(): void;
  shake(amount: number, seconds: number): void;
  script(path: CameraKey[], onEnd?: () => void): void;
  fovBoost: number;
}

export interface CameraKey {
  t: number;
  pos: Vec3;
  target: Vec3;
  fov?: number;
  ease?: 'linear' | 'smooth';
  /** positions relative to the player car frame */
  local?: boolean;
}

export interface TrafficAgent {
  id: number;
  kind:
    | 'sedan'
    | 'suv'
    | 'hatch'
    | 'pickup'
    | 'van'
    | 'taxi'
    | 'bus'
    | 'streetcar'
    | 'truck'
    | 'police'
    | 'cyclist'
    | 'courier';
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  half: Vec3;
  braking: boolean;
  /** streetcar or bus doors open: stop behind them */
  doors?: boolean;
  indicator?: -1 | 0 | 1;
  /** route number on the destination sign */
  route?: string;
}

export interface TrafficApi extends Module {
  agents: readonly TrafficAgent[];
  near(p: Vec3, r: number): TrafficAgent[];
  clearAround(p: Vec3, r: number): void;
  density: number;
  /** scripted vehicle for missions, follows lanes toward goal */
  spawn(
    kind: TrafficAgent['kind'],
    pos: Vec3,
    yaw: number,
    o?: { goal?: Vec3; speed?: number; color?: number; aggressive?: number },
  ): TrafficAgent;
  despawn(id: number): void;
}

export interface PeopleApi extends Module {
  near(p: Vec3, r: number): { pos: Vec3; id: number }[];
  /** a waiting figure for missions */
  spawn(pos: Vec3, yaw: number, o?: { look?: string; wave?: boolean; umbrella?: boolean }): number;
  despawn(id: number): void;
  crowd(pos: Vec3, radius: number, count: number): number;
  density: number;
}

export interface FxApi extends Module {
  sparks(p: Vec3, n: Vec3, amount: number): void;
  debris(
    p: Vec3,
    kind: 'glass' | 'plastic' | 'leaves' | 'paper' | 'water' | 'snow' | 'dirt',
    amount: number,
    vel?: Vec3,
  ): void;
  steam(p: Vec3, rate: number): () => void;
  fireworks(p: Vec3): void;
  marker(
    p: Vec3,
    o: { kind: 'checkpoint' | 'goal' | 'pickup' | 'gate'; radius: number; color?: Vec3; yaw?: number },
  ): FxMarker;
}

export interface FxMarker {
  move(p: Vec3, yaw?: number): void;
  remove(): void;
}

export interface AudioApi extends Module {
  resume(): Promise<void>;
  play(id: string, o?: { pos?: Vec3; gain?: number; rate?: number }): void;
  loop(
    id: string,
    o?: { pos?: Vec3; gain?: number },
  ): { set(o: { pos?: Vec3; gain?: number; rate?: number }): void; stop(): void };
  duck(seconds: number, amount: number): void;
  nextStation(): string;
  station: string;
  /** horn of the player's car, remembered: 'horn', 'horn-chime' (subway doors) or 'horn-arena' */
  horn?: string;
}

// ---------------------------------------------------------------- missions (owner: game-core, explained in
// docs/modules/game-core.md)
export type Medal = 'gold' | 'silver' | 'bronze';
/** id in data/missions/places.json, a POI id, or a point */
export type MissionPlace = string | Vec3;

export interface MissionDef {
  id: string;
  title: string;
  /** one or two lines in plain Toronto voice */
  blurb: string;
  giver?: string;
  start: string /* place id */;
  hour?: number;
  weather?: WeatherName;
  /** medal thresholds in the mission's own metric, best first */
  medals: { gold: number; silver: number; bronze: number };
  metric: 'time' | 'score' | 'damage';
  unlockAfter?: string[];
  run(m: MissionRun): Promise<void>;
  slug?: string;
  kind?: 'mission' | 'race' | 'trial' | 'showcase' | 'errand';
  /** opens when this many missions are done */
  unlockAt?: number;
  /** day of the year and air temperature */
  doy?: number;
  temp?: number;
  /** ids in data/missions/routes.json, in driving order: the first direction, the par length and the test city's scale
   *  come from here */
  routes?: string[];
  /** how the score is written, e.g. '°C' '%' '$' 's' */
  unit?: string;
  /** three lamps before the clock starts (default: only when metric is 'time') */
  countdown?: boolean;
  /** souvenir for the shelf, shown on the results */
  reward?: string;
  /** one shot of four seconds or less that shows the destination or the obstacle, any key ends it (default: from the
   *  nose up along the street); and the camera behind the closing lines */
  intro?(m: MissionRun): CameraKey[];
  outro?(m: MissionRun): CameraKey[];
}

/** When something is due. Every field that is given must hold at the same moment; an empty one is due at once. */
export interface MissionWhen {
  near?: MissionPlace;
  /** metres, default 45 */
  r?: number;
  /** seconds since this was asked for */
  after?: number;
  /** share of the current drive that is still ahead, 0.5 = half way */
  left?: number;
  /** seconds until the clock's limit */
  secondsLeft?: number;
  /** a bus event ('horn', 'near-miss', 'collision', 'red-light' ...), a key ('interact'), 'stop', 'off-route', or
   *  something a part reports ('slosh', 'burst', 'over' ...) */
  on?: string;
  /** how often it has to happen first, default 1; 0 = every time */
  nth?: number;
  side?: 'left' | 'right';
  /** km/h */
  over?: number;
  under?: number;
  road?: string;
  when?: () => boolean;
}

export interface MissionDrive {
  /** corners the line on the map goes through, or a route id whose corners are used */
  via?: MissionPlace[] | string;
  /** every corner is a gate that has to be driven through, in order: signals 'gate' { i, n, t, road } */
  gates?: boolean;
  /** the car has to stand still */
  stop?: boolean;
  radius?: number;
  marker?: 'checkpoint' | 'goal' | 'pickup' | 'gate' | null;
  /** objective for the last 150 m */
  arriving?: string;
  /** false: no line on the map and no turn signs, the driver has to listen */
  line?: boolean;
  /** which side the car should stand on */
  curb?: boolean;
}

/** The mission's stopwatch. Shown for timed missions; every mission has one for the results. */
export interface MissionClock {
  /** driving seconds and penalty seconds */
  t: number;
  penalty: number;
  /** seconds at which it fails, and the words for it */
  limit?: number;
  failText?: string;
  running: boolean;
  /** what the display says, null hides it */
  show: ((t: number) => string) | null;
}

/** Something that lives as long as the stage (or the mission) that made it. Saved with every checkpoint if it has save
 *  and load. */
export interface MissionPart {
  update?(dt: number): void;
  save?(): unknown;
  load?(s: any): void;
  dispose?(): void;
}

/** What a careful driver should know, for the test pilot and for hints: speed cap (m/s), comfort limit (g), stay put,
 *  press a key */
export interface MissionAdvice {
  cap?: number;
  g?: number;
  wait?: boolean;
  press?: Action | null;
  /** metres to keep free on the right */
  right?: number;
  /** red lights count */
  reds?: boolean;
}

/** Scripting surface handed to a mission. All waits reject with MissionFail when the mission is failed or quit. Seconds
 *  are game seconds. */
export interface MissionRun {
  ctx: Ctx;
  def: MissionDef;
  // ---- words
  say(who: string, line: string, seconds?: number): Promise<void>;
  /** Lines of the dossier (data/missions/lines.json) by the name of their cue. Now, or once as soon as `when` holds.
   *  Resolves when they have been said. */
  cue(name: string, when?: MissionWhen): Promise<void>;
  /** do something once as soon as `when` holds (nth 0: every time). Returns a function that forgets it. */
  on(when: MissionWhen, f: (e: any) => void): () => void;
  objective(text: string, target?: Vec3): void;
  /** key prompt at the bottom, null clears it */
  hint(action: Action | null, text?: string): void;
  // ---- course of events
  /** One leg of the mission and a checkpoint: after a failure the script runs again, finished stages return their old
   *  result at once, this one starts over. Everything made inside is cleaned up when it ends. */
  stage<T = void>(objective: string, f: () => Promise<T>): Promise<T>;
  /** Line on the map, marker, and wait until the car is there. */
  drive(to: MissionPlace, o?: MissionDrive): Promise<void>;
  reach(p: Vec3, radius: number, o?: { stop?: boolean; marker?: 'checkpoint' | 'goal' | 'pickup' }): Promise<void>;
  /** a drive through gates, the last point is the finish line. Resolves with its seconds */
  race(points: MissionPlace[], o?: { laps?: number }): Promise<number>;
  wait(seconds: number): Promise<void>;
  until(f: () => boolean): Promise<void>;
  /** wait until a key was pressed, or held for so many seconds */
  press(a: Action, text: string, hold?: number, ready?: () => boolean): Promise<void>;
  /** fade, put the car somewhere else, fade */
  travel(to: MissionPlace, toward?: MissionPlace): Promise<void>;
  /** light and weather while the mission runs */
  sky(o: { hour?: number; doy?: number; weather?: WeatherName; seconds?: number }): void;
  // ---- rules
  clock: MissionClock;
  timer(seconds: number, label?: string): { left: number; add(s: number): void; stop(): void };
  /** seconds on the clock, with a reason for the results */
  penalty(seconds: number, why: string): void;
  meter(
    label: string,
    value: () => number,
    o?: { max?: number; warn?: number; failAt?: number; failText?: string },
  ): () => void;
  score: number;
  /** stops the clock and fixes the result; whatever follows is talk. medal overrides the thresholds, cap is the best
   *  one still possible */
  finish(o?: { score?: number; medal?: Medal | null; cap?: Medal; title?: string; lines?: [string, string][] }): void;
  fail(reason: string): never;
  /** a part tells the script and the cues that something happened */
  signal(event: string, data?: any): void;
  // ---- plumbing
  use<T extends MissionPart>(part: T): T;
  onUpdate(f: (dt: number) => void): () => void;
  cleanup(f: () => void): void;
  /** plain data that survives a checkpoint restart */
  state: Record<string, any>;
  /** false after a restart from a checkpoint */
  fresh: boolean;
  /** length of this city's route over the dossier's, 1 in the real city: multiply times and decay rates with it */
  pace: number;
  /** a place on its street: middle of the lane, curb lane, driving direction */
  at(p: MissionPlace, toward?: MissionPlace): { pos: Vec3; curb: Vec3; yaw: number; road: string; width: number };
  /** the drive through these places (or along a route id) as a line in the lane: for streetcars (`rails`), pace cars,
   *  rows of cones */
  course(
    via: string | MissionPlace[],
    o?: { rails?: boolean; /** 0 curb lane .. 1 inner lane */ side?: number },
  ): MissionCourse;
  /** metres to go on the current drive */
  left: number;
  advice: MissionAdvice;
}

/** A line through the city measured in metres from its start. */
export interface MissionCourse {
  pts: Float32Array;
  length: number;
  /** a point `s` metres along and `right` metres to the right of it */
  at(s: number, right?: number): { pos: Vec3; yaw: number };
  /** where along it the place is closest */
  near(p: MissionPlace): number;
}

/** Something on the map that can be started or found. */
export interface MissionMark {
  id: string;
  kind: 'mission' | 'race' | 'trial' | 'showcase' | 'errand' | 'trap' | 'zone' | 'drift' | 'jump' | 'find';
  title: string;
  pos: Vec3;
  done: boolean;
  medal?: Medal;
  stars?: number;
  locked?: boolean;
}

export interface MissionApi extends Module {
  list: MissionDef[];
  active: MissionDef | null;
  /** begins at its start place, with a cut if the car is elsewhere */
  start(id: string): Promise<void>;
  quit(): void;
  /** back to the last checkpoint, or to the start line */
  restart(fromStart?: boolean): void;
  progress: Record<string, { best?: number; medal?: Medal }>;
  /** GPS target for the minimap */
  waypoint: Vec3 | null;
  setWaypoint(p: Vec3 | null): void;
  /** the line the mission wants drawn; null: find your own way to `waypoint` */
  route: Route | null;
  /** metres driven along `route` */
  along: number;
  /** draw no line and no turn signs at all */
  noLine: boolean;
  /** card at the ring: what can be started here. Hold `interact`: `hold` runs 0..1 */
  offer: { def: MissionDef; dist: number; hold: number } | null;
  /** one key prompt at a time, e.g. { action: 'handbrake', text: 'Handbrake' } */
  hint: { action: Action | 'steer' | 'throttle' | 'brake' | 'handbrake' | null; text: string } | null;
  /** three lamps: 3 2 1, 0 = go, null = nothing */
  countdown: 0 | 1 | 2 | 3 | null;
  /** a press of `interact` would do something at this moment, so a key it shares with another action (E and pad X also
   *  shift gears) must do nothing else */
  wantsInteract?: boolean;
  marks: MissionMark[];
  xp: number;
  rank: { index: number; name: string; from: number; next: number | null };
  souvenirs: string[];
  stats: Record<string, number>;
  /** the whole save as text, and back. import returns false when it is not a save */
  exportSave(): string;
  importSave(text: string): boolean;
  resetSave(): void;
}

export interface HudApi extends Module {
  toast(title: string, body?: string, seconds?: number): void;
  subtitle(who: string, line: string, seconds: number): void;
  fade(to: number, seconds: number): Promise<void>;
  objective(text: string | null): void;
  timer(text: string | null, warn?: boolean): void;
  meter(id: string, label: string | null, value?: number, warn?: boolean): void;
  results(o: { title: string; medal?: string; lines: [string, string][] }): Promise<'retry' | 'continue'>;
  visible: boolean;
}
