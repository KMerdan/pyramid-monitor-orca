// Static SVG only. Never interpolate project text or model output here.
const iconPaths: Record<string, string> = {
  monitor: '<path d="m12 2 10 18H2L12 2Zm-4.5 8H16m-11.5 5h15"/>',
  bars: '<path d="M4 20V10m8 10V4m8 16v-6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  pulse: '<path d="M2 12h4l3-8 5 16 3-8h5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-9 8h3m3 0h4"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9q0 2 2 2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  flag: '<path d="M5 21V4c5-4 10 4 15 0v11c-6 3-9-4-15 0"/>',
  fork: '<circle cx="6" cy="5" r="2.4"/><circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="7" r="2.4"/><path d="M6 7.5v9M8.5 19a10.5 10.5 0 0 0 9.5-9.5"/>',
  merge: '<path d="M6 3v3c0 5 6 4 6 9v5m6-17v3c0 5-6 4-6 9M8 17l4 4 4-4M3 6l3-3 3 3m6 0 3-3 3 3"/>',
  conflict:
    '<path d="M10.4 4.1a1.85 1.85 0 0 1 3.2 0l8.3 14.2a1.8 1.8 0 0 1-1.6 2.7H3.7a1.8 1.8 0 0 1-1.6-2.7ZM12 9v4.5m0 3.5v.05"/>',
  parallel: '<path d="M3 7h17m-4-4 4 4-4 4M3 17h17m-4-4 4 4-4 4"/>',
  pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6" stroke-width="2.3"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 10 9-5M3 7l9 5v10M7.5 4.5l9 5"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  frame:
    '<rect x="2.5" y="4" width="19" height="16" rx="3"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 4-4 4 3 5-6 5 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  rotate: '<path d="M20 7V3m0 4h-4M4 17v4m0-4h4M20 7a9 9 0 0 0-16 2m0 8a9 9 0 0 0 16-2"/>',
  file: '<path d="M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm8 0v6h5M8 13h8m-8 4h6"/>',
  hollow: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/>',
  diamond:
    '<path d="m11 3-8 8a1.5 1.5 0 0 0 0 2l8 8a1.5 1.5 0 0 0 2 0l8-8a1.5 1.5 0 0 0 0-2l-8-8a1.5 1.5 0 0 0-2 0Z"/><path d="m9 12 2 2 4-4"/>',
  gate: '<path d="M12 2.5a17 17 0 0 0 8.5 3v6.4c0 4.6-4 7.4-8.5 9.6-4.5-2.2-8.5-5-8.5-9.6V5.5a17 17 0 0 0 8.5-3Z"/><path d="m8 12 3 3 5-6"/>',
  person: '<circle cx="12" cy="7" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M12 4v16"/>',
  single: '<rect x="6" y="3" width="12" height="18" rx="2"/>',
}
export const icon = (name: string, cl = '') =>
  `<svg class="ico ${cl}" aria-hidden="true" viewBox="0 0 24 24">${iconPaths[name]}</svg>`
export const logo = `<svg aria-hidden="true" viewBox="0 0 30 30"><path d="M15 1 7.5 13.4 15 16.6 22.5 13.4Z" fill="#6df2de"/><path d="M15 1v15.6l7.5-3.2Z" fill="#3dbcd6"/><path d="M6.4 16 15 20l8.6-4 2.4 4.2L15 25 4 20.2Z" fill="#64baff"/><path d="M15 20v5l11-4.8-2.4-4.2Z" fill="#5381e6"/><path d="m3 22.7 12 5 12-5 1.8 3.2L15 30 1.2 25.9Z" fill="#9486ff"/></svg>`

