import { lab, params } from './harness';
import { addDowntown, VIEWS } from './downtown';

/** lab/town.html?view=bay_north&hour=17 */
lab(async ({ r }) => {
  await addDowntown(r);
  const v = VIEWS[params.get('view') ?? 'bay_north'] ?? VIEWS.bay_north;
  r.camera.pos = [v[0], v[1], v[2]];
  r.camera.target = [v[3], v[4], v[5]];
});
