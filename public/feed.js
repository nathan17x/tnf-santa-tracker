// Reads NORAD's CZML route documents and answers "what is true at time t?" (t in ms).

const list = v => v === undefined ? [] : Array.isArray(v) && typeof v[0] === 'object' ? v : [v];

export function parseInterval(text) {
  const [start, end] = text.split('/').map(Date.parse);
  return { start, end };
}

// A track is a set of timed samples: { t, v: [...], d: [...]? }
class Track {
  samples = [];
  add(epoch, numbers, size, hasVelocity) {
    const width = 1 + size * (hasVelocity ? 2 : 1), base = Date.parse(epoch);
    const byTime = new Map(this.samples.map(s => [s.t, s]));
    for (let i = 0; i + width <= numbers.length; i += width) {
      const t = base + numbers[i] * 1000;
      byTime.set(t, {
        t, v: numbers.slice(i + 1, i + 1 + size),
        d: hasVelocity ? numbers.slice(i + 1 + size, i + width) : null,
      });
    }
    this.samples = [...byTime.values()].sort((a, b) => a.t - b.t);
  }
  at(t) {
    const s = this.samples;
    if (!s.length) return undefined;
    if (t <= s[0].t) return s[0].v;
    if (t >= s.at(-1).t) return s.at(-1).v;
    let lo = 0, hi = s.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid].t <= t) lo = mid; else hi = mid; }
    const a = s[lo], b = s[hi], span = (b.t - a.t) / 1000, f = (t - a.t) / (b.t - a.t);
    if (!a.d || !b.d) return a.v.map((v, i) => v + (b.v[i] - v) * f);
    const f2 = f * f, f3 = f2 * f;
    return a.v.map((v, i) => (2 * f3 - 3 * f2 + 1) * v + (f3 - 2 * f2 + f) * span * a.d[i]
      + (3 * f2 - 2 * f3) * b.v[i] + (f3 - f2) * span * b.d[i]);
  }
}

// A property made of intervals holding constants and/or numeric samples.
class Property {
  entries = new Map();
  add(raw) {
    for (const item of list(raw)) {
      const packet = item !== null && typeof item === 'object' ? item : { value: item };
      const key = packet.interval ?? 'always';
      const range = packet.interval ? parseInterval(packet.interval) : { start: -Infinity, end: Infinity };
      const value = packet.string ?? packet.number ?? packet.value;
      if (Array.isArray(value) && packet.epoch) {
        const entry = this.entries.get(key)?.track ? this.entries.get(key) : { ...range, track: new Track() };
        entry.track.add(packet.epoch, value, 1, false);
        this.entries.set(key, entry);
      } else if (value !== undefined) this.entries.set(key, { ...range, value });
    }
  }
  entryAt(t) {
    let found;
    for (const e of this.entries.values()) if (t >= e.start && t < e.end) found = e;
    return found;
  }
  at(t) {
    const e = this.entryAt(t);
    return e?.track ? e.track.at(t)?.[0] : e?.value;
  }
}

export class Route {
  position = new Track();
  properties = Object.fromEntries(
    ['status', 'preparations', 'presents', 'previous', 'next', 'remainingTime'].map(k => [k, new Property()]));
  liftoff = undefined;

  load(packets) {
    for (const packet of packets) {
      if (packet.id === 'Santa') {
        if (packet.availability) this.liftoff = parseInterval(packet.availability).start;
        for (const p of list(packet.position)) {
          if (p.cartesianVelocity) this.position.add(p.epoch, p.cartesianVelocity, 3, true);
          else if (p.cartesian?.length > 3) this.position.add(p.epoch, p.cartesian, 3, false);
        }
      } else if (packet.id === 'route') {
        for (const [name, property] of Object.entries(this.properties)) property.add(packet[name]);
      }
    }
  }

  // When Santa reached the city he was last at, and when he reaches the next: { start, end },
  // or null before the first city. An interval may be split where one document ends.
  leg(t) {
    const { previous } = this.properties, entry = previous.entryAt(t);
    if (!entry) return null;
    let start = entry.start, before;
    while ((before = previous.entryAt(start - 1)) && before.value === entry.value) start = before.start;
    if (!before) return null;
    return { start, end: t + (this.properties.remainingTime.at(t) ?? Infinity) * 1000 };
  }

  at(t) {
    const p = this.properties, next = p.next.entryAt(t);
    return {
      status: p.status.at(t),
      preparations: p.preparations.at(t),
      gifts: p.presents.at(t),
      previous: p.previous.at(t),
      next: next?.value,
      remaining: p.remainingTime.at(t),
      liftoff: this.liftoff,
    };
  }
}

// Keeps a Route filled from the server: current document, the next one shortly
// before it is due, and earlier ones so the trail is complete after a reload.
export class Feed {
  route = new Route();
  #index = [];
  #loaded = new Set();
  #busy = false;
  #indexTime = -Infinity;

  constructor(clock) { this.clock = clock; }

  async #get(name) {
    const res = await fetch(`/feed/${name}`, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`Feed ${name}: ${res.status}`);
    return res.json();
  }

  async #load(entry) {
    const target = this.route;
    const packets = await this.#get(entry.name);
    if (target !== this.route) return;
    target.load(packets);
    this.#loaded.add(entry.name);
  }

  async refresh() {
    if (this.#busy) return;
    this.#busy = true;
    try {
      const now = this.clock();
      const stale = now >= (this.#index.at(-1)?.end ?? -Infinity);
      if (stale || performance.now() - this.#indexTime > 60_000) {
        const packets = await this.#get(`Santa.js?t=${Math.round(now)}`);
        const index = packets.flatMap(p => list(p.document))
          .map(d => ({ ...parseInterval(d.interval), name: d.string }));
        // A new first document means a new trip: start again with a clean trail.
        if (this.#index.length && index[0]?.name !== this.#index[0].name) {
          this.route = new Route();
          this.#loaded.clear();
        }
        this.#index = index;
        this.#indexTime = performance.now();
      }
      const missing = this.#index.filter(d => !this.#loaded.has(d.name));
      const current = missing.find(d => now >= d.start && now < d.end);
      if (current) await this.#load(current);
      const upcoming = missing.find(d => d.start > now && d.start - now < 60_000);
      if (upcoming) await this.#load(upcoming);
      const earlier = missing.filter(d => d.end <= now).slice(-6);
      for (const d of earlier.reverse()) await this.#load(d);
    } catch (err) {
      console.warn('[feed]', err.message); // keep showing the last good data
    } finally {
      this.#busy = false;
    }
  }
}
