/** A fully connected network with tanh neurons. All weights live in one flat array, which is what training changes. */
export class Net {
  constructor(sizes) {
    this.sizes = sizes;
    this.at = [0];                                    // where each layer's neurons start in `out`
    for (const n of sizes) this.at.push(this.at.at(-1) + n);
    this.out = new Float64Array(this.at.at(-1));      // what every neuron says right now
    this.off = new Uint8Array(this.out.length);       // 1 = switched off
    this.length = 0;
    this.blocks = [];                                 // where each layer's weights start
    for (let l = 1; l < sizes.length; l++) { this.blocks.push(this.length); this.length += (sizes[l - 1] + 1) * sizes[l]; }
  }

  /** Weight from neuron i of layer l to neuron j of the next one. i = sizes[l] is the bias. */
  weight(theta, l, i, j) { return theta[this.blocks[l] + j * (this.sizes[l] + 1) + i]; }

  run(theta, input) {
    const { sizes, at, out, off } = this;
    for (let i = 0; i < sizes[0]; i++) out[i] = off[i] ? 0 : input[i];
    let w = 0;
    for (let l = 1; l < sizes.length; l++) {
      const from = at[l - 1], n = sizes[l - 1];
      for (let j = 0; j < sizes[l]; j++) {
        let sum = 0;
        for (let i = 0; i < n; i++) sum += theta[w++] * out[from + i];
        sum += theta[w++];
        const k = at[l] + j;
        out[k] = off[k] ? 0 : Math.tanh(sum);
      }
    }
    return out.subarray(at.at(-2));
  }

  /** First weights: random where neurons look at sensors, zero at the output, so an untrained robot does nothing. */
  start(rng) {
    const theta = new Float64Array(this.length);
    const last = this.blocks.at(-1);
    for (let i = 0; i < last; i++) theta[i] = rng.normal() * 0.5;
    return theta;
  }
}
