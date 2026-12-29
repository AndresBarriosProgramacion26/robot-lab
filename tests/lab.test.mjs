import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { exam } from "../core/exam.js";
import { toC, toPython } from "../core/export.js";
import { Net } from "../core/net.js";
import { random } from "../core/random.js";
import { build, Episode, play } from "../core/sim.js";
import { Trainer } from "../core/train.js";
import { PARTS, SPREAD, ofKind } from "../parts/parts.js";
import arm from "../robots/arm.js";
import balancer from "../robots/balancer.js";
import drone from "../robots/drone.js";
import { ROBOTS } from "../robots/index.js";

const listed = (robot) => Object.fromEntries(Object.entries(robot.slots).map(([slot, s]) => [slot, s.default]));
const brain = (name) => JSON.parse(readFileSync(new URL(`../brains/${name}.json`, import.meta.url)));
const has = (command) => { try { execFileSync(command, ["--version"], { stdio: "ignore" }); return true; } catch { return false; } };

// The number fields of each kind of part (a motor: of each type). CONTRIBUTING.md has the same table.
const FIELDS = { stepper: ["mass", "torque", "rotor", "top"], dc: ["mass", "kv", "ohms", "idle", "gear", "efficiency", "rotor"], battery: ["mass", "volts"], rotor: ["mass", "thrust", "volts", "drop", "lag"], blower: ["lag", "reserve"] };

test("every number on a part says where it comes from, and none is missing", () => {
  for (const [id, { kind, type, name, ...specs }] of Object.entries(PARTS)) {
    assert.ok(typeof name === "string" && name, `${id} has no name`);
    assert.deepEqual(Object.keys(specs).sort(), [...FIELDS[kind === "motor" ? type : kind]].sort(), id);
    for (const [field, spec] of Object.entries(specs)) assert.ok(Array.isArray(spec) && spec.length === 2 && spec[0] > 0 && spec[1] in SPREAD, `${id}.${field}`);
  }
});

/** Every way of filling a robot's slots from the shelf. */
const combinations = (robot) => Object.entries(robot.slots).reduce((all, [slot, s]) => all.flatMap((picks) => ofKind(PARTS[s.default].kind, s.type).map((id) => ({ ...picks, [slot]: id }))), [{}]);
const finite = (values) => Object.values(values).every((v) => typeof v === "boolean" || Number.isFinite(v));

test("every combination of parts gives only finite numbers", () => {
  for (const robot of ROBOTS) for (const picks of combinations(robot)) {
    const net = new Net([robot.sensors.length, 4, robot.outputs.length]), theta = Float64Array.from({ length: net.length }, (_, i) => Math.sin(i));
    const life = new Episode(robot, picks, 1), where = `${robot.id} ${Object.values(picks).join(" ")}`;
    assert.ok(finite(life.body), where);
    for (let i = 0; i < Math.round(1 / robot.dt); i++) {
      life.step(net, theta);
      assert.ok(finite(life.seen) && finite(life.command) && finite(life.state), where);
    }
  }
});

test("a drone with any rotor and battery hovers when told nothing", () => {
  for (const picks of combinations(drone)) {
    const body = build(drone, picks), state = { x: 0, z: 0, vx: 0, vz: 0, tilt: 0, spin: 0, left: 0, right: 0 };
    const second = () => { for (let i = 0; i < 100; i++) drone.step(body, state, [0, 0], 0); };
    second();                                  // the thrust settles
    state.z = state.vz = 0;
    second();
    assert.ok(Math.abs(state.vz) < 1e-6 && Math.abs(state.z) < 1e-6, `${picks.rotor} ${picks.battery}: climbs at ${state.vz} m/s`);
  }
});

