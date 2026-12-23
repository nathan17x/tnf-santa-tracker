import test from 'node:test';
import assert from 'node:assert/strict';
import { Route, parseInterval } from '../public/feed.js';
import { demoIndex, demoDocument, LOOP_SECONDS } from '../lib/demo.js';

const loadAll = now => {
  const route = new Route(), docs = demoIndex(now)[1].document;
  docs.forEach(d => route.load(demoDocument(d.string)));
  return { route, docs, start: parseInterval(docs[0].interval).start };
};

test('demo documents cover the loop without gaps', () => {
  const { docs, start } = loadAll(Date.now());
  docs.slice(1).forEach((d, i) => assert.equal(parseInterval(d.interval).start, parseInterval(docs[i].interval).end));
  assert.ok(Math.abs(parseInterval(docs.at(-1).interval).end - start - LOOP_SECONDS * 1000) < 2);
});

test('every second of the demo has complete, sane data', () => {
  const { route, start } = loadAll(Date.now());
  let gifts = 0, last;
  for (let s = 0; s < LOOP_SECONDS; s++) {
    const t = start + s * 1000 + 500, now = route.at(t), p = route.position.at(t);
    const r = Math.hypot(...p);
    assert.ok(r > 6.35e6 && r < 6.45e6, `radius ${r} at ${s}s`);
    if (last) assert.ok(Math.hypot(...p.map((v, i) => v - last[i])) < 4e5, `jump at ${s}s`);
    assert.ok(now.gifts >= gifts); gifts = now.gifts; last = p;
    if (now.status === 'flying') assert.ok(now.previous && now.next && now.remaining >= 0, `gap at ${s}s`);
  }
  assert.ok(gifts > 8e9);
});

test("reads the pre-launch layout NORAD publishes", () => {
  const route = new Route();
  route.load([
    { id: 'document', version: '1.0' },
    { id: 'Santa', availability: '2026-12-24T11:00:00Z/2026-12-25T10:14:14.9107509353198Z',
      position: { epoch: '2026-12-24T11:00:00Z', cartesianVelocity: [0, 0, 0, 6389752, 0.1, -6240, 0, 0.5, -3092, -419, 6389751, -6184, -839, -3] } },
    { id: 'route',
      status: [{ interval: '0000-01-01T00:00:00Z/2026-12-24T09:00:00Z', string: 'notstarted' },
        { interval: '2026-12-24T09:00:00Z/2026-12-24T11:00:00Z', string: 'preparing' }],
      presents: [{ interval: '0000-01-01T00:00:00Z/2026-12-24T11:00:00Z', number: 0 }] },
  ]);
  const at = route.at(Date.parse('2026-12-24T10:00:00Z'));
  assert.equal(at.status, 'preparing');
  assert.equal(at.gifts, 0);
  assert.equal(at.liftoff, Date.parse('2026-12-24T11:00:00Z'));
  assert.equal(route.position.at(Date.parse('2026-12-24T11:00:00.250Z')).length, 3);
});
