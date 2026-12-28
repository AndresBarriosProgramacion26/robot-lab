// A ball held up by air in a tube. The blower reacts late, which is what makes it hard.
const G = 9.81, TALL = 0.6;

export default {
  id: "levitator",
  name: { en: "Ball in a tube", ro: "Bila în tub" },
  about: { en: "A blower holds a ball at a mark that keeps moving. Air answers late.", ro: "O suflantă ține bila la un reper care se tot mută. Aerul răspunde cu întârziere." },
  slots: { blower: { label: { en: "Blower", ro: "Suflantă" }, default: "blower-slow" } },
  sensors: [
    { id: "error", label: { en: "Distance to mark", ro: "Distanța până la reper" }, unit: "m", scale: 4, note: "Height of the mark minus height of the ball: positive when the ball is below the mark." },
    { id: "speed", label: { en: "Ball speed", ro: "Viteza bilei" }, unit: "m/s", scale: 1, note: "Positive while the ball goes up." },
    { id: "air", label: { en: "Blower speed", ro: "Turația suflantei" }, unit: "", scale: 4, note: "0 = the speed that just holds the ball, 0.1 = 10% faster." },
  ],
  outputs: [{ id: "blow", label: { en: "Blower", ro: "Suflantă" }, note: "Speed to ask of the blower = holding speed * (1 + 0.35 * blow)." }],
  dt: 0.02, seconds: 8, push: { train: [0, 20], max: 60, step: 5, start: 20, vertical: true, unit: "m/s²" },

  make: ({ spec, vary, off, delay }) => ({ lag: spec("blower", "lag"), reserve: spec("blower", "reserve"), air: vary(9.5, 0.1), offset: off(0.06), noise: 0.004, delay: Math.min(delay, 2) }),
  reset: (r, rng) => ({ y: rng.between(0, 0.4), v: 0, fan: rng.between(0.8, 1.1), mark: rng.between(0.15, 0.45), next: rng.between(0.15, 0.45), t: 0 }),
  observe: (r, s, rng) => [(s.mark - s.y + rng.normal() * r.noise) * 4, s.v + rng.normal() * 0.02, (s.fan - 1) * 4],
  step(r, s, [u], push) {
    s.t += this.dt;
    if (s.t > this.seconds / 2) { s.t = -1e9; s.mark = s.next; }
    const want = Math.max(0, Math.min(r.reserve, 1 + 0.35 * u)), n = 4, dt = this.dt / n;
    for (let i = 0; i < n; i++) {
      s.fan += ((want - s.fan) * dt) / r.lag;
      // Speed of the air past the ball, as a share of the speed that carries it.
      const flow = s.fan * (1 + r.offset) - s.v / r.air;
      s.v += (G * (flow * Math.abs(flow) - 1) + push) * dt;
      s.y += s.v * dt;
      if (s.y < 0) { s.y = 0; s.v = Math.max(0, -0.2 * s.v); }
      if (s.y > TALL) { s.y = TALL; s.v = Math.min(0, -0.2 * s.v); }
    }
  },
  /** On the page the ball never stops, so the mark moves now and then. */
  live(s, rng) { if (s.t > 3.5 || s.t < 0) { s.t = 0; s.mark = rng.between(0.1, 0.5); s.next = s.mark; } },
  failed: () => false,
  passed: (r, s) => Math.abs(s.y - s.mark) < 0.05,
  reward: (r, s) => 1 - Math.min(1, Math.abs(s.y - s.mark) * 4),

  draw(c, r, s, view) {
    const h = Math.min(view.floor - view.top - 70, view.scale * TALL), k = h / TALL, X = view.x, base = view.floor - 56, w = 44;
    const y = base - s.y * k - 18, mark = base - s.mark * k - 18;
    c.fillStyle = view.paper; c.fillRect(X - w / 2, base - h - 40, w, h + 40);
    c.strokeStyle = view.blue; c.lineWidth = 2;
    for (let i = 0; i < 9; i++) { const p = base - ((i * 47 + (performance.now() * 0.12 * s.fan)) % (h + 30)), dx = ((i * 13) % 30) - 15; c.beginPath(); c.moveTo(X + dx, p); c.lineTo(X + dx, p - 12 * s.fan); c.stroke(); }
    c.strokeStyle = view.ink; c.lineWidth = 3; c.beginPath(); c.moveTo(X - w / 2, base - h - 40); c.lineTo(X - w / 2, base); c.moveTo(X + w / 2, base - h - 40); c.lineTo(X + w / 2, base); c.stroke();
    c.fillStyle = view.red; c.beginPath(); c.moveTo(X - w / 2 - 6, mark); c.lineTo(X - w / 2 - 24, mark - 10); c.lineTo(X - w / 2 - 24, mark + 10); c.fill();
    c.fillStyle = view.ink; c.beginPath(); c.arc(X, y, 18, 0, 7); c.fill(); c.fillRect(X - 46, base, 92, 50);
    c.save(); c.translate(X, base + 25); c.rotate(performance.now() * 0.02 * s.fan); c.fillStyle = view.paper; for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.fillRect(-3, 0, 6, 19); } c.restore();
    return { sensors: [[X + 18, y], [X + 18, y], [X + 40, base + 25]], outputs: [[X, base + 50]], push: [X, y] };
  },
};
