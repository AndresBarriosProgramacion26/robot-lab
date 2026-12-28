/** Small seeded generator, so every robot can be built again from its number. */
export function random(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  return {
    next,
    between: (from, to) => from + (to - from) * next(),
    sign: () => (next() < 0.5 ? -1 : 1),
    normal() {
      if (spare !== null) { const v = spare; spare = null; return v; }
      const r = Math.sqrt(-2 * Math.log(1 - next())), p = 2 * Math.PI * next();
      spare = r * Math.sin(p);
      return r * Math.cos(p);
    },
  };
}
