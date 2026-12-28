import { random } from "./random.js";
import { PARTS, SPREAD } from "../parts/parts.js";

/** Builds one robot. Without a generator every part is exactly as listed. */
export function build(robot, picks, rng) {
  const vary = (value, spread) => value * (1 + (rng ? rng.between(-spread, spread) : 0));
  const spec = (slot, name) => { const [value, source] = PARTS[picks[slot]][name]; return vary(value, SPREAD[source]); };
  return robot.make({ spec, vary, off: (size) => (rng ? rng.between(-size, size) : 0), part: (slot) => PARTS[picks[slot]], delay: rng ? Math.floor(rng.next() * 4) : 1 });
}

/** One life of one robot. The page and the training both use it. */
export class Episode {
  constructor(robot, picks, seed, { varied = true, push = null } = {}) {
    this.robot = robot;
    this.rng = random(seed);
    this.body = build(robot, picks, varied ? this.rng : null);
    this.state = robot.reset(this.body, this.rng);
    this.queue = Array.from({ length: this.body.delay ?? 0 }, () => new Float64Array(robot.outputs.length));
    this.time = 0;
    this.push = 0;
    this.pushUntil = -1;
    // Every exam and training run includes one push at a surprising moment.
    if (push !== null) { this.pushAt = this.rng.between(1.5, 3); this.pushSize = push * this.rng.sign(); }
  }

  // A push lasts 0.1 s. Half a step less, so that rounding in `time` cannot add one more step.
  shove(size) { this.push = size; this.pushUntil = this.time + 0.1 - this.robot.dt / 2; }

  /** Runs one control step and returns false once the robot has failed. */
  step(net, theta) {
    const { robot, body, state, rng } = this;
    if (this.pushAt !== undefined && this.time >= this.pushAt) { this.shove(this.pushSize); this.pushAt = undefined; }
    this.seen = robot.observe(body, state, rng);
    this.queue.push(Float64Array.from(net.run(theta, this.seen)));
    this.command = this.queue.shift();
    robot.step(body, state, this.command, this.time < this.pushUntil ? this.push : 0);
    this.time += robot.dt;
    return !robot.failed(body, state);
  }
}

/** Plays a whole episode. Returns [score 0..1, passed]. */
export function play(robot, picks, net, theta, seed, options) {
  const life = new Episode(robot, picks, seed, options);
  const steps = Math.round((options?.seconds ?? robot.seconds) / robot.dt);
  let score = 0;
  for (let i = 0; i < steps; i++) {
    if (!life.step(net, theta)) return [score / steps, false];
    score += robot.reward(life.body, life.state, life.command);
  }
  return [score / steps, robot.passed(life.body, life.state)];
}