// Three separated solid tiers with a fine perspective grid on each face.
function pyramid() {
  const colors = [
    ['gates', '#a3fff8', '#46f1da', '#0ab3b9', '#057486', '#09576d'],
    ['verified', '#abecff', '#52c9ff', '#1783ee', '#104eba', '#142b77'],
    ['implemented', '#dccaff', '#9986ff', '#6843ef', '#4324bb', '#241863'],
  ]
  let defs = '',
    shapes = '',
    joins = '',
    stars = '',
    pad = ''
  type Point = number[]
  const interp = (p: Point, q: Point, t: number) => p.map((n, i) => +(n + (q[i] - n) * t).toFixed(2))
  const path = (points: Point[], rest: string) => '<path d="M' + points.join('L') + '" ' + rest + '/>'
  const pt = (p: Point, r: number, fill: string, opacity = 1) =>
    `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="${fill}" opacity="${opacity}"/>`
  const linear = (key: string, palette: string[], dir = 'x2="100%" y2="25%"') => {
    defs += `<linearGradient id="${key}" ${dir}>${palette.map((f, i) => `<stop offset="${i / (palette.length - 1)}" stop-color="${f}"/>`).join('')}</linearGradient>`
  }
  const radial = (key: string, c: string) => {
    defs += `<radialGradient id="${key}"><stop stop-color="${c}"/><stop offset=".26" stop-color="${c}" stop-opacity=".55"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
  }
  radial('halo', '#448df0')
  radial('spark', '#84fff1')
  radial('orb', '#65aaff')
  let n = 74
  const random = () => (n = Math.imul(48271, n) >>> 0) / 4294967296
  for (let k = 0; k < 75; k++)
    stars += pt(
      [Math.round(random() * 167), Math.round(random() * 166)],
      k % 9 === 0 ? 0.85 : 0.48,
      '#57bcff',
      0.22 + 0.58 * random(),
    )
  for (let i = 0; i < 48; i++) {
    const a = (Math.PI * i) / 24
    pad += path(
      [
        [80 + 86 * Math.cos(a), 149 + 29 * Math.sin(a)],
        [80 + 82 * Math.cos(a), 149 + 27.6 * Math.sin(a)],
      ],
      'stroke="#6eaaff" stroke-width=".65" opacity=".55"',
    )
  }
  const tri = (w: number, y: number) => [
    [80 - w, y - 0.045 * w],
    [80 + w * 0.17, y + w * 0.295],
    [80 + w, y - 0.075 * w],
    [80 - w * 0.16, y - w * 0.282],
  ]
  ;[
    [0, 12, 25, 50],
    [25, 62, 48, 97],
    [48, 111, 73, 146],
  ].forEach(([wa, ya, wb, yb], lev) => {
    const [key, lit, bright, base, deep, dim] = colors[lev]
    const top = tri(wa, ya),
      bot = tri(wb, yb)
    linear('l' + lev, [base, bright, base, deep])
    linear('r' + lev, [deep, dim, deep, base])
    linear('t' + lev, [dim, base, bright, deep])
    let faces = '',
      mesh = '',
      edge = ''
    if (lev) faces += path([...top, top[0]], `fill="url(#t${lev})" stroke="${bright}" stroke-width=".9"`)
    for (let k = 0; k < 2; k++) {
      const a = top[k],
        b = top[k + 1],
        d = bot[k],
        c = bot[k + 1]
      faces += path(
        [a, b, c, d, a],
        `fill="url(#${k ? 'r' : 'l'}${lev})" stroke="${bright}" stroke-width="1"`,
      )
      for (let j = 1; j < 8 + lev * 2; j++) {
        const t = j / (8 + lev * 2)
        mesh += path([interp(a, b, t), interp(d, c, t)], '')
      }
      for (let i = 1; i < 7; i++) {
        const t = i / 7
        mesh += path([interp(a, d, t), interp(b, c, t)], '')
      }
      edge +=
        path([d, c], `stroke="${lit}" stroke-width="1.4"`) +
        path(
          [
            [d[0], d[1] - 3],
            [c[0], c[1] - 3],
          ],
          `stroke="${bright}" opacity=".55" stroke-width=".75"`,
        )
    }
    edge += path([top[1], bot[1]], `stroke="${lit}" stroke-width=".95"`)
    const rim = bot.slice(0, 3)
    const glow = rim.map((p) => pt(p, 7, 'url(#orb)', 0.76) + pt(p, 1.25, lit)).join('')
    const bend =
      lev === 0
        ? [
            [96, 38],
            [112, 38],
            [124, 30],
            [179, 30],
          ]
        : lev === 1
          ? [
              [122, 86],
              [137, 86],
              [145, 90],
              [179, 90],
            ]
          : [
              [148, 136],
              [156, 136],
              [165, 151],
              [179, 151],
            ]
    joins += `<g data-level="${key}">${path(bend, 'class="connector"')}${pt(bend[0], 2.1, 'var(--tier)')}${pt(bend[3], 2.1, 'var(--tier)')}</g>`
    shapes =
      `<g class="tier" data-level="${key}" data-nav="${key}">
     <ellipse class="shine" cx="80" cy="${yb + 3}" rx="${wb + 17}" ry="${wb * 0.36}" fill="url(#orb)"/>
     ${faces}<g fill="none" stroke="${lit}" stroke-width=".55" opacity=".32">${mesh}</g>
     <g fill="none" stroke-linejoin="round">${edge}</g>
     <g class="glowline">${glow}</g>
     ${lev === 0 ? '<g class="aura"><ellipse cx="80" cy="12" rx="34" ry="2" fill="url(#spark)"/>' + pt([80, 12], 15, 'url(#spark)', 0.5) + pt([80, 12], 2.1, '#d7fffb') + '</g>' : ''}
     </g>` + shapes
  })
  return `<svg viewBox="0 0 184 184" class="isom" preserveAspectRatio="none" aria-hidden="true"><defs>${defs}</defs>
 <ellipse class="aura" cx="79" cy="109" rx="92" ry="103" fill="url(#halo)" opacity=".34"/>
 <g class="dust">${stars}</g>
 <g class="floor"><ellipse cx="80" cy="149" rx="87" ry="29" fill="none" stroke="#457ad8" stroke-width=".7" opacity=".62"/><ellipse cx="80" cy="149" rx="77" ry="24" fill="none" stroke="#66bafd" stroke-width=".5" opacity=".57"/>${pad}</g>
 ${shapes}${joins}</svg>`
}
export const artwork = pyramid()
export const join = `<svg class="wiring" viewBox="0 0 300 32" aria-hidden="true" preserveAspectRatio="none"><path d="M71 0v7q0 6 6 6h146q6 0 6-6V0M150 13v15"/><path class="node" d="m146 24 4 4 4-4"/></svg>`

// Five instruments distinguish the four routed roles from the audit summary.
export function portrait(index: number) {
  const colors = ['#50e5ca', '#6bbdff', '#b298ff', '#ffc269', '#ff94b1']
  const badges = [
    '<path d="m23 15 9-5 9 5-9 5zM23 19l9 5 9-5"/>',
    '<path d="m27 13-5 4 5 4m10-8 5 4-5 4m-3-10-4 12"/>',
    '<path d="m24 17 5 5 10-10"/>',
    '<path d="m32 9 2.6 5.4L40 17l-5.4 2.6L32 25l-2.6-5.4L24 17l5.4-2.6Z"/>',
    '<path d="m32 10-7 3v5q1 4 7 7 6-3 7-7v-5Z"/>',
  ]
  return `<svg class="bot" aria-hidden="true" viewBox="0 0 64 70" style="color:${colors[index]}">
  <ellipse cx="32" cy="64" rx="26" ry="4" fill="currentColor" opacity=".15"/>
  <path d="M12 63v-4c0-15 40-15 40 0v4q-20 5-40 0" fill="currentColor"/>
  <path d="M19 51 26 65h12l7-14" fill="#19345b"/><path d="M26 59h12" stroke="currentColor" stroke-width="2"/>
  <rect x="5" y="29" width="54" height="14" rx="5" fill="currentColor"/>
  <rect x="9" y="8" width="46" height="46" rx="18" fill="#b2c9e6"/>
  <rect x="9" y="7" width="46" height="42" rx="17" fill="#edf6ff"/>
  <path d="M10 29q1-23 22-23t22 23" fill="currentColor"/>
  <path d="M15 23Q21 9 32 9" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/>
  <g fill="none" stroke="#122845" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${badges[index]}</g>
  <rect x="14" y="26" width="36" height="20" rx="9" fill="#0c1e39"/>
  <path d="M17 33q2-5 10-5h13" fill="none" stroke="#4c6483" stroke-width="1.4"/>
  <path d="M25 34v5m14-5v5" stroke="currentColor" stroke-width="4.4" stroke-linecap="round"/>
  <circle cx="25" cy="34" r="1" fill="#fff"/><circle cx="39" cy="34" r="1" fill="#fff"/>
  </svg>`
}