// Worked out outside the code, from v = (1 - f) r + f r^2 with f = 0.1 (5 inch) and 0.15 (3 inch), and thrust going with
// r^2. For each rotor and battery: thrust of two rotors in N, and the throttle that holds the drone as listed.
const POWERED = [
  ["2207-5in", "lipo-4s-1500", 22, 0.130874318],
  ["2207-5in", "lipo-3s-1300", 12.970278, 0.199296800],
  ["2207-5in", "3x-18650", 12.327260, 0.217650563],
  ["1404-3in", "lipo-4s-1500", 7.2, 0.337218750],
  ["1404-3in", "lipo-3s-1300", 4.336427, 0.492035289],
  ["1404-3in", "3x-18650", 4.129216, 0.540483962],
];
const close = (got, want, what) => assert.ok(Math.abs(got / want - 1) < 1e-6, `${what}: ${got}, not ${want}`);

test("the voltage of the battery changes the thrust of the drone's rotors", () => {
  for (const [rotor, battery, thrust, hover] of POWERED) {
    const body = build(drone, { rotor, battery });
    close(body.thrust, thrust, `thrust of ${rotor} ${battery}`);
    close(body.hover, hover, `hover of ${rotor} ${battery}`);
  }
  // 4S against 3S: more than 1, and less than the (14.8 / 11.1)^2 = 1.78 of a motor that loses nothing.
  for (const [rotor, gain] of [["2207-5in", 1.696186], ["1404-3in", 1.660353]]) {
    for (const seed of [1, 2, 3]) {               // one life draws the same numbers with either battery
      const [four, three] = ["lipo-4s-1500", "lipo-3s-1300"].map((battery) => new Episode(drone, { rotor, battery }, seed).body);
      close(four.thrust / three.thrust, gain, `${rotor}, seed ${seed}`);
    }
  }
});

test("a push lasts 0.1 s, to the step", () => {
  for (const robot of ROBOTS) {
    let pushed = 0;
    const counting = { ...robot, step: (body, state, command, push) => { if (push) pushed++; } };
    const net = new Net([robot.sensors.length, robot.outputs.length]), theta = new Float64Array(net.length), life = new Episode(counting, listed(robot), 1);
    for (let start = 0; start < 300; start++) {   // the clock adds up rounding errors, so try many moments
      pushed = 0; life.shove(1);
      for (let i = 0; i < 30; i++) life.step(net, theta);
      assert.equal(pushed, Math.round(0.1 / robot.dt), `${robot.id}, push number ${start}`);
    }
  }
});

const STILL = { x: 0, v: 0, lean: 0, rate: 0, turn: 0, wheel: 0, speed: 0 };
const DC = { motor: "jgb37-520", battery: "3x-18650" };
/** One very short step of a balancer exactly as listed. Returns the state after it. */
const DT = 1e-7;
const nudge = (body, state, u, push = 0) => { const after = { ...state }; ({ ...balancer, dt: DT }).step(body, after, [u], push); return after; };
// Wheels move and spin (a disc: half as much again), the body moves and leans. The rotors turn with the body, plus the gear
// times how fast the wheels turn in it. For an upright robot.
const energy = (r, s, motor = DC.motor) => {
  const { rotor: [rotor], gear: [gear] = [1] } = PARTS[motor], spin = s.rate + gear * (s.v / r.radius - s.rate);
  return 0.5 * (1.5 * r.wheels * s.v ** 2 + r.mass * (s.v + r.height * s.rate) ** 2 + r.inertia * s.rate ** 2 + 2 * rotor * 1e-7 * spin ** 2);
};

test("the DC motors of the balancer put in exactly the energy the robot gains", () => {
  const r = build(balancer, DC), u = 0.2;        // from rest, where friction is nothing yet; gentle enough for the wheels not to slip
  const s = nudge(r, STILL, u), turning = s.v / r.radius - s.rate;
  const torque = 2 * ((u * r.volts) / r.ohms) * r.kt * r.gear * r.efficiency;
  const work = 0.5 * torque * turning * DT;
  assert.ok(Math.abs(energy(r, s) / work - 1) < 1e-3, `energy / work = ${energy(r, s) / work}`);
});

test("the stepper motors of the balancer put in exactly the energy the robot gains", () => {
  for (const motor of ofKind("motor").filter((id) => PARTS[id].type === "stepper")) {
    const r = build(balancer, { motor, battery: "3x-18650" }), speed = 1;   // 1 rad/s behind the commanded speed: 0.05 N m per motor
    const s = nudge(r, { ...STILL, speed }, 0), work = 0.5 * 2 * 0.05 * speed * (s.v / r.radius - s.rate) * DT;
    assert.ok(Math.abs(energy(r, s, motor) / work - 1) < 1e-3, `${motor}: energy / work = ${energy(r, s, motor) / work}`);
  }
});

