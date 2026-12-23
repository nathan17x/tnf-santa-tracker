// Dial for Santa's speed. Each labelled step is ten times the last, so the needle
// stays readable from a slow hop between towns to an ocean crossing.
const LOW = 100, HIGH = 1_000_000;   // mph at the two ends of the dial
const START = -120, SWEEP = 240;     // degrees, 0 is straight up
const CX = 150, CY = 132, RADIUS = 100;

const fraction = mph => Math.min(1, Math.max(0, Math.log10(Math.max(mph, LOW) / LOW) / Math.log10(HIGH / LOW)));
const point = (f, r) => {
  const a = (START + SWEEP * f) * Math.PI / 180;
  return [CX + Math.sin(a) * r, CY - Math.cos(a) * r].map(v => v.toFixed(1));
};
const arc = `M${point(0, RADIUS)} A${RADIUS} ${RADIUS} 0 1 1 ${point(1, RADIUS)}`;

export function createSpeedometer(element) {
  let ticks = '';
  for (let decade = LOW; decade < HIGH; decade *= 10) {
    for (let n = 1; n < 10; n++) {
      const f = fraction(decade * n), major = n === 1;
      ticks += `<path class="${major ? 'major' : 'minor'}" d="M${point(f, major ? 82 : 87)} L${point(f, 93)}"/>`;
    }
  }
  ticks += `<path class="major" d="M${point(1, 82)} L${point(1, 93)}"/>`;
  const names = [[LOW, '0'], [1000, '1K'], [10_000, '10K'], [100_000, '100K'], [HIGH, '1M']]
    .map(([mph, text]) => { const [x, y] = point(fraction(mph), 63); return `<text class="scale" x="${x}" y="${y}">${text}</text>`; }).join('');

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
