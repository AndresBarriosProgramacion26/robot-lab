// Draws the robot, its wires and its network as one picture.
const RED = "#c9241b", BLUE = "#1746c7", INK = "#1a1814", PAPER = "#fff";
export const tint = (v) => (v >= 0 ? RED : BLUE);

export class Scene {
  constructor(canvas) { this.canvas = canvas; this.c = canvas.getContext("2d"); this.nodes = []; }

  size() {
    const { canvas } = this, w = canvas.clientWidth, h = canvas.clientHeight, d = devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    this.c.setTransform(d, 0, 0, d, 0, 0);
    return [w, h];
  }

  draw({ robot, life, net, theta, picked, lang, push }) {
    const { c } = this, [w, h] = this.size(), wide = w > 700;
    c.clearRect(0, 0, w, h);
    const view = wide ? { left: 0, right: w * 0.38, x: w * 0.18, top: 30, floor: h - 46 } : { left: 0, right: w, x: w * 0.5, top: 6, floor: 236 };
    Object.assign(view, { ink: INK, paper: PAPER, red: RED, blue: BLUE, scale: (view.floor - view.top) / (robot.id === "levitator" ? 0.75 : 0.31) });
    const area = wide ? { x0: w * 0.5, x1: w - 60, y0: 34, y1: h - 40 } : { x0: 30, x1: w - 34, y0: 300, y1: h - 24 };
    this.place(net, area);
    // Wires are drawn under the robot, so learn where they start from the last frame.
    if (this.ends && this.endsFor === robot.id + wide) this.wires(net, this.ends, wide, h);
    c.save();
    this.ends = robot.draw(c, life.body, life.state, view); this.endsFor = robot.id + wide;
    c.restore();
    if (push) this.arrow(this.ends.push, push, robot.push.vertical);
    this.links(net, theta);
    this.dots(net, robot, life, picked, lang, wide);
  }

  place(net, { x0, x1, y0, y1 }) {
    this.nodes = net.sizes.map((n, l) => Array.from({ length: n }, (_, i) => ({ l, i, k: net.at[l] + i, x: net.sizes.length === 1 ? x0 : x0 + ((x1 - x0) * l) / (net.sizes.length - 1), y: y0 + ((y1 - y0) * (i + 0.5)) / n, r: l === 0 || l === net.sizes.length - 1 ? 15 : Math.min(15, (y1 - y0) / n / 2.6) })));
  }

  wires(net, ends, wide, h) {
    const { c } = this;
    for (const n of this.nodes[0]) {
      const [x, y] = ends.sensors[n.i], v = net.out[n.k], bend = wide ? (n.x - x) * 0.5 : 0;
      c.strokeStyle = tint(v); c.globalAlpha = 0.25 + 0.75 * Math.min(1, Math.abs(v) * 1.5); c.lineWidth = 2;
      c.beginPath(); c.moveTo(x, y); if (wide) c.bezierCurveTo(x + bend, y, n.x - bend, n.y, n.x, n.y); else c.bezierCurveTo(x, y + 80, n.x, n.y - 90, n.x, n.y); c.stroke();
    }
    if (wide) for (const n of this.nodes.at(-1)) {
      const [x, y] = ends.outputs[n.i], v = net.out[n.k], low = h - 10 - n.i * 9;
      c.strokeStyle = tint(v); c.globalAlpha = 0.3 + 0.7 * Math.min(1, Math.abs(v) * 1.5); c.lineWidth = 4;
      c.beginPath(); c.moveTo(n.x, n.y); c.bezierCurveTo(n.x + 40, n.y, n.x + 40, low, n.x - 30, low); c.lineTo(x + 30, low); c.quadraticCurveTo(x, low, x, y); c.stroke();
    }
    c.globalAlpha = 1;
  }

  links(net, theta) {
    const { c } = this;
    for (let l = 0; l + 1 < this.nodes.length; l++) for (const a of this.nodes[l]) for (const b of this.nodes[l + 1]) {
      const weight = net.weight(theta, l, a.i, b.i), flow = net.off[b.k] ? 0 : weight * net.out[a.k];
      c.strokeStyle = Math.abs(flow) < 0.02 ? INK : tint(flow); c.globalAlpha = Math.min(1, 0.1 + Math.abs(flow) * 1.2); c.lineWidth = 0.7 + Math.min(7, Math.abs(flow) * 5);
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    c.globalAlpha = 1;
  }

  dots(net, robot, life, picked, lang, wide) {
    const { c } = this, last = this.nodes.length - 1;
    for (const n of this.nodes.flat()) {
      const v = net.out[n.k], off = net.off[n.k];
      c.fillStyle = PAPER; c.beginPath(); c.arc(n.x, n.y, n.r, 0, 7); c.fill();
      if (!off) { c.fillStyle = tint(v); c.beginPath(); c.arc(n.x, n.y, n.r * Math.sqrt(Math.min(1, Math.abs(v))), 0, 7); c.fill(); }
      c.strokeStyle = INK; c.lineWidth = n.k === picked ? 5 : 2; c.beginPath(); c.arc(n.x, n.y, n.r + (n.k === picked ? 3 : 0), 0, 7); c.stroke();
      if (off) { c.lineWidth = 3; c.beginPath(); c.moveTo(n.x - n.r, n.y - n.r); c.lineTo(n.x + n.r, n.y + n.r); c.moveTo(n.x + n.r, n.y - n.r); c.lineTo(n.x - n.r, n.y + n.r); c.stroke(); }
      if (n.l === 0 || n.l === last) {
        const facts = (n.l === 0 ? robot.sensors : robot.outputs)[n.i];
        c.font = `600 15px Barlow, sans-serif`; c.textAlign = n.l === last ? "right" : wide ? "center" : "left";
        const text = facts.label[lang], tx = n.l === last ? n.x + n.r + (wide ? 34 : 14) : wide ? n.x : n.x - n.r, ty = n.y - n.r - 9;
        c.lineWidth = 5; c.strokeStyle = this.ground; c.lineJoin = "round"; c.strokeText(text, tx, ty); c.fillStyle = INK; c.fillText(text, tx, ty);
      }
    }
  }

  arrow([x, y], push, vertical) {
    const { c } = this, d = Math.sign(push);
    c.save(); if (vertical) { c.translate(x, y); c.rotate(-Math.PI / 2); x = y = 0; }
    c.fillStyle = RED; c.beginPath(); c.moveTo(x - d * 26, y); c.lineTo(x - d * 56, y - 22); c.lineTo(x - d * 56, y - 9); c.lineTo(x - d * 100, y - 9); c.lineTo(x - d * 100, y + 9); c.lineTo(x - d * 56, y + 9); c.lineTo(x - d * 56, y + 22); c.fill(); c.restore();
  }

  hit(x, y) {
    let best = null, near = 26;
    for (const n of this.nodes.flat()) { const d = Math.hypot(n.x - x, n.y - y); if (d < near) { near = d; best = n; } }
    return best;
  }
}
