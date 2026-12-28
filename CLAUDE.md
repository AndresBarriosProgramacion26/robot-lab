# Robot Lab

Plain JavaScript modules, no build step and no dependencies. Run `npm test` (Node 22 or newer) after every change.

- `parts/parts.js`: the shelf. Every number is `[value, source]`. Never write `datasheet` or `measured` without having the document or the measurement; use `estimate`.
- `robots/<name>.js`: one file per robot, listed in `robots/index.js`. A robot owns its physics, sensors, reward and drawing.
- `core/`: network, training, exams, export. It knows nothing about any single robot.
- `ui/`: the page. All words are in `ui/words.js`, in English and Romanian.

## Adding a robot
1. Copy `robots/levitator.js`, the shortest one, and list the copy in `robots/index.js`.
2. Write `make`, `reset`, `observe`, `step`, `failed`, `passed`, `reward` and `draw`. Scale each sensor so that normal readings stay between -1 and 1.
3. Positive must mean the same everywhere: if a push of +1 moves it right, positive x is right.
4. `npm test` checks the contract, that the same seed gives the same life, and that the robot learns within 40 generations.
5. Add a trained brain in `brains/` and its name to `PRESETS` in `ui/app.js`.
6. Open the page and watch it. A high score with odd behaviour means the reward is wrong.
