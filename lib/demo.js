// Demo flight, published in the same CZML layout as route.noradsanta.org so the
// display runs exactly the same code for demo and live data.
// The whole trip loops continuously, in real time, locked to the wall clock.

const STOPS = [
  ['Provideniya, Russia', 64.42, -173.23], ['Petropavlovsk-Kamchatsky, Russia', 53.02, 158.65],
  ['Suva, Fiji', -18.14, 178.44], ['Auckland, New Zealand', -36.85, 174.76],
  ['Christchurch, New Zealand', -43.53, 172.64], ['Sydney, Australia', -33.87, 151.21],
  ['Cairns, Australia', -16.92, 145.77], ['Port Moresby, Papua New Guinea', -9.44, 147.18],
  ['Tokyo, Japan', 35.68, 139.69], ['Seoul, South Korea', 37.57, 126.98],
  ['Manila, Philippines', 14.6, 120.98], ['Perth, Australia', -31.95, 115.86],
  ['Jakarta, Indonesia', -6.2, 106.85], ['Bangkok, Thailand', 13.76, 100.5],
  ['Ulaanbaatar, Mongolia', 47.89, 106.91], ['Kathmandu, Nepal', 27.72, 85.32],
  ['Mumbai, India', 19.08, 72.88], ['Colombo, Sri Lanka', 6.93, 79.85],
  ['Dubai, United Arab Emirates', 25.2, 55.27], ['Van, Turkey', 38.5, 43.38],
  ['Antananarivo, Madagascar', -18.88, 47.51], ['Nairobi, Kenya', -1.29, 36.82],
  ['Cape Town, South Africa', -33.92, 18.42], ['Cairo, Egypt', 30.04, 31.24],
  ['Athens, Greece', 37.98, 23.73], ['Helsinki, Finland', 60.17, 24.94],
  ['Berlin, Germany', 52.52, 13.4], ['Rome, Italy', 41.9, 12.5],
  ['Paris, France', 48.86, 2.35], ['London, England', 51.51, -0.13],
  ['Dublin, Ireland', 53.35, -6.26], ['Lisbon, Portugal', 38.72, -9.14],
  ['Marrakesh, Morocco', 31.63, -7.99], ['Dakar, Senegal', 14.72, -17.47],
  ['Reykjavik, Iceland', 64.15, -21.94], ['Nuuk, Greenland', 64.18, -51.69],
  ['Rio de Janeiro, Brazil', -22.91, -43.17], ['Buenos Aires, Argentina', -34.6, -58.38],
  ['Santiago, Chile', -33.45, -70.67], ['Lima, Peru', -12.05, -77.04],
  ['Bogotá, Colombia', 4.71, -74.07], ['San Juan, Puerto Rico', 18.47, -66.11],
  ['Miami, Florida', 25.76, -80.19], ['Washington, D.C.', 38.91, -77.04],
  ['New York City, New York', 40.71, -74.01], ['Halifax, Nova Scotia', 44.65, -63.58],
  ['Toronto, Ontario', 43.65, -79.38], ['Chicago, Illinois', 41.88, -87.63],
  ['New Orleans, Louisiana', 29.95, -90.07], ['Mexico City, Mexico', 19.43, -99.13],
  ['Dallas, Texas', 32.78, -96.8], ['Denver, Colorado', 39.74, -104.99],
  ['Phoenix, Arizona', 33.45, -112.07], ['Los Angeles, California', 34.05, -118.24],
  ['Seattle, Washington', 47.61, -122.33], ['Yellowknife, Northwest Territories', 62.45, -114.37],
  ['Anchorage, Alaska', 61.22, -149.9], ['Honolulu, Hawaii', 21.31, -157.86],
  ['Utqiagvik, Alaska', 71.29, -156.79],
].map(([name, lat, lon]) => ({ name, lat, lon }));

const HOME = { name: 'North Pole', lat: 89.9, lon: 0 };
const TOTAL_GIFTS = 8_123_456_789;
const PREFLIGHT = 40, DWELL = 12, HOMECOMING = 45, STEP = 4, DOC_LENGTH = 300;
const RAD = Math.PI / 180, A = 6378137, E2 = 0.00669437999014, ALTITUDE = 30000;

