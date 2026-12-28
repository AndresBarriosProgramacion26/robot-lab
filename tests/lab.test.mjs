import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { exam } from "../core/exam.js";
import { toC, toPython } from "../core/export.js";
import { Net } from "../core/net.js";
import { Episode, play } from "../core/sim.js";
import { Trainer } from "../core/train.js";
import { PARTS, SPREAD } from "../parts/parts.js";
import { ROBOTS } from "../robots/index.js";

const listed = (robot) => Object.fromEntries(Object.entries(robot.slots).map(([slot, s]) => [slot, s.default]));
const brain = (name) => JSON.parse(readFileSync(new URL(`../brains/${name}.json`, import.meta.url)));
const has = (command) => { try { execFileSync(command, ["--version"], { stdio: "ignore" }); return true; } catch { return false; } };

test("every number on a part says where it comes from", () => {
  for (const [id, part] of Object.entries(PARTS)) for (const [name, spec] of Object.entries(part)) if (Array.isArray(spec)) assert.ok(spec[0] > 0 && spec[1] in SPREAD, `${id}.${name}`);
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

test("C and Python give the same answers as the page", { skip: !(has("gcc") && has("python3")) }, () => {
  const folder = mkdtempSync(join(tmpdir(), "lab-"));
  for (const robot of ROBOTS) {
    const { hidden, history } = brain(robot.id), theta = history.at(-1).theta, net = new Net([robot.sensors.length, ...hidden, robot.outputs.length]);
    const raw = robot.sensors.map((s, i) => Math.sin(i + 1) / s.scale), want = [...net.run(theta, raw.map((v, i) => v * robot.sensors[i].scale))];
    writeFileSync(join(folder, "policy.h"), toC(robot, net, theta)); writeFileSync(join(folder, "brain.py"), toPython(robot, net, theta));
    writeFileSync(join(folder, "main.c"), `#include <stdio.h>\n#include "policy.h"\nint main(void){float x[]={${raw.join()}},y[${want.length}];policy(x,y);for(int i=0;i<${want.length};i++)printf("%f ",y[i]);}`);
    execFileSync("gcc", ["-Wall", "-Werror", "-o", "main", "main.c", "-lm"], { cwd: folder });
    const c = execFileSync(join(folder, "main")).toString().trim().split(" ").map(Number);
    const py = execFileSync("python3", ["-c", `import brain; print(*brain.policy(${raw.join()}))`], { cwd: folder, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }).toString().trim().split(" ").map(Number);
    want.forEach((v, i) => { assert.ok(Math.abs(v - c[i]) < 1e-4); assert.ok(Math.abs(v - py[i]) < 1e-5); });
  }
});
