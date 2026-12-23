/** lab/views.html: real photos of Toronto (data/views.json) laid over the game's city from the same spot, lens, date and hour.
 *  Move the mouse to wipe between photo and city. Arrow keys = previous / next view, up / down = exposure, Space =
 *  photo on and off, B = blink, L = label map. Driving lanes without a photo of their own (?id=drive-...) show one from
 *  nearby in the corner.
 *  ?id=<view>   ?without=gi,props   ?bare=1 only the city, for tools/views/compare.mjs --page lab/views.html */
import { createCity } from '../city/index';
import { gamelab } from './gamelab';
import { params } from './harness';
import { createStage, type Stage, type View } from './views_stage';

const MODULES = import.meta.glob([
  '../materials/index.ts',
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
  '../city/facades/index.ts',
  '../city/kit/index.ts',
  '../landmarks/index.ts',
  '../props/index.ts',
  '../vegetation/index.ts',
]) as Record<string, () => Promise<Record<string, (...a: unknown[]) => unknown>>>;

const ORDER = [
    'materials',
    'sky',
    'gi',
    'reflections',
    'post',
    'city/facades',
    'city/kit',
    'landmarks',
    'props',
    'vegetation',
  ],
  without = (params.get('without') ?? '').split(',');

params.set('town', '0');
if (!params.has('cam')) params.set('cam', '0,2,0,0,2,-1');

await gamelab(async (ctx, { r }) => {
  for (const path of ORDER) {
    const name = path.split('/').pop()!,
      load = MODULES[`../${path}/index.ts`];
    if (!load || without.includes(path) || without.includes(name)) continue;
    try {
      r.modules[name] = await (await load())['install' + name[0].toUpperCase() + name.slice(1)](r, ctx);
    } catch (e) {
      console.error(`[lab] ${name}: ${(e as Error).stack ?? e}`);
    }
  }
  const city = (ctx.city = await createCity(ctx));
  await city.init!();
  if (!params.has('bare')) {
    const views: View[] = await (await fetch('/data/views.json')).json();
    browse(createStage(), views, r.exposure);
  }
  return [{ name: 'city', update: city.update }];
});

