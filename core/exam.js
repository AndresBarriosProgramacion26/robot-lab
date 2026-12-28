import { play } from "./sim.js";

/** Share of robots, never seen in training, that pass with a push of this size. Pauses often, so a page stays smooth. */
export async function exam(robot, picks, net, theta, push, { count = 100, off = [], pause = async () => {}, cancelled = () => false } = {}) {
  net.off.fill(0);
  for (const k of off) net.off[k] = 1;
  let passed = 0, last = performance.now();
  for (let k = 0; k < count; k++) {
    passed += play(robot, picks, net, theta, 900_000_000 + k, { push, seconds: robot.examSeconds })[1];
    if (performance.now() - last > 10) { await pause(); if (cancelled()) return null; last = performance.now(); }
  }
  return passed / count;
}