test("with no voltage, the turning wheels of a DC balancer are braked at least as hard as by back-EMF alone", () => {
  const r = build(balancer, DC);
  for (const v of [-0.3, -0.1, -0.01, 0.01, 0.1, 0.3]) {
    const before = { ...STILL, v }, turning = v / r.radius;
    const torque = (energy(r, nudge(r, before, 0)) - energy(r, before)) / (turning * DT);
    const alone = (-2 * turning * (r.gear * r.kt) ** 2) / r.ohms;   // through a gearbox that loses nothing
    assert.ok(torque / alone >= 1, `at ${v} m/s the braking is ${torque / alone} of the back-EMF alone`);
  }
});

/** Horizontal force of the floor on the wheels: what it takes to move wheels and body that way, less the push. */
function floor(body, state, u, push = 0) {
  const after = nudge(body, state, u, push), rate = (after.rate - state.rate) / DT;
  return ((body.mass + body.wheels) * (after.v - state.v)) / DT + body.mass * body.height * (Math.cos(state.lean) * rate - Math.sin(state.lean) * state.rate ** 2) - push;
}

test("the floor never pushes the wheels of a balancer harder than they grip", () => {
  const reached = new Set();                     // kinds of motor strong enough to need the limit
  for (const motor of ofKind("motor")) {
    const r = build(balancer, { motor, battery: "3x-18650" }), most = r.grip * (r.mass + r.wheels) * 9.81;
    for (const lean of [-0.3, 0, 0.3]) for (const rate of [-3, 0, 3]) for (const v of [-1, 0, 1]) for (const u of [-1, 0, 1]) for (const push of [-6, 0, 6]) {
      const force = Math.abs(floor(r, { ...STILL, lean, rate, v, speed: u * r.top || 0 }, u, push));
      assert.ok(force <= most + 1e-3, `${motor}: ${force} N of ${most} N`);
      if (force > most - 1e-3) reached.add(PARTS[motor].type);
    }
  }
  assert.deepEqual([...reached].sort(), ["dc", "stepper"]);
});

test("a DC balancer at full voltage gets a real push out of the floor", () => {
  const force = floor(build(balancer, DC), STILL, 1);
  assert.ok(force > 4, `${force} N`);
});

// The arm as listed, worked out here from the shelf: its gear motor, and the joint with a 0.25 m beam of 40 g and a 70 g weight.
const ARM = { motor: "jgb37-520", battery: "3x-18650" };
const [KV, OHMS, IDLE, GEAR, EFFICIENCY, ROTOR] = ["kv", "ohms", "idle", "gear", "efficiency", "rotor"].map((f) => PARTS[ARM.motor][f][0]);
const KT = 60 / (2 * Math.PI * KV), VOLTS = PARTS[ARM.battery].volts[0];
const BEAM = 0.04, LOAD = 0.07, LENGTH = 0.25, INERTIA = (BEAM / 3 + LOAD) * LENGTH ** 2 + ROTOR * 1e-7 * GEAR ** 2;
const armAt = (angle, speed = 0) => ({ angle, speed, mark: 0, next: 0, t: 0, hit: false });

test("without friction, the motor and the push give the arm exactly the energy it gains", () => {
  const r = { ...build(arm, ARM), idle: 0, efficiency: 1 }, s = armAt(-0.6), dt = 1e-4;
  const height = (angle) => (BEAM / 2 + LOAD) * 9.81 * LENGTH * Math.sin(angle);
  let work = 0, most = 0;
  for (const [u, push] of [[0.6, 0], [0.2, 3], [-0.3, -2]]) {
    for (let i = 0; i < 1000; i++) {             // 0.1 s
      const { angle, speed } = s;
      ({ ...arm, dt }).step(r, s, [u], push);
      const torque = (GEAR * KT * (u * VOLTS - KT * GEAR * (speed + s.speed) / 2)) / OHMS;
      work += torque * (s.angle - angle) + push * LENGTH * (Math.sin(s.angle) - Math.sin(angle));
    }
    const gained = 0.5 * INERTIA * s.speed ** 2 + height(s.angle) - height(-0.6);
    most = Math.max(most, Math.abs(work));
    assert.ok(!s.hit && Math.abs(gained - work) < 2e-3 * most, `u ${u}: gained ${gained} J, work ${work} J`);
  }
  assert.ok(most > 0.05, `${most} J is too little to tell`);
});

