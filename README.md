# Robot Lab

Pick the parts, train a small neural network in seconds, and watch every neuron while it drives the robot.

Open it: double-click `porneste.bat`, or run `python -m http.server 8000` here and go to http://localhost:8000.

## What it does
- **Three robots:** a balancing robot, a drone and a ball held up by air. Each is one file in `robots/`.
- **Robots that differ:** each part says how sure its numbers are, and the simulator varies them by that much.
- **A look inside:** live neurons, what each one listens to, what happens when a sensor or neuron dies, and a map of the decisions.
- **Export:** C for a microcontroller, and Python.

## How far to trust it
Checked on 27 December 2026:

| Test of the balancing robot | Push of 6 N | 9 N | 12 N |
|---|---|---|---|
| Here, 200 robots, stepper motors, within 20 cm of the start after 20 s | 100% | 98.5% | 41% |
| Same brain in MuJoCo, 200 other robots, within 50 cm after 5 s | 100% | 98% | 52% |

Nothing has been tried on a real robot. Most part numbers are estimates. The physics is flat (side view only) and leaves out lost steps, flexible wheels, wiring and the time a real sensor filter needs. The drone and the ball were not compared with another simulator.
