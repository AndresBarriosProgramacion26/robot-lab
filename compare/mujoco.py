"""The stored balancer brain on a robot made of rigid bodies in MuJoCo, next to this project's own simulator.

    pip install mujoco numpy          (and Node 22 or newer)
    python compare/mujoco.py          model checks, then 200 robots at 6, 9 and 12 N

MuJoCo does all the dynamics. From the project come only the numbers of each robot (compare/bodies.mjs), the brain,
the sensors and the motor: a stepper is a speed servo on each wheel joint with a torque limit.
Written by AI (Claude).
"""
import argparse, json, math, subprocess, sys
from multiprocessing import Pool
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path = [p for p in sys.path if Path(p or ".").resolve() != HERE]   # or `import mujoco` would find this file
import mujoco
import numpy as np

# Choices the project does not have. A stiff contact (hard wheels on a hard floor), friction that hardly creeps.
TIMESTEP = 0.001          # the same as the project's inner step
IMPRATIO = 10             # MuJoCo: how much stiffer friction is than the normal direction; reduces creep
TRACK = 0.16              # distance between the wheels, m; no effect on straight motion
G = 9.81


def model(b, timestep=TIMESTEP, impratio=IMPRATIO):
    """A free chassis and two wheels, built from one robot's numbers. x forward, y along the axle, z up."""
    R, m = b["radius"], b["wheels"] / 2
    spin = 0.5 * m * R**2 + b["rotors"] / 2     # a direct-drive rotor is bolted to its wheel and turns with it
    I = b["inertia"]                            # pitch; roll and yaw do not matter in straight motion
    wheel = lambda name, y: f"""
      <body name="{name}" pos="0 {y} 0">
        <joint name="{name}" type="hinge" axis="0 1 0"/>
        <inertial pos="0 0 0" mass="{m}" diaginertia="{spin} {spin} {spin}"/>
        <geom type="cylinder" size="{R} 0.01" euler="90 0 0" friction="{b['grip']}" condim="3"/>
      </body>"""
    xml = f"""
    <mujoco>
      <option timestep="{timestep}" gravity="0 0 -{G}" integrator="implicitfast" cone="elliptic" impratio="{impratio}"/>
      <default><geom solref="{2 * timestep} 1"/></default>
      <worldbody>
        <geom type="plane" size="0 0 1" friction="{b['grip']}" condim="3"/>
        <body name="chassis" pos="0 0 {R}">
          <freejoint/>
          <inertial pos="0 0 {b['height']}" mass="{b['mass']}" diaginertia="{I} {I} {I / 2}"/>
          {wheel("left", TRACK / 2)}{wheel("right", -TRACK / 2)}
        </body>
      </worldbody>
      <actuator>
        <velocity joint="left" kv="0.05" forcelimited="true" forcerange="-1 1"/>
        <velocity joint="right" kv="0.05" forcelimited="true" forcerange="-1 1"/>
      </actuator>
    </mujoco>"""
    return mujoco.MjModel.from_xml_string(xml)


def place(m, lean):
    """Standing on the floor at x = 0, leaning forward by `lean`, at rest."""
    d = mujoco.MjData(m)
    d.qpos[3:7] = math.cos(lean / 2), 0, math.sin(lean / 2), 0
    mujoco.mj_forward(m, d)
    return d


def lean_of(d):
    w, x, y, z = d.qpos[3:7].tolist()
    return math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y))


def layers(sizes, theta):
    """The project's weights as one list per layer of (weights, bias) for every neuron."""
    out, at = [], 0
    for n, k in zip(sizes, sizes[1:]):
        out.append([(theta[at + j * (n + 1):at + j * (n + 1) + n], theta[at + j * (n + 1) + n]) for j in range(k)])
        at += k * (n + 1)
    return out


def think(net, x):
    """The project's network: fully connected, tanh. Plain Python is faster than numpy at this size."""
    for layer in net:
        x = [math.tanh(sum(map(float.__mul__, w, x)) + bias) for w, bias in layer]
    return x


def motors(m, d, b, speed, u, dt):
    """What the stepper driver does once per control step: ramp the commanded speed, set the torque it can give."""
    speed = max(-b["top"], min(b["top"], speed + u * 400 * dt))
    limit = b["torque"] * max(0.15, 1 - abs(speed) / (b["top"] * 1.4))
    m.actuator_forcerange[:] = -limit, limit
    d.ctrl[:] = speed
    return speed


def life(job):
    """One robot, one push. Returns passed, fell, final x, and how far it strayed sideways."""
    brain, robot, push = job
    b, dt, noise = robot["body"], brain["dt"], robot["noise"]
    net, scale = layers(brain["sizes"], brain["theta"]), brain["scale"]
    m = model(b, brain["timestep"], brain["impratio"])
    d, n = place(m, robot["lean"]), round(dt / m.opt.timestep)
    chassis = m.body("chassis").id
    queue = [0.0] * b["delay"]
    time, speed, push_at, until = 0.0, 0.0, robot["pushAt"], -1.0
    for i in range(round(brain["seconds"] / dt)):
        if push_at is not None and time >= push_at:           # 0.1 s, exactly as in core/sim.js
            until, push_at = time + 0.1 - dt / 2, None
        turn = float(d.qpos[7] + d.qpos[8]) / 2                   # wheel angle relative to the body, as an encoder sees it
        seen = [
            (lean_of(d) + b["bias"] + noise[2 * i] * b["angleNoise"]) * scale[0],
            (float(d.qvel[4]) + noise[2 * i + 1] * b["gyroNoise"]) * scale[1],
            speed * scale[2],
            max(-1.0, min(1.0, turn * b["radius"])) * scale[3],
        ]
        queue.append(think(net, seen)[0])
        speed = motors(m, d, b, speed, queue.pop(0), dt)
        d.xfrc_applied[chassis, 0] = push * robot["sign"] if time < until else 0.0   # at the body's centre of mass
        mujoco.mj_step(m, d, nstep=n)
        time += dt
        if abs(lean_of(d)) > 0.7:
            return False, True, d.qpos[0], abs(d.qpos[1])
    return abs(d.qpos[0]) < 0.2, False, d.qpos[0], abs(d.qpos[1])


