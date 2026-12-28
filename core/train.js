import { random } from "./random.js";
import { play } from "./sim.js";

/**
 * Augmented random search (Mania et al., 2018): nudge all weights in a random direction and in the
 * opposite one, let both drive a few robots, and move towards the nudges that worked best.
 */
export class Trainer {
  constructor(robot, picks, net, { seed = 1, theta = null, directions = 16, robots = 3, noise = 0.25, rate = 0.25 } = {}) {
    Object.assign(this, { robot, picks, net, directions, robots, noise, rate });
    this.rng = random(seed);
    this.theta = theta ? Float64Array.from(theta) : net.start(this.rng);
    this.generation = 0;
    this.best = { score: -1, theta: this.theta, generation: 0 };
    this.history = [{ generation: 0, theta: this.theta, score: this.check() }];
    this.best = this.history[0];
    this.begin();
  }

  drive(theta, seed) {
    const [from, to] = this.robot.push.train;
    return play(this.robot, this.picks, this.net, theta, seed, { push: from + (to - from) * random(seed ^ 0x5bd1e995).next() })[0];
  }

  /** Score on robots that training never uses. */
  check() {
    let sum = 0;
    for (let k = 0; k < 24; k++) sum += this.drive(this.theta, 500_000_000 + k);
    return sum / 24;
  }

  begin() {
    const { directions, robots, rng, theta } = this;
    this.tries = Array.from({ length: directions }, () => ({ delta: Float64Array.from(theta, () => rng.normal()), plus: 0, minus: 0 }));
    this.seeds = Array.from({ length: robots }, () => Math.floor(rng.next() * 400_000_000));
    this.job = 0;
  }

  /** Works for about `ms` milliseconds. Returns true when a generation has been finished. */
  work(ms) {
    const end = performance.now() + ms, trial = new Float64Array(this.theta.length);
    while (performance.now() < end) {
      const attempt = this.tries[this.job >> 1], side = this.job & 1 ? -1 : 1;
      for (let i = 0; i < trial.length; i++) trial[i] = this.theta[i] + side * this.noise * attempt.delta[i];
      let sum = 0;
      for (const seed of this.seeds) sum += this.drive(trial, seed);
      attempt[side > 0 ? "plus" : "minus"] = sum / this.seeds.length;
      if (++this.job === this.tries.length * 2) { this.finish(); return true; }
    }
    return false;
  }

  finish() {
    const top = [...this.tries].sort((a, b) => Math.max(b.plus, b.minus) - Math.max(a.plus, a.minus)).slice(0, this.directions >> 1);
    const all = top.flatMap((t) => [t.plus, t.minus]);
    const mean = all.reduce((a, b) => a + b) / all.length;
    const spread = Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length) + 1e-6;
    const next = Float64Array.from(this.theta);
    for (const { delta, plus, minus } of top) {
      const k = (this.rate / (top.length * spread)) * (plus - minus);
      for (let i = 0; i < next.length; i++) next[i] += k * delta[i];
    }
    this.theta = next;
    this.generation++;
    const entry = { generation: this.generation, theta: next, score: this.check() };
    this.history.push(entry);
    if (entry.score > this.best.score) this.best = entry;
    this.begin();
  }
}