const unit = ({ lat, lon }) => [
  Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

function greatCircle(a, b, f) {
  const w = angle(a, b);
  if (w < 1e-6) return a;
  const p = Math.sin((1 - f) * w) / Math.sin(w), q = Math.sin(f * w) / Math.sin(w);
  return a.map((v, i) => v * p + b[i] * q);
}

function toEcef([x, y, z]) {
  const n = A / Math.sqrt(1 - E2 * z * z);
  return [(n + ALTITUDE) * x, (n + ALTITUDE) * y, (n * (1 - E2) + ALTITUDE) * z];
}

const legs = [];
{
  const places = [HOME, ...STOPS, HOME];
  let t = PREFLIGHT;
  for (let i = 0; i < places.length - 1; i++) {
    const from = places[i], to = places[i + 1], a = unit(from), b = unit(to);
    const flight = Math.round(45 + angle(a, b) * 45);
    legs.push({ from, to, a, b, depart: t, arrive: t + flight });
    t += flight + (i < places.length - 2 ? DWELL : 0);
  }
}
const landing = legs.at(-1).arrive;
export const LOOP_SECONDS = landing + HOMECOMING;

function positionAt(t) {
  const leg = legs.findLast(l => t >= l.depart) ?? legs[0];
  const f = Math.min(1, Math.max(0, (t - leg.depart) / (leg.arrive - leg.depart)));
  const eased = f - Math.sin(2 * Math.PI * f) / (2 * Math.PI) * 0.8;
  return toEcef(greatCircle(leg.a, leg.b, eased));
}

function giftsAt(t) {
  const f = Math.min(1, Math.max(0, (t - legs[0].arrive) / (legs.at(-1).depart - legs[0].arrive)));
  return Math.round(TOTAL_GIFTS * f);
}

const iso = seconds => new Date(seconds * 1000).toISOString();

const loopStart = now => Math.floor(now / LOOP_SECONDS) * LOOP_SECONDS;

export function demoIndex(nowMs = Date.now()) {
  const start = loopStart(nowMs / 1000), documents = [];
  for (let n = 0; n * DOC_LENGTH < LOOP_SECONDS; n++) {
    const from = start + n * DOC_LENGTH;
    documents.push({
      interval: `${iso(from)}/${iso(Math.min(from + DOC_LENGTH, start + LOOP_SECONDS))}`,
      string: `demo-${start}-${n}.js`,
    });
  }
  return [{ id: 'document', version: '1.0' }, { id: 'document', document: documents }];
}

export function demoDocument(name) {
  const match = /^demo-(\d+)-(\d+)\.js$/.exec(name);
  if (!match) return null;
  const start = Number(match[1]), first = Number(match[2]) * DOC_LENGTH;
  if (first >= LOOP_SECONDS) return null;
  const last = Math.min(first + DOC_LENGTH, LOOP_SECONDS);
  const span = (a, b) => `${iso(start + a)}/${iso(start + b)}`;
  const inWindow = (a, b) => b > first && a < last;

  const motion = [], gifts = [];
  for (let t = first - STEP; t <= last + STEP; t += STEP) {
    const before = positionAt(t - 0.5), after = positionAt(t + 0.5);
    motion.push(t, ...positionAt(t), ...after.map((v, i) => v - before[i]));
    gifts.push(t, giftsAt(t));
  }

  const status = [['preparing', 0, PREFLIGHT], ['flying', PREFLIGHT, landing], ['stopped', landing, LOOP_SECONDS]]
    .filter(([, a, b]) => inWindow(a, b)).map(([string, a, b]) => ({ interval: span(a, b), string }));

  const previous = [], next = [], remainingTime = [];
  legs.forEach((leg, i) => {
    // While parked at a stop, that stop is already "last seen".
    const from = i ? legs[i - 1].arrive : leg.depart;
    if (!inWindow(from, leg.arrive)) return;
    const interval = span(from, leg.arrive);
    previous.push({ interval, string: leg.from.name });
    next.push({ interval, string: leg.to.name });
    remainingTime.push({ interval, epoch: iso(start + from), number: [0, leg.arrive - from, leg.arrive - from, 0] });
  });

  return [
    { id: 'document', version: '1.0' },
    {
      id: 'Santa', name: 'Santa', availability: span(PREFLIGHT, landing),
      position: { interpolationAlgorithm: 'HERMITE', interpolationDegree: 3, epoch: iso(start), cartesianVelocity: motion },
    },
    {
      id: 'route', status, previous, next, remainingTime,
      preparations: [{ interval: span(0, PREFLIGHT), string: 'Current conditions at the North Pole indicate good weather for flying' }],
      presents: { epoch: iso(start), number: gifts },
    },
  ];
}
