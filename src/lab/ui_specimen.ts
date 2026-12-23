/** Lettering and drawings on one sheet, for judging them by eye: lab/ui.html?screen=specimen */
import { arrow, ARROWS, mark, MARKS, symbol, SYMBOLS, token, weatherIcon, WEATHER_ICON } from '../ui/icons';
import { h } from '../ui/dom';

export function specimen(root: HTMLElement) {
  const cell = (el: Element, name: string, size: number) =>
    h(
      'div',
      {
        style: {
          display: 'inline-block',
          width: '11rem',
          textAlign: 'center',
          fontSize: '1.2rem',
          margin: '.6rem 0',
          verticalAlign: 'top',
        },
      },
      h('div', { style: { width: size + 'rem', height: size + 'rem', margin: '0 auto .4rem' } }, el),
      name,
    );
  root.append(
    h(
      'div',
      {
        style: {
          position: 'absolute',
          inset: '0',
          overflow: 'auto',
          background: '#101011',
          padding: '2rem',
          pointerEvents: 'auto',
        },
      },
      ...[
        'DOUBLE–DOUBLE (BAY) É$#° "SIX"',
        '0123456789 ÉIREANN QUAY & CO.',
        "NEVILLE PARK (EVENTUALLY) QUEEN'S",
        '38.4° +2,450 $461,000 #12 9:41 50% ×3',
      ].map(t => h('div.st', { style: { fontSize: '6rem', margin: '1.4rem 0 2rem' } }, t)),
      h(
        'div',
        { style: { fontSize: '2.2rem' } },
        'Jost 470: Take the tray up Bay to One Bloor West. 0123456789 1:24.31 ',
        h('b', null, 'Jost 640: Take the tray up Bay 0123456789'),
      ),
      h('div', null, ...Object.keys(MARKS).map(k => cell(mark(k), k, 6.4))),
      h('div', null, ...Object.keys(MARKS).map(k => cell(mark(k), k, 2.8))),
      h(
        'div',
        null,
        ...Object.keys(WEATHER_ICON).map(k => cell(weatherIcon(k as any), k, 4.8)),
        ...Object.keys(ARROWS).map(k => cell(arrow(k as any), k, 4.8)),
        ...(['gold', 'silver', 'bronze', null] as const).map(k => cell(token(k), String(k), 6)),
      ),
      h('div', null, ...Object.keys(SYMBOLS).map(k => cell(symbol(k), k, 3.6))),
    ),
  );
}
