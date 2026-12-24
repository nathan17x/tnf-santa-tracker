// Dial for Santa's speed, in even steps from 0 to 30,000 mph.
const TOP = 30_000;                  // mph at the end of the dial; the needle rests there above it
const START = -120, SWEEP = 240;     // degrees, 0 is straight up
const CX = 150, CY = 132, RADIUS = 100;

const fraction = mph => Math.min(1, Math.max(0, mph / TOP));
const point = (f, r) => {
  const a = (START + SWEEP * f) * Math.PI / 180;
  return [CX + Math.sin(a) * r, CY - Math.cos(a) * r].map(v => v.toFixed(1));
};
const arc = `M${point(0, RADIUS)} A${RADIUS} ${RADIUS} 0 1 1 ${point(1, RADIUS)}`;

export function createSpeedometer(element) {
  let ticks = '', names = '';
  for (let mph = 0; mph <= TOP; mph += 1000) {
    const f = mph / TOP, major = mph % 5000 === 0;
    ticks += `<path class="${major ? 'major' : 'minor'}" d="M${point(f, major ? 82 : 87)} L${point(f, 93)}"/>`;
    if (mph % 10_000 === 0) {
      const [x, y] = point(f, 60);
      names += `<text class="scale" x="${x}" y="${y}">${mph ? `${mph / 1000}K` : 0}</text>`;
    }
  }

  element.innerHTML = `
    <svg viewBox="0 0 300 264" role="img" aria-label="Santa's speed">
      <path class="track" d="${arc}"/><path class="fill" d="${arc}" pathLength="1"/>
      ${ticks}
      <g class="needle"><path d="M${CX - 4} ${CY + 14} L${CX - 1.5} ${CY - 90} L${CX + 1.5} ${CY - 90} L${CX + 4} ${CY + 14} Z"/></g>
      ${names}
      <circle class="hub" cx="${CX}" cy="${CY}" r="10"/>
      <text class="value" x="${CX}" y="224">0</text>
      <text class="unit" x="${CX}" y="248">mph</text>
    </svg>`;
  const fill = element.querySelector('.fill'), needle = element.querySelector('.needle'), value = element.querySelector('.value');
  const format = new Intl.NumberFormat('en-US');
  let shown = 0, lastText = -Infinity;

  return {
    snap(mph) { shown = mph; lastText = -Infinity; },
    update(mph, dt, ms) {
      shown += (mph - shown) * (1 - Math.exp(-dt / .4));
      if (mph === 0 && shown < 50) shown = 0;
      const f = fraction(shown);
      needle.setAttribute('transform', `rotate(${(START + SWEEP * f).toFixed(2)} ${CX} ${CY})`);
      fill.style.strokeDashoffset = 1 - f;
      if (ms - lastText < 250) return; // slow enough to read on air
      lastText = ms;
      const step = shown >= 10_000 ? 100 : 10;
      value.textContent = format.format(Math.round(shown / step) * step);
    },
  };
}
