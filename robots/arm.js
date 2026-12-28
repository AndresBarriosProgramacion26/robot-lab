// An arm on one joint, turned by a DC gear motor against gravity. Seen from the side.
// Angle in radians: 0 = arm level, pointing right; positive is up, so -pi/2 would hang straight down.
// A positive drive, speed or push (a force on the tip, straight up) all turn the arm up.
const G = 9.81, LENGTH = 0.25, STOP = 1.5, NEAR = 0.1;

export default {
  id: "arm",
  name: { en: "Robot arm", ro: "Braț robotic" },
  about: { en: "One joint holds a weight at a mark that keeps moving. Gravity never lets go.", ro: "O singură articulație ține o greutate la un reper care se tot mută. Gravitația nu o lasă deloc." },
  // Only DC motors: the arm models a gear motor, not a stepper.
  slots: { motor: { label: { en: "Gear motor", ro: "Motor cu reductor" }, default: "jgb37-520", type: "dc" }, battery: { label: { en: "Battery", ro: "Baterie" }, default: "3x-18650" } },
  sensors: [
    { id: "error", label: { en: "Distance to mark", ro: "Distanța până la reper" }, unit: "rad", scale: 2, note: "Angle of the mark minus angle of the arm: positive when the arm is below the mark." },
    { id: "angle", label: { en: "Arm angle", ro: "Unghiul brațului" }, unit: "rad", scale: 0.7, note: "0 = the arm is level. Positive is up: -1.5708 would be hanging straight down." },
    { id: "speed", label: { en: "Arm speed", ro: "Viteza brațului" }, unit: "rad/s", scale: 0.2, note: "Positive while the arm turns up." },
  ],
  outputs: [{ id: "drive", label: { en: "Motor", ro: "Motor" }, note: "Share of the battery voltage on the motor. Positive turns the arm up." }],
  dt: 0.01, seconds: 8, push: { train: [1, 6], max: 18, step: 1, start: 6, vertical: true, unit: "N" },

  make({ spec, vary, off, delay }) {
    const beam = vary(0.04, 0.25), load = vary(0.07, 0.25), gear = spec("motor", "gear");
    return {
      length: LENGTH,
      // About the joint: an even beam, the weight at its end, and the motor's rotor seen through the gears.
      inertia: (beam / 3 + load) * LENGTH ** 2 + spec("motor", "rotor") * 1e-7 * gear ** 2,
      moment: (beam / 2 + load) * LENGTH,             // gravity torque with the arm level, divided by G
      gear, kt: 60 / (2 * Math.PI * spec("motor", "kv")), ohms: spec("motor", "ohms"), idle: spec("motor", "idle"), efficiency: spec("motor", "efficiency"),
      volts: spec("battery", "volts"), bias: off(0.01), noise: 0.005, delay: Math.min(delay, 2),
    };
  },
  reset: (r, rng) => ({ angle: rng.between(-1, 0.5), speed: 0, mark: rng.between(-0.4, 1), next: rng.between(-0.4, 1), t: 0, hit: false }),
  observe: (r, s, rng) => {
    const angle = s.angle + r.bias + rng.normal() * r.noise;
    return [(s.mark - angle) * 2, angle * 0.7, (s.speed + rng.normal() * 0.05) * 0.2];
  },

  step(r, s, [u], push) {
    s.t += this.dt;
    if (s.t > this.seconds / 2) { s.t = -1e9; s.mark = s.next; }
    const n = 5, dt = this.dt / n;
    for (let i = 0; i < n; i++) {
      // Torque of the winding on the motor shaft (back-EMF included), and of gravity and the push on the joint.
      const winding = (r.kt * (u * r.volts - s.speed * r.gear * r.kt)) / r.ohms;
      const load = (push * r.length - r.moment * G) * Math.cos(s.angle);
      // All the torque on the joint while it turns in direction `way` (1 up, -1 down). The motor's own friction
      // (idle current) is against that direction. The gearbox loses power whichever way it flows.
      const torque = (way) => {
        const shaft = winding - way * r.kt * r.idle;
        return shaft * r.gear * (shaft * way >= 0 ? r.efficiency : 1 / r.efficiency) + load;
      };
      // At rest it starts only in a direction where the torque beats the friction. Otherwise it stays.
      const way = Math.sign(s.speed) || (torque(1) > 0 ? 1 : torque(-1) < 0 ? -1 : 0);
      if (way) {
        const next = s.speed + (torque(way) / r.inertia) * dt;
        s.speed = next * way > 0 ? next : 0;          // friction stops it; it cannot turn it back
      }
      s.angle += s.speed * dt;
      if (Math.abs(s.angle) > STOP) { s.angle = STOP * Math.sign(s.angle); s.speed = 0; s.hit = true; }
    }
  },

  /** On the page the arm never stops, so the mark moves now and then. */
  live(s, rng) { if (s.t > 3.5 || s.t < 0) { s.t = 0; s.mark = rng.between(-0.4, 1); s.next = s.mark; } },
  failed: () => false,
  // Passing: on the mark at the end, without ever having run into an end stop.
  passed: (r, s) => !s.hit && Math.abs(s.mark - s.angle) < NEAR,
  reward: (r, s) => 1 - Math.min(1, Math.abs(s.mark - s.angle) * 1.5) - 0.05 * Math.min(1, Math.abs(s.speed) / 5),

  draw(c, r, s, view) {
    const len = Math.min((view.floor - view.top) * 0.42, (view.right - view.left) * 0.6);
    const X = view.x - len * 0.45, Y = (view.top + view.floor) / 2;
    const at = (angle, d) => [X + Math.cos(angle) * d, Y - Math.sin(angle) * d];
    const line = (from, to, width, color) => { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(...from); c.lineTo(...to); c.stroke(); };
    line([view.left, view.floor], [view.right, view.floor], 2, view.ink);
    line([X, Y], [X, view.floor], 14, view.ink);
    for (const stop of [-STOP, STOP]) line(at(stop, len + 4), at(stop, len + 18), 6, view.ink);
    // The mark.
    c.save(); c.translate(X, Y); c.rotate(-s.mark);
    c.setLineDash([6, 7]); line([0, 0], [len, 0], 2, view.red); c.setLineDash([]);
    c.fillStyle = view.red; c.beginPath(); c.moveTo(len + 18, 0); c.lineTo(len + 36, -10); c.lineTo(len + 36, 10); c.fill();
    c.restore();
    const tip = at(s.angle, len);
    line([X, Y], tip, 16, view.ink); line([X, Y], tip, 10, view.blue);
    c.fillStyle = view.ink;
    for (const [x, y, size] of [[...tip, 15], [X, Y, 20]]) { c.beginPath(); c.arc(x, y, size, 0, 7); c.fill(); }
    line([X, Y], at(s.angle, 14), 3, view.paper);
    return { sensors: [tip, at(s.angle, len / 2), [X, Y]], outputs: [[X, Y]], push: tip };
  },
};
