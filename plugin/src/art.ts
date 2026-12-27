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
      `<g class="tier" data-level="${key}">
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