test("the friction of the arm's motor stops it, and never moves it", () => {
  const r = { ...build(arm, ARM), moment: 0 };   // no gravity
  const still = armAt(0.3);
  for (let i = 0; i < 100; i++) arm.step(r, still, [0], 0);
  assert.deepEqual([still.angle, still.speed], [0.3, 0]);
  for (const start of [-2, 2]) {
    const s = armAt(0, start);
    for (let i = 0; i < 100; i++) {
      const before = s.speed;
      arm.step(r, s, [0], 0);
      assert.ok(s.speed * start >= 0 && Math.abs(s.speed) <= Math.abs(before), `from ${start} rad/s: ${before} to ${s.speed}`);
    }
    assert.equal(s.speed, 0);
  }
});

test("the arm's gearbox loses power whichever way it flows", () => {
  const r = { ...build(arm, ARM), moment: 0 }, dt = 1e-7;
  // [drive, speed, share of the shaft torque that reaches the joint]: the motor drives the arm, or the arm drives the motor.
  for (const [u, speed, share] of [[0.5, 1, EFFICIENCY], [-0.5, -1, EFFICIENCY], [-0.5, 1, 1 / EFFICIENCY], [0.5, -1, 1 / EFFICIENCY], [0, 1, 1 / EFFICIENCY], [0, -1, 1 / EFFICIENCY]]) {
    const s = armAt(0, speed);
    ({ ...arm, dt }).step(r, s, [u], 0);
    const shaft = (KT * (u * VOLTS - KT * GEAR * speed)) / OHMS - Math.sign(speed) * KT * IDLE;
    const torque = (INERTIA * (s.speed - speed)) / dt;
    assert.ok(Math.abs(torque / (shaft * GEAR * share) - 1) < 1e-5, `drive ${u} at ${speed} rad/s: ${torque / (shaft * GEAR)} of the shaft torque`);
  }
});

test("observe clips where the sensor's limit says", () => {
  // The exported files clip with `limit`, so it has to be the number the simulator uses.
  for (const [robot, id, key, limit] of [[balancer, "travel", "turn", 1], [drone, "x", "x", 1.5], [drone, "z", "z", 1.5]]) {
    const i = robot.sensors.findIndex((s) => s.id === id), body = build(robot, listed(robot)), state = { ...robot.reset(body, random(1)), [key]: 1e6 };
    assert.equal(robot.sensors[i].limit, limit, `${robot.id}.${id}`);
    assert.equal(robot.observe(body, state, { normal: () => 0 })[i], limit * robot.sensors[i].scale, `${robot.id}.${id}`);
  }
});

for (const robot of ROBOTS) {
  test(`${robot.id} follows the robot contract`, () => {
    const net = new Net([robot.sensors.length, 4, robot.outputs.length]), life = new Episode(robot, listed(robot), 1);
    life.step(net, new Float64Array(net.length));
    assert.equal(life.seen.length, robot.sensors.length);
    assert.ok(life.seen.every(Number.isFinite));
    for (const words of [robot.name, robot.about, ...robot.sensors.map((s) => s.label), ...robot.outputs.map((o) => o.label)]) assert.ok(words.en && words.ro);
  });
  test(`${robot.id} gives the same life for the same seed`, () => {
    const net = new Net([robot.sensors.length, 4, robot.outputs.length]), theta = Float64Array.from({ length: net.length }, (_, i) => Math.sin(i));
    assert.deepEqual(play(robot, listed(robot), net, theta, 7, { push: 2 }), play(robot, listed(robot), net, theta, 7, { push: 2 }));
  });
  test(`${robot.id} learns`, () => {
    const net = new Net([robot.sensors.length, 8, robot.outputs.length]), trainer = new Trainer(robot, listed(robot), net);
    while (trainer.generation < 40) trainer.work(1000);
    assert.ok(trainer.best.score > trainer.history[0].score + 0.4, `${trainer.history[0].score} to ${trainer.best.score}`);
  });
  test(`the brain that ships for ${robot.id} passes its exam`, async () => {
    const { picks, hidden, history } = brain(robot.id), net = new Net([robot.sensors.length, ...hidden, robot.outputs.length]);
    assert.ok((await exam(robot, picks, net, history.at(-1).theta, robot.push.start)) >= 0.75);
  });
}

