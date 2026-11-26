import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHANTIES, degreeToMidi, lineBeats } from '../../js/audio/seaShanties.js';

test('four shanties, each with four melody lines and four-line stanzas', () => {
  assert.deepEqual(SHANTIES.map((s) => s.title), ['Drunken Sailor', 'Spanish Ladies', 'Leave Her, Johnny', 'Roll the Old Chariot']);
  for (const s of SHANTIES) {
    assert.equal(s.melody.length, 4, s.title);
    for (const st of s.stanzas) assert.equal(st.lines.length, 4, s.title);
    assert.ok(s.stanzas.some((st) => st.chorus), `${s.title} has a chorus`);
  }
});

test('every melody line fills whole bars of its meter', () => {
  for (const s of SHANTIES) {
    const meter = s.meter || 4;
    for (const line of s.melody) {
      const b = lineBeats(line);
      assert.equal(b % meter, 0, `${s.title}: ${b} beats`);
      for (const [d, beats] of line) {
        assert.ok(d === null || Number.isInteger(d));
        assert.ok(beats > 0);
      }
    }
  }
});

test('scale degrees map to sensible singing pitches', () => {
  for (const s of SHANTIES) for (const line of s.melody) for (const [d] of line) {
    if (d === null) continue;
    const m = degreeToMidi(s, d);
    assert.ok(m >= 55 && m <= 84, `${s.title} ${d} → ${m}`);
  }
  const ds = SHANTIES[0];
  assert.equal(degreeToMidi(ds, 0), 62);
  assert.equal(degreeToMidi(ds, -1), 60); // C below D in dorian
  assert.equal(degreeToMidi(ds, 7), 74);
});
