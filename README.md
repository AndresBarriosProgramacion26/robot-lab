# Robot Lab

Pick the parts, train a small neural network in seconds, and watch every neuron while it drives the robot.

**[Try it in the browser](https://luciancristianghita.github.io/robot-lab/)**, with nothing to install.

[![The balancing robot wired to its neural network, with buttons to train it and push it](docs/robot-lab.png)](https://luciancristianghita.github.io/robot-lab/)

To run it on your computer, first download the project (**Code**, then **Download ZIP**, and unzip it) or clone it. On Windows, double-click `porneste.bat`, which needs Python 3. Elsewhere, run `python -m http.server 8000` (or `python3`) in the project folder and go to http://localhost:8000. Opening `index.html` directly does not work.

## What it does
- **Four robots:** a balancing robot, a drone, a ball held up by air and an arm with one joint. Each is one file in `robots/`.
- **Robots that differ:** each part says how sure its numbers are, and the simulator varies them by that much.
- **A look inside:** live neurons, what each one listens to, what happens when a sensor or neuron dies, and a map of the decisions.
- **Export:** C for a microcontroller, and Python.

## How far to trust it

| Test of the balancing robot | Push of 6 N | 9 N | 12 N |
|---|---|---|---|
| Here, 200 robots, stepper motors, within 20 cm of the start after 20 s. Checked on 28 December 2026 | 100% | 99% | 47.5% |
| Same brain in MuJoCo, 200 other robots, within 50 cm after 5 s. Checked on 27 December 2026 | 100% | 98% | 52% |

The MuJoCo row was measured before the corrections to the motor inertia, the wheel grip and the length of a push in this simulator, and it was not rerun.

With DC motors, 94.5% of 200 robots here pass with a push of 6 N, 14% with 9 N and none with 12 N.

The arm passes if it ends within 0.1 rad of the mark and never ran into an end stop. Of 200 arms here, 99% pass with a push of 6 N, 76% with 9 N and 35% with 12 N. Checked on 28 December 2026.

Nothing has been tried on a real robot. Most part numbers are estimates. The physics is flat (side view only) and leaves out lost steps, flexible wheels, gear backlash, wiring and the time a real sensor filter needs. The drone, the ball and the arm were not compared with another simulator.

## Contributing
New parts, new robots and bug fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

License: Apache-2.0, see [LICENSE](LICENSE).
