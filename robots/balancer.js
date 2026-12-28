// A tower on two wheels. Side view: x forward in metres, lean in radians, positive forward.
const G = 9.81;

export default {
  id: "balancer",
  name: { en: "Balancing robot", ro: "Robot care se echilibrează" },
  about: { en: "Two wheels, one tower. It falls unless the wheels keep getting under it.", ro: "Două roți și un turn. Cade dacă roțile nu ajung mereu sub el." },
  slots: { motor: { label: { en: "Motors (2)", ro: "Motoare (2)" }, default: "nema17-42x34" }, battery: { label: { en: "Battery", ro: "Baterie" }, default: "3x-18650" } },
  sensors: [
    { id: "lean", label: { en: "Lean", ro: "Înclinare" }, unit: "rad", scale: 5 },
    { id: "lean_rate", label: { en: "Lean speed", ro: "Viteza înclinării" }, unit: "rad/s", scale: 0.5 },
    { id: "wheel_speed", label: { en: "Wheel speed", ro: "Viteza roților" }, unit: "rad/s", scale: 0.05 },
    { id: "travel", label: { en: "Distance from start", ro: "Distanța de la start" }, unit: "m", scale: 1 },
  ],
  outputs: [{ id: "drive", label: { en: "Wheels", ro: "Roți" } }],
  dt: 0.005, seconds: 5, examSeconds: 20, push: { train: [1, 6], max: 15, step: 1, start: 6, unit: "N" },

  make({ spec, vary, off, part, delay }) {
    const g = (grams) => grams / 1000, stepper = part("motor").type === "stepper";
    // [mass kg, height above the axle m, height of the part m, depth m]
    const pieces = [
      [vary(0.32, 0.25), 0.095 + off(0.005), 0.18, 0.06], [2 * g(spec("motor", "mass")), 0, 0.042, 0.042],
      [g(spec("battery", "mass")), 0.15 + off(0.005), 0.019, 0.058], [vary(0.075, 0.25), 0.07 + off(0.005), 0.05, 0.04],
    ];
    const mass = pieces.reduce((a, p) => a + p[0], 0), height = pieces.reduce((a, p) => a + p[0] * p[1], 0) / mass;
    const inertia = pieces.reduce((a, [m, z, h, d]) => a + m * ((z - height) ** 2 + (h * h + d * d) / 12), 0);
    const radius = 0.0325, wheels = 2 * vary(0.038, 0.25);
    const gear = stepper ? 1 : spec("motor", "gear");
    const body = { mass, height, inertia, radius, wheels, stepper, delay, grip: vary(0.9, 0.25), bias: off(0.02), angleNoise: vary(0.004, 0.25), gyroNoise: vary(0.01, 0.25) };
    body.wheelInertia = 0.5 * wheels * radius ** 2 + 2 * spec("motor", "rotor") * 1e-7 * gear ** 2;
    if (stepper) Object.assign(body, { torque: spec("motor", "torque"), top: spec("motor", "top") });
    else Object.assign(body, { gear, kt: 60 / (2 * Math.PI * spec("motor", "kv")), ohms: spec("motor", "ohms"), idle: spec("motor", "idle"), efficiency: spec("motor", "efficiency"), volts: spec("battery", "volts") });
    return body;
  },

  reset: (r, rng) => ({ x: 0, v: 0, lean: rng.between(-0.12, 0.12), rate: 0, turn: 0, wheel: 0, speed: 0 }),

  observe: (r, s, rng) => [
    (s.lean + r.bias + rng.normal() * r.angleNoise) * 5,
    (s.rate + rng.normal() * r.gyroNoise) * 0.5,
    (r.stepper ? s.speed : s.wheel) * 0.05,
    Math.max(-1, Math.min(1, s.turn * r.radius)),
  ],

  step(r, s, [u], push) {
    // A stepper follows a speed, so the network steers its acceleration. A DC motor gets a share of the battery voltage.
    if (r.stepper) s.speed = Math.max(-r.top, Math.min(r.top, s.speed + u * 400 * this.dt));
    const n = 5, dt = this.dt / n, total = r.mass + r.wheels;
    for (let i = 0; i < n; i++) {
      const relative = s.v / r.radius - s.rate;
      let torque;
      if (r.stepper) {
        const limit = r.torque * Math.max(0.15, 1 - Math.abs(s.speed) / (r.top * 1.4));
        torque = 2 * Math.max(-limit, Math.min(limit, 0.05 * (s.speed - relative)));
      } else {
        const amps = (u * r.volts - relative * r.gear * r.kt) / r.ohms;
        const useful = Math.sign(amps) * Math.max(0, Math.abs(amps) - r.idle);
        torque = 2 * useful * r.kt * r.gear * r.efficiency;
      }
      const slip = r.grip * total * G * r.radius;
      torque = Math.max(-slip, Math.min(slip, torque));
      const c = Math.cos(s.lean), k = r.mass * r.height * c;
      const a = total + r.wheelInertia / r.radius ** 2, d = r.inertia + r.mass * r.height ** 2;
      const f = torque / r.radius + push + r.mass * r.height * Math.sin(s.lean) * s.rate ** 2;
      const m = r.mass * G * r.height * Math.sin(s.lean) - torque + push * r.height * c;
      const det = a * d - k * k;
      s.v += ((d * f - k * m) / det) * dt;
      s.rate += ((a * m - k * f) / det) * dt;
      s.x += s.v * dt;
      s.lean += s.rate * dt;
      s.turn += (s.v / r.radius - s.rate) * dt;
    }
    s.wheel = s.v / r.radius - s.rate;
  },

  failed: (r, s) => Math.abs(s.lean) > 0.7,
  passed: (r, s) => Math.abs(s.x) < 0.2,
  reward: (r, s) => 1 - 0.3 * Math.min(Math.abs(s.x), 1) - 0.2 * Math.min(Math.abs(s.lean) * 5, 1) - 0.001 * Math.abs(s.wheel),

  /** Draws the robot. `p` maps metres to pixels; returns where the wires leave the robot. */
  draw(c, r, s, view) {
    const { scale, ink, paper } = view, X = view.x, Y = view.floor;
    c.strokeStyle = ink; c.lineWidth = 2;
    c.beginPath(); c.moveTo(view.left, Y); c.lineTo(view.right, Y); c.stroke();
    // Marks on the floor show that it moves.
    for (let m = -20; m <= 20; m++) {
      const px = X + (m * 0.1 - s.x) * scale;
      if (px > view.left && px < view.right) { c.beginPath(); c.moveTo(px, Y); c.lineTo(px, Y + (m === 0 ? 16 : 7)); c.lineWidth = m === 0 ? 4 : 1.5; c.stroke(); }
    }
    const R = r.radius * scale, axle = Y - R;
    c.save(); c.translate(X, axle); c.rotate(s.lean);
    const box = (y, w, h, fill) => { c.fillStyle = fill; c.fillRect(-w * scale / 2, -(y + h / 2) * scale, w * scale, h * scale); c.lineWidth = 2; c.strokeRect(-w * scale / 2, -(y + h / 2) * scale, w * scale, h * scale); };
    box(0.095, 0.06, 0.18, paper); box(0.15, 0.056, 0.03, ink); box(0.1, 0.04, 0.02, view.blue); box(0.05, 0.03, 0.014, view.red);
    c.restore();
    c.fillStyle = ink; c.beginPath(); c.arc(X, axle, R, 0, 7); c.fill();
    c.strokeStyle = paper; c.lineWidth = 3;
    const angle = s.x / r.radius;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(X, axle); c.lineTo(X + Math.cos(angle + i * 2.094) * R * 0.75, axle + Math.sin(angle + i * 2.094) * R * 0.75); c.stroke(); }
    const at = (h) => [X + Math.sin(s.lean) * h * scale, axle - Math.cos(s.lean) * h * scale];
    return { sensors: [at(0.05), at(0.05), [X + R * 0.6, axle], [X + R * 0.6, axle]], outputs: [[X, axle]], push: at(r.height) };
  },
};
