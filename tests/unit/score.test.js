import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, degreeToMidi, lineEighths, flattenLead, SailingScore } from '../../js/audio/sailingScore.js';

test('four original themes, each an eight-bar section', () => {
  assert.equal(TRACKS.length, 4);
  for (const t of TRACKS) {
    assert.equal(t.chords.length, 8, t.title);
    assert.equal(t.lead.length, 4, t.title);
    assert.ok(t.ostinato.length > 0 && t.timpani.length > 0, t.title);
  }
});

test('every melody line fills exactly two bars of its meter', () => {
  for (const t of TRACKS) for (const line of t.lead) assert.equal(lineEighths(line), t.meter * 2, `${t.title}: ${lineEighths(line)}`);
  for (const t of TRACKS) assert.equal(flattenLead(t).reduce((s, n) => s + n.len, 0), t.meter * t.chords.length);
});

test('horn melodies sit in a playable range', () => {
  for (const t of TRACKS) for (const line of t.lead) for (const [d] of line) {
    if (d === null) continue;
    const m = degreeToMidi(t, d) - (t.low ? 12 : 0);
    assert.ok(m >= 45 && m <= 86, `${t.title} ${d} -> ${m}`);
  }
});

test('licensed tracks from assetHooks replace the synthesised themes', () => {
  const s = new SailingScore({ enabled: false });
  assert.equal(s.song.title, 'Black Horizon');
  s.setExternalTracks([{ title: 'My licensed track', url: 'assets/a.mp3' }, { url: '' }]);
  assert.equal(s.tracks.length, 1);
  assert.equal(s.song.title, 'My licensed track');
  assert.equal(s.start(), false); // no audio context yet: nothing starts
});
