# Contributing to Robot Lab

Two good first contributions:

1. Add one part, or replace an `estimate` with a real number, in `parts/parts.js`.
2. Add one robot in `robots/`.

Bug fixes are welcome too.

## Run it

There are no dependencies, so there is nothing to install with npm.

**The page** needs Python 3 to serve the files. In the project folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. Use `python3` if your system calls it that. On Windows you can double-click `porneste.bat` instead (it uses port 8123).

**The tests** need Node 22 or newer:

```
npm test
```

The training tests are slow. While you work, this runs only the quick checks:

```
node --test --test-name-pattern="contract|every number"
```

Run the full `npm test` before you open a pull request. One test compares the exported C and Python code with the page. It is skipped if `gcc` or `python3` is missing on your computer. It runs on GitHub.

## Where a number comes from

Every number on a part is a pair, `[value, source]`. The simulator builds each robot with a value picked at random around yours. The less certain the source, the wider the range.

| Source | Meaning | Varies by |
|---|---|---|
| `measured` | You measured it yourself | ±3% |
| `datasheet` | It is in the maker's datasheet | ±8% |
| `listing` | It is on a seller's product page | ±10% |
| `estimate` | A guess or a calculation | ±25% |

The rule:

- Write `datasheet` only if you have the document. Link it in the pull request.
- Write `measured` only if you did the measurement. Say in the pull request how you did it: tools, setup and readings.
- For `listing`, link the page.
- If in doubt, write `estimate`.

If you change a number on a robot's default part, the tests use your number. If a test then fails, do not hide it: say so in the pull request.

## Fields of a part

Every part has a `kind` and a `name`. A motor also has a `type`: `"stepper"` or `"dc"`. The other fields are numbers, and each number must be greater than zero.

| Kind | Field | Unit | What it is |
|---|---|---|---|
| `motor`, stepper | `mass` | g | One motor |
| | `torque` | N·m | Torque of one motor at low speed (the simulator lowers it as speed rises) |
| | `rotor` | g·cm² | Inertia of the rotor |
| | `top` | rad/s | Highest speed |
| `motor`, DC | `mass` | g | One motor with its gearbox |
| | `kv` | rpm per volt | Motor shaft, before the gearbox |
| | `ohms` | Ω | Winding resistance |
| | `idle` | A | Current with no load |
| | `gear` | ratio | 30 means 30 turns of the motor for 1 turn of the wheel |
| | `efficiency` | 0 to 1 | Gearbox efficiency (0.7 means 70%) |
| | `rotor` | g·cm² | Inertia of the motor's rotor, before the gearbox |
| `battery` | `mass` | g | The whole pack |
| | `volts` | V | Pack voltage |
| `rotor` | `mass` | g | One motor with its propeller |
| | `thrust` | N | Thrust of one motor with its propeller at full throttle |
| | `lag` | s | Time constant: how late the thrust follows the command |
| `blower` | `lag` | s | Time constant of the blower speeding up or slowing down |
| | `reserve` | ratio | Top blower speed divided by the speed that just holds the ball |

Two limits of the simulator today:

- **Rotors:** `robots/drone.js` works out the hover throttle from the default parts, not from the parts you pick. A very different rotor may not be able to hover in the simulator.
- **Blowers:** `robots/levitator.js` never asks for more than 1.35 times the holding speed, so a `reserve` above 1.35 changes nothing.

## Example: add a stepper motor

The numbers below are made up to show the format. Do not send them as a pull request.

1. Open `parts/parts.js` and add one line inside `PARTS`, with the other motors:

   ```js
     "nema17-example": { kind: "motor", type: "stepper", name: "NEMA 17 stepper, example", mass: [350, "estimate"], torque: [0.4, "estimate"], rotor: [60, "estimate"], top: [45, "estimate"] },
   ```

   The key (`nema17-example`) must be new.

2. Run the quick checks (see above).
3. Open the page and choose the balancing robot. Your part is now in the **Motors** list. No other file needs a change.
4. Pick it, press **Train from zero**, and look at the exam bars.
5. Run `npm test`.

Step 3 and step 4 matter. The tests check that each pair has a positive value and a known source. They do **not** check units or missing fields, and they run the robots with their default parts only, so they never try your part.

## Add a robot

Read `CLAUDE.md` first. `core/` must not learn anything about your robot.

1. Copy `robots/levitator.js`, the shortest robot, and list the copy in `robots/index.js`.
2. Give it a new `id`. Write `make`, `reset`, `observe`, `step`, `failed`, `passed`, `reward` and `draw`.
   - Scale each sensor so that normal readings stay between -1 and 1. `observe` returns the scaled values. Use the same factor as the sensor's `scale`, because the exported code multiplies raw readings by it.
   - Positive must mean the same everywhere: if a push of +1 moves it right, positive x is right.
   - Names and labels need both `en` and `ro`. If you do not write Romanian, say so in the pull request and ask for help.
   - In `draw`, the page scales for a robot about 0.3 m tall. Check that yours fits.
3. Make a trained brain. The page cannot open a robot that has no brain yet. Save this as `make-brain.mjs` in the project folder, and put your robot's file name in the third import:

   ```js
   import { writeFileSync } from "node:fs";
   import { Net } from "./core/net.js";
   import { Trainer } from "./core/train.js";
   import robot from "./robots/your-robot.js";

   const picks = Object.fromEntries(Object.entries(robot.slots).map(([slot, s]) => [slot, s.default]));
   const hidden = [8];
   const trainer = new Trainer(robot, picks, new Net([robot.sensors.length, ...hidden, robot.outputs.length]));
   while (trainer.generation < 150) trainer.work(1000);
   const history = trainer.history
     .filter((h) => h === trainer.best || (h.generation < trainer.best.generation && h.generation % 10 === 0))
     .map((h) => ({ generation: h.generation, score: h.score, theta: Array.from(h.theta, (v) => +v.toFixed(4)) }));
   writeFileSync(`brains/${robot.id}.json`, JSON.stringify({ robot: robot.id, picks, hidden, history }));
   console.log("best score", trainer.best.score);
   ```

   Run `node make-brain.mjs`, then delete the script.
4. Add the robot's `id` to `PRESETS` in `ui/app.js`.
5. Run `npm test`. For every robot it checks that:
   - the robot follows the contract, and the same seed gives the same life;
   - within 40 generations of training, the best score beats the first one by more than 0.4;
   - the brain in `brains/<id>.json` passes at least 75 of 100 new robots, with a push of size `push.start`.
6. Open the page and watch it. A high score with odd behaviour means the reward is wrong.

## Pull requests

Keep one change per pull request. Say what you changed, how you know it is right, and what you ran.

One part, or one number with a real source, is big enough.

We will not accept:

- cosmetic-only changes (spacing, reformatting, renaming, rewording with no gain);
- AI output that you have not checked;
- `datasheet` or `measured` without the link or the method;
- claims about real hardware that you did not try yourself;
- new dependencies or a build step.

## Using AI

AI tools are welcome if:

- you say in the pull request that you used one, and for what;
- you ran the tests yourself;
- you can explain the change in your own words.

AI is not a source for a number. A value that an AI gave you is an `estimate`, unless you find it in a document you can link.

## License

The project is under Apache-2.0 (see `LICENSE`). Your contribution is under the same license.
