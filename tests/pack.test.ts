import { expect, it } from 'vitest';
import { decodePack, encodePack, isBlank, newPack, sameContent, StudySession } from '../src/pack';
import { SAMPLE_NOTES, heavyPack } from '../src/sample';

const pack = { id: 'abc', title: 'Respiration', subject: 'Biology', notes: SAMPLE_NOTES, cards: [{ q: 'Where?', a: 'Mitochondria 📚' }], updatedAt: 5 };
it('survives a trip between phones', () => expect(decodePack(encodePack(pack))).toEqual(pack));
it('leaves half-written cards behind', () => expect(decodePack(encodePack({ ...pack, cards: [...pack.cards, { q: 'x', a: ' ' }] })).cards).toEqual(pack.cards));
it('refuses anything that is not a pack', () => {
  const v = JSON.parse(encodePack(pack));
  for (const bad of [SAMPLE_NOTES, heavyPack(), 'null', '[]', '{}', JSON.stringify({ ...v, t: 4 }), JSON.stringify({ ...v, c: [[1, 2]] }), JSON.stringify({ ...v, c: ['x'] }), JSON.stringify({ ...v, i: 'x'.repeat(65) })]) {
    expect(() => decodePack(bad)).toThrow(/not a study pack/);
  }
});
it('compares content, not dates', () => {
  expect(sameContent(pack, { ...pack, updatedAt: 9 })).toBe(true);
  expect(sameContent(pack, { ...pack, notes: 'changed' })).toBe(false);
});
it('knows a blank pack', () => { expect(isBlank(newPack())).toBe(true); expect(isBlank(pack)).toBe(false); });
it('repeats missed cards until they are known', () => {
  const [a, b] = [{ q: '1', a: '1' }, { q: '2', a: '2' }], s = new StudySession([a, b]);
  s.answer(false); expect(s.current).toBe(b);
  s.answer(true); expect(s.current).toBe(a);
  s.answer(false); s.answer(true);
  expect([s.left, s.firstTry, s.toReview]).toEqual([0, 1, [a]]);
});