function browse(stage: Stage, views: View[], exposure: { comp: number }) {
  const css = document.createElement('style');
  css.textContent = `
    #photo{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:3;pointer-events:none;image-rendering:auto}
    #photo.near{left:16px;top:16px;transform:none;width:36vw!important;height:auto!important;clip-path:none!important;outline:1px solid #e9e6dc80}
    #edge{position:fixed;width:2px;background:#ffd23c;z-index:4;pointer-events:none}
    #bar{position:fixed;left:0;right:0;bottom:0;z-index:5;display:flex;gap:14px;align-items:center;padding:10px 16px;background:#14161ae0;color:#e9e6dc;font:14px/1.4 system-ui,sans-serif}
    #bar b{font-size:16px} #bar small{color:#a9a69c;font-size:13px} #bar .text{flex:1;min-width:0} #bar button,#bar select{font:inherit;color:inherit;background:#2a2d33;border:1px solid #454952;border-radius:6px;padding:6px 10px;max-width:260px}
    #bar button[aria-pressed=true]{background:#e9e6dc;color:#14161a} #bar :focus-visible{outline:2px solid #ffd23c;outline-offset:2px}`;
  document.head.append(css);
  document.body.insertAdjacentHTML(
    'beforeend',
    `<img id="photo" alt=""><div id="edge"></div><div id="bar"><button id="prev" aria-label="Previous view">&larr;</button><select id="list" aria-label="View"></select><button id="next" aria-label="Next view">&rarr;</button>
    <div class="text"><b id="name"></b><br><small id="facts"></small></div><button id="full">Photo</button><button id="blink">Blink</button><button id="labels">Labels</button><small id="ev"></small></div>`,
  );
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T,
    photo = $<HTMLImageElement>('photo'),
    edge = $('edge'),
    list = $<HTMLSelectElement>('list');
  list.append(...views.map((v, i) => new Option(v.title, String(i))));
  let at = Math.max(
      0,
      views.findIndex(v => v.id === params.get('id')),
    ),
    wipe = 0.5,
    full = false,
    blink = 0,
    labels = false;
  /** the photo as large as the window allows; the city goes on beyond its borders */
  const box = () => {
    const v = views[at],
      k = Math.min(innerWidth / v.w, innerHeight / v.h);
    return { w: v.w * k, h: v.h * k, k };
  };
  const draw = () => {
    const { w, h, k } = box(),
      v = views[at],
      [fx, fy, fw, fh] = v.frame ?? [0, 0, v.w, v.h],
      near = v.exact === false,
      left = (innerWidth - w) / 2,
      top = (innerHeight - h) / 2,
      x = full ? innerWidth : blink ? (performance.now() % 1400 < 700 ? innerWidth : 0) : wipe * innerWidth,
      cut = Math.max(fx * k, Math.min((fx + fw) * k, x - left));
    photo.style.width = `${w}px`;
    photo.style.height = `${h}px`;
    photo.style.clipPath = `inset(${fy * k}px ${w - cut}px ${h - (fy + fh) * k}px ${fx * k}px)`;
    photo.className = near ? 'near' : '';
    photo.style.visibility = !v.file || (near && full) ? 'hidden' : '';
    edge.style.cssText = `left:${left + cut - 1}px;top:${top + fy * k}px;height:${fh * k}px;display:${!near && cut > fx * k && cut < (fx + fw) * k ? 'block' : 'none'}`;
    $('full').ariaPressed = String(full);
    $('blink').ariaPressed = String(!!blink);
    $('labels').ariaPressed = String(labels);
    $('ev').textContent = `${exposure.comp >= 0 ? '+' : ''}${exposure.comp.toFixed(2)} stops`;
  };
  const source = () => {
    const v = views[at];
    if (v.file) photo.src = '/' + (labels && v.masks ? v.masks : v.file);
    photo.style.opacity = labels ? '.6' : '';
  };
  const go = (i: number) => {
    at = (i + views.length) % views.length;
    const v = views[at],
      h = Math.floor(v.hour),
      t = `${h}:${String(Math.floor((v.hour - h) * 60)).padStart(2, '0')}`;
    list.value = String(at);
    history.replaceState(null, '', `?id=${v.id}`);
    source();
    $('name').textContent = v.title;
    $('facts').textContent =
      `${v.taken ?? `day ${v.doy}, ${t}`}, ${v.weather}. ${v.exact !== false ? `Photo: ${v.credit}, ${v.licence}. ` : v.file ? 'The small photo was taken nearby. ' : ''}${v.note ?? ''}`;
    const comp = exposure.comp;
    void stage.show({ ...v, fovY: 2 * Math.atan((Math.tan(v.fovY / 2) * innerHeight) / box().h) }).then(() => {
      exposure.comp = comp;
    });
    draw();
  };
  addEventListener('pointermove', e => {
    if (!(e.target as HTMLElement).closest?.('#bar')) {
      wipe = e.clientX / innerWidth;
      draw();
    }
  });
  addEventListener('resize', () => go(at));
  $('prev').onclick = () => go(at - 1);
  $('next').onclick = () => go(at + 1);
  list.onchange = () => {
    go(Number(list.value));
    list.blur();
  };
  const toggle = {
    full: () => {
      full = !full;
      draw();
    },
    blink: () => {
      blink = blink ? (clearInterval(blink), 0) : window.setInterval(draw, 100);
      draw();
    },
    labels: () => {
      labels = !labels;
      source();
      draw();
    },
  };
  $('full').onclick = toggle.full;
  $('blink').onclick = toggle.blink;
  $('labels').onclick = toggle.labels;
  addEventListener('keydown', e => {
    if ((e.target as HTMLElement).tagName === 'SELECT') return;
    const step = {
      ArrowLeft: () => go(at - 1),
      ArrowRight: () => go(at + 1),
      ArrowUp: () => {
        exposure.comp += 0.25;
        draw();
      },
      ArrowDown: () => {
        exposure.comp -= 0.25;
        draw();
      },
      Space: toggle.full,
      KeyB: toggle.blink,
      KeyL: toggle.labels,
    }[e.code];
    if (step) {
      e.preventDefault();
      step();
    }
  });
  go(at);
}
