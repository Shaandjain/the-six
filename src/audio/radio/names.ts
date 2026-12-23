/** The dial. Texts agree with docs/research/missions.md section 8, whose hosts talk over this music; OFF-PEAK is ours.
 *  `ctx.audio.station` is one of these names, or '' when the radio is off. */
export const DIAL = [
  { id: 'ones', name: 'THE ONES 98.2', line: 'Traffic and weather, together, whether you like it or not.' },
  { id: 'offpeak', name: 'OFF-PEAK 94.6', line: 'Music for after the last train.' },
  { id: 'basement', name: 'BASEMENT 91.4', line: 'Mind your head.' },
  { id: 'thirtyfive', name: 'THE THIRTY-FIVE 104.8', line: "Quietly, it's us." },
  { id: 'nextyear', name: 'NEXT YEAR RADIO AM 1967', line: "It's always next year." },
] as const;
