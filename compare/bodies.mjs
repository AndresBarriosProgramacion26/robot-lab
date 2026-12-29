// Everything mujoco.py needs from the JavaScript side, as JSON on stdout: the stored brain, N randomised robots with
// their start, push and sensor noise, and how the same robots do in this project's own simulator.
//   node compare/bodies.mjs [count] [pushes, e.g. 6,9,12]
import { readFileSync } from "node:fs";
import { Net } from "../core/net.js";
import { build, Episode, play } from "../core/sim.js";
import balancer from "../robots/balancer.js";

const count = Number(process.argv[2] ?? 200), pushes = (process.argv[3] ?? "6,9,12").split(",").map(Number);
const brain = JSON.parse(readFileSync(new URL("../brains/balancer.json", import.meta.url)));
const sizes = [balancer.sensors.length, ...brain.hidden, balancer.outputs.length];
const net = new Net(sizes), theta = brain.history.at(-1).theta, picks = brain.picks;
// Training uses seeds below 400 million, the page 700 and 800 million, the exam 900 million.
const FIRST = 500_000_000, steps = Math.round(balancer.examSeconds / balancer.dt);

const robots = Array.from({ length: count }, (_, k) => {
  const life = new Episode(balancer, picks, FIRST + k, { push: 1 });
  return {
    body: life.body, lean: life.state.lean, pushAt: life.pushAt, sign: life.pushSize,
    noise: Array.from({ length: 2 * steps }, () => life.rng.normal()),   // the same two numbers per step as `observe` draws
    passed: pushes.map((push) => play(balancer, picks, net, theta, FIRST + k, { push, seconds: balancer.examSeconds })[1]),
  };
});

// For the model checks: the robot exactly as listed, a few control steps with a fixed drive, from upright at rest.
const listed = build(balancer, picks), state = { x: 0, v: 0, lean: 0, rate: 0, turn: 0, wheel: 0, speed: 0 };
const DRIVE = 0.5, trace = [];
for (let i = 0; i < 10; i++) { balancer.step(listed, state, [DRIVE], 0); trace.push({ ...state }); }
const sample = [0.3, -0.2, 0.5, 0.1];

process.stdout.write(JSON.stringify({
  sizes, theta, pushes, dt: balancer.dt, seconds: balancer.examSeconds, scale: balancer.sensors.map((s) => s.scale),
  robots, listed: { body: listed, drive: DRIVE, trace }, sample: { in: sample, out: [...net.run(theta, sample)] },
}));
