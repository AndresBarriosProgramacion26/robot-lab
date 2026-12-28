// Turns a trained brain into files other programs can run.
const num = (v) => Number(v).toFixed(6);
const NOTE = "Trained in simulation only. Test it on a stand, with a kill switch, before it drives a real robot.";

function layers(net, theta) {
  return net.sizes.slice(1).map((n, k) => ({ inputs: net.sizes[k], outputs: n, rows: Array.from({ length: n }, (_, j) => Array.from({ length: net.sizes[k] + 1 }, (_, i) => net.weight(theta, k, i, j))) }));
}

const words = (facts) => `${facts.label.en}${facts.unit ? `, ${facts.unit}` : ""}${facts.note ? `. ${facts.note}` : ""}`;

export function toC(robot, net, theta) {
  const parts = layers(net, theta), widest = Math.max(...net.sizes);
  // The same clipping the simulator does before the network sees a sensor.
  const clips = robot.sensors.map((s, i) => (s.limit ? `\n  a[${i}] = fmaxf(${num(-s.limit)}f, fminf(${num(s.limit)}f, x[${i}])) * scale[${i}];` : "")).join("");
  return `// ${robot.name.en}: a neural network from Robot Lab. ${NOTE}
#pragma once
#include <math.h>

// Fill x with raw sensor values, in this order:
${robot.sensors.map((s, i) => `//   x[${i}]  ${words(s)}`).join("\n")}
// After the call, y holds commands from -1 to 1:
${robot.outputs.map((o, i) => `//   y[${i}]  ${words(o)}`).join("\n")}
// Call it ${Math.round(1 / robot.dt)} times a second.
static inline void policy(const float x[${net.sizes[0]}], float y[${net.sizes.at(-1)}]) {
  static const float scale[${net.sizes[0]}] = {${robot.sensors.map((s) => `${num(s.scale)}f`).join(", ")}};
${parts.map((p, k) => `  static const float w${k}[${p.outputs}][${p.inputs + 1}] = {${p.rows.map((r) => `\n    {${r.map((v) => `${num(v)}f`).join(", ")}}`).join(",")}};`).join("\n")}
  float a[${widest}], b[${widest}];
  for (int i = 0; i < ${net.sizes[0]}; i++) a[i] = x[i] * scale[i];${clips}
${parts.map((p, k) => `  for (int j = 0; j < ${p.outputs}; j++) {
    float sum = w${k}[j][${p.inputs}];
    for (int i = 0; i < ${p.inputs}; i++) sum += w${k}[j][i] * a[i];
    b[j] = tanhf(sum);
  }
  for (int j = 0; j < ${p.outputs}; j++) a[j] = b[j];`).join("\n")}
  for (int j = 0; j < ${net.sizes.at(-1)}; j++) y[j] = a[j];
}
`;
}

const pyNet = (net, theta) => `LAYERS = [
${layers(net, theta).map((p) => `    [\n${p.rows.map((r) => `        [${r.map(num).join(", ")}],`).join("\n")}\n    ],`).join("\n")}
]


def network(values):
    """Every row of a layer is one neuron: its weights, then its bias."""
    for layer in LAYERS:
        values = [math.tanh(sum(w * v for w, v in zip(row, values)) + row[-1]) for row in layer]
    return values
`;

export function toPython(robot, net, theta) {
  return `"""${robot.name.en}: a neural network from Robot Lab.

${NOTE}
"""
import math

SCALE = [${robot.sensors.map((s) => num(s.scale)).join(", ")}]
LIMIT = [${robot.sensors.map((s) => (s.limit ? num(s.limit) : "math.inf")).join(", ")}]  # raw readings are clipped to this, as in the simulator
${pyNet(net, theta)}

def policy(${robot.sensors.map((s) => s.id).join(", ")}):
    """Takes raw sensor values and returns ${robot.outputs.map((o) => o.id).join(", ")}, each from -1 to 1. Call it ${Math.round(1 / robot.dt)} times a second.

${[...robot.sensors, ...robot.outputs].map((f) => `    ${f.id}: ${words(f)}`).join("\n")}
    """
    raw = [${robot.sensors.map((s) => s.id).join(", ")}]
    return network([max(-m, min(m, v)) * s for v, s, m in zip(raw, SCALE, LIMIT)])
`;
}
