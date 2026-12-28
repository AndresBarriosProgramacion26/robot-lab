// A drone seen from the side. It must stay at its mark. x right, z up, in metres.
const G = 9.81, REACH = 1.5;

export default {
  id: "drone",
  name: { en: "Drone", ro: "Dronă" },
  about: { en: "It has to tilt to move sideways, and it must not tip over doing it.", ro: "Ca să se miște lateral trebuie să se încline, fără să se răstoarne." },
  slots: { rotor: { label: { en: "Motors with propellers (4)", ro: "Motoare cu elice (4)" }, default: "2207-5in" }, battery: { label: { en: "Battery", ro: "Baterie" }, default: "lipo-4s-1500" } },
  sensors: [
    { id: "x", label: { en: "Sideways offset", ro: "Abatere laterală" }, unit: "m", scale: 1, limit: REACH, note: "Position of the drone minus the mark: positive when the drone is to the right of the mark." },
    { id: "z", label: { en: "Height offset", ro: "Abatere pe înălțime" }, unit: "m", scale: 1, limit: REACH, note: "Height of the drone minus the mark: positive when the drone is above the mark." },
    { id: "vx", label: { en: "Sideways speed", ro: "Viteză laterală" }, unit: "m/s", scale: 0.5, note: "Positive while the drone moves to the right." },
    { id: "vz", label: { en: "Climb speed", ro: "Viteză verticală" }, unit: "m/s", scale: 0.5, note: "Positive while the drone climbs." },
    { id: "tilt", label: { en: "Tilt", ro: "Înclinare" }, unit: "rad", scale: 2, note: "0 = level. Positive: leaning to the right (left side higher), which pushes the drone to the right." },
    { id: "spin", label: { en: "Tilt speed", ro: "Viteza înclinării" }, unit: "rad/s", scale: 0.2, note: "Positive while the drone is rotating to lean further right." },
  ],
  outputs: [
    { id: "lift", label: { en: "Lift", ro: "Ridică" }, note: "Base throttle = hover * (1 + 0.8 * lift), from 0 to 1, where hover is the throttle that just holds the drone." },
    { id: "roll", label: { en: "Tilt", ro: "Înclină" }, note: "1 = 12% of full throttle more on the left pair and less on the right, which tilts the drone to the right." },
  ],
  dt: 0.01, seconds: 6, push: { train: [2, 14], max: 24, step: 2, start: 12, unit: "N" },

  make({ spec, vary, off, part, delay }) {
    const mass = vary(0.26, 0.2) + spec("battery", "mass") / 1000 + 4 * spec("rotor", "mass") / 1000, arm = 0.11;
    // Thrust goes with the speed of the propeller squared. The voltages are taken as listed, so they change nothing else.
    const share = speed(part("battery").volts[0] / part("rotor").volts[0], part("rotor").drop[0]) ** 2;
    const thrust = spec("rotor", "thrust") * share * 2;               // two rotors on each side
    // Hover throttle of the picked parts as listed, without variation.
    const listed = 0.26 + part("battery").mass[0] / 1000 + (4 * part("rotor").mass[0]) / 1000;
    return { mass, arm, thrust, inertia: vary(mass * 0.0065, 0.25), lag: spec("rotor", "lag"), hover: Math.min(0.8, (listed * G) / (4 * part("rotor").thrust[0] * share)), uneven: off(0.04), delay: Math.min(delay, 2), noise: 0.01 };
  },
  reset: (r, rng) => ({ x: rng.between(-0.6, 0.6), z: rng.between(-0.5, 0.5), vx: 0, vz: 0, tilt: rng.between(-0.2, 0.2), spin: 0, left: r.hover, right: r.hover }),
  observe: (r, s, rng) => {
    const n = () => rng.normal() * r.noise;
    return [clip(s.x) + n(), clip(s.z) + n(), s.vx * 0.5 + n(), s.vz * 0.5 + n(), s.tilt * 2 + n(), s.spin * 0.2 + n()];
  },
  step(r, s, [lift, roll], push) {
    const base = r.hover * (1 + 0.8 * lift), d = 0.12 * roll, n = 4, dt = this.dt / n, k = dt / (r.lag + dt);
    const want = [clamp(base + d), clamp(base - d)];                  // positive tilt leans right
    for (let i = 0; i < n; i++) {
      s.left += (want[0] - s.left) * k; s.right += (want[1] - s.right) * k;
      const a = s.left * r.thrust * (1 + r.uneven), b = s.right * r.thrust * (1 - r.uneven), up = a + b;
      s.vx += ((up * Math.sin(s.tilt) + push - 0.15 * s.vx) / r.mass) * dt;
      s.vz += ((up * Math.cos(s.tilt) - 0.15 * s.vz) / r.mass - G) * dt;
      s.spin += (((a - b) * r.arm + push * 0.02) / r.inertia) * dt;
      s.x += s.vx * dt; s.z += s.vz * dt; s.tilt += s.spin * dt;
    }
  },
  failed: (r, s) => Math.abs(s.tilt) > 1.3 || Math.abs(s.x) > 3 || Math.abs(s.z) > 3,
  passed: (r, s) => Math.hypot(s.x, s.z) < 0.35,
  reward: (r, s) => 1 - 0.5 * Math.min(1, Math.hypot(s.x, s.z) / 1.5) - 0.2 * Math.min(1, Math.abs(s.tilt)) - 0.1 * Math.min(1, Math.abs(s.spin) / 8),

  draw(c, r, s, view) {
    const k = view.scale * 0.3, X = view.x + s.x * k, mid = view.top + (view.floor - view.top) * 0.5, Y = mid - s.z * k;
    c.strokeStyle = view.ink; c.lineWidth = 2;
    c.beginPath(); c.arc(view.x, mid, 13, 0, 7); c.moveTo(view.x - 20, mid); c.lineTo(view.x + 20, mid); c.moveTo(view.x, mid - 20); c.lineTo(view.x, mid + 20); c.stroke();
    c.save(); c.translate(X, Y); c.rotate(s.tilt);
    const a = 62;
    for (const [side, power] of [[-1, s.left], [1, s.right]]) {
      c.fillStyle = view.paper; c.globalAlpha = 0.85;
      c.beginPath(); c.moveTo(side * a - 22, -8); c.lineTo(side * a + 22, -8); c.lineTo(side * a, -8 + 26 + power * 90); c.fill();
      c.globalAlpha = 1; c.fillStyle = view.ink; c.fillRect(side * a - 28, -12, 56, 5); c.fillRect(side * a - 5, -10, 10, 14);
    }
    c.fillRect(-a, -1, 2 * a, 7); c.fillStyle = view.blue; c.fillRect(-20, -12, 40, 22); c.fillStyle = view.red; c.fillRect(-7, -17, 14, 6);
    c.restore();
    const at = (x, y) => [X + x * Math.cos(s.tilt) - y * Math.sin(s.tilt), Y + x * Math.sin(s.tilt) + y * Math.cos(s.tilt)];
    return { sensors: Array(6).fill(at(0, -14)), outputs: [at(-a, 0), at(a, 0)], push: [X, Y] };
  },
};
// Speed of a DC motor with a propeller at `v` times the voltage its thrust was given at, as a share of the speed there.
// Propeller torque goes with speed squared and current with torque, so v = (1 - f) r + f r^2, where f is the share of
// the voltage lost in the winding. This is the positive root, written so that v = 1 gives exactly 1.
const speed = (v, f) => (2 * v) / (1 - f + Math.sqrt((1 - f) ** 2 + 4 * f * v));
const clip = (v) => Math.max(-REACH, Math.min(REACH, v));
const clamp = (v) => Math.max(0, Math.min(1, v));