test("the brain that ships for the DC motors of the balancer passes its exam", async () => {
  const { picks, hidden, history } = brain("balancer-dc"), net = new Net([balancer.sensors.length, ...hidden, balancer.outputs.length]);
  assert.ok((await exam(balancer, picks, net, history.at(-1).theta, balancer.push.start)) >= 0.75);
});

test("every file in brains/ fits its robot and the shelf", () => {
  for (const file of readdirSync(new URL("../brains/", import.meta.url)).filter((f) => f.endsWith(".json"))) {
    const { robot: id, picks, hidden, history } = brain(file.slice(0, -5)), robot = ROBOTS.find((r) => r.id === id);
    assert.ok(robot, `${file}: no robot ${id}`);
    assert.deepEqual(Object.keys(picks).sort(), Object.keys(robot.slots).sort(), file);
    for (const [slot, part] of Object.entries(picks)) {
      const { default: first, type } = robot.slots[slot];
      assert.ok(ofKind(PARTS[first].kind, type).includes(part), `${file}: ${part}`);
    }
    const { length } = new Net([robot.sensors.length, ...hidden, robot.outputs.length]);
    assert.ok(history.length && history.every((h) => h.theta.length === length), file);
  }
});

test("C and Python give the same answers as the page", { skip: !(has("gcc") && has("python3")) }, () => {
  const folder = mkdtempSync(join(tmpdir(), "lab-"));
  for (const robot of ROBOTS) {
    const { hidden, history } = brain(robot.id), theta = history.at(-1).theta, net = new Net([robot.sensors.length, ...hidden, robot.outputs.length]);
    // Two sets of readings: ordinary ones, and ones far beyond the limits, which the simulator clips.
    const inside = robot.sensors.map((s, i) => Math.sin(i + 1) / s.scale), beyond = robot.sensors.map((s, i) => (s.limit ? (i % 2 ? -3 : 3) * s.limit : inside[i]));
    const seen = (v, i) => Math.max(-(robot.sensors[i].limit ?? Infinity), Math.min(robot.sensors[i].limit ?? Infinity, v)) * robot.sensors[i].scale;
    const want = [inside, beyond].flatMap((raw) => [...net.run(theta, raw.map(seen))]);
    writeFileSync(join(folder, "policy.h"), toC(robot, net, theta)); writeFileSync(join(folder, "brain.py"), toPython(robot, net, theta));
    writeFileSync(join(folder, "main.c"), `#include <stdio.h>\n#include "policy.h"\nint main(void){float x[2][${inside.length}]={{${inside.join()}},{${beyond.join()}}},y[${robot.outputs.length}];for(int k=0;k<2;k++){policy(x[k],y);for(int i=0;i<${robot.outputs.length};i++)printf("%f ",y[i]);}}`);
    execFileSync("gcc", ["-Wall", "-Werror", "-o", "main", "main.c", "-lm"], { cwd: folder });
    const c = execFileSync(join(folder, "main")).toString().trim().split(" ").map(Number);
    const py = execFileSync("python3", ["-c", `import brain; print(*brain.policy(${inside.join()}), *brain.policy(${beyond.join()}))`], { cwd: folder, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }).toString().trim().split(" ").map(Number);
    want.forEach((v, i) => { assert.ok(Math.abs(v - c[i]) < 1e-4); assert.ok(Math.abs(v - py[i]) < 1e-5); });
  }
});