def checks(data):
    """Is the model what it says it is? All on the robot exactly as listed."""
    listed = data["listed"]
    b, dt = listed["body"], data["dt"]
    R, M, h, I = b["radius"], b["mass"], b["height"], b["inertia"]
    m = model(b)
    print("Model checks (robot exactly as listed)")
    print(f"  mass: MuJoCo {sum(m.body_mass):.4f} kg, project {M + b['wheels']:.4f} kg")
    got = think(layers(data["sizes"], data["theta"]), data["sample"]["in"])[0]
    print(f"  brain: Python differs from JavaScript by {abs(got - data['sample']['out'][0]):.1e}")

    # Free fall, motors off, wheels free to roll. Theory: the textbook cart and pendulum, rolling without slip.
    A = M + b["wheels"] + (0.5 * b["wheels"] * R**2 + b["rotors"]) / R**2
    D = I + M * h * h

    def slope(y):
        lean, rate = y
        k = M * h * math.cos(lean)
        swing, moment = M * h * math.sin(lean) * rate**2, M * G * h * math.sin(lean)
        return np.array([rate, (A * moment - k * swing) / (A * D - k * k)])

    y, t, e = np.array([0.1, 0.0]), 0.0, 1e-4
    while y[0] < 0.7:
        k1 = slope(y); k2 = slope(y + e / 2 * k1); k3 = slope(y + e / 2 * k2); k4 = slope(y + e * k3)
        y, t = y + e / 6 * (k1 + 2 * k2 + 2 * k3 + k4), t + e
    free = model(b)
    free.actuator_forcerange[:] = -1e-12, 1e-12
    d, slip = place(free, 0.1), 0.0
    while lean_of(d) < 0.7:
        mujoco.mj_step(free, d)
        slip = max(slip, abs(d.qvel[0] - (d.qvel[4] + d.qvel[6]) * R))   # axle speed less wheel spin times radius
    print(f"  free fall 0.1 to 0.7 rad: MuJoCo {d.time:.3f} s, {d.qvel[4]:.3f} rad/s; theory {t:.3f} s, {y[1]:.3f} rad/s")
    print(f"  rolling in that fall: largest slip {slip:.4f} m/s, axle reaches {abs(d.qvel[0]):.3f} m/s")

    d, speed = place(m, 0.0), 0.0
    print(f"  drive {listed['drive']} from upright at rest        MuJoCo / project")
    for i, p in enumerate(listed["trace"]):
        speed = motors(m, d, b, speed, listed["drive"], dt)
        mujoco.mj_step(m, d, nstep=round(dt / m.opt.timestep))
        if i in (0, 4, 9):
            print(f"    after {i + 1:2d} steps: v {d.qvel[0]:.4f} / {p['v']:.4f} m/s, lean speed {d.qvel[4]:.4f} / {p['rate']:.4f} rad/s")


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--robots", type=int, default=200)
    args.add_argument("--pushes", default="6,9,12")
    args.add_argument("--timestep", type=float, default=TIMESTEP, help="MuJoCo step, s (0.005 must divide by it)")
    args.add_argument("--impratio", type=float, default=IMPRATIO)
    args.add_argument("--workers", type=int, default=4, help="processes running robots at once")
    a = args.parse_args()
    data = json.loads(subprocess.check_output(["node", str(HERE / "bodies.mjs"), str(a.robots), a.pushes]))
    checks(data)
    brain = {k: data[k] for k in ("sizes", "theta", "scale", "dt", "seconds")} | {"timestep": a.timestep, "impratio": a.impratio}
    print(f"\n{a.robots} robots, within 20 cm of the start after {data['seconds']} s (MuJoCo step {a.timestep} s, impratio {a.impratio:g})")
    print("  push   MuJoCo (fell)    project    same verdict")
    with Pool(a.workers) as pool:
        for k, push in enumerate(data["pushes"]):
            got = pool.map(life, [(brain, r, push) for r in data["robots"]])
            own = [r["passed"][k] for r in data["robots"]]
            share = lambda flags: 100 * sum(flags) / len(flags)
            print(f"  {push:>3g} N  {share([g[0] for g in got]):5.1f}% ({sum(g[1] for g in got):3d})    "
                  f"{share(own):5.1f}%    {share([g[0] == o for g, o in zip(got, own)]):5.1f}%"
                  f"    (largest sideways drift {max(g[3] for g in got) * 1000:.1f} mm)")


if __name__ == "__main__":
    main()
