// Small WebGL 2 helpers, so the site needs no 3D library.

export type Rgba = [number, number, number, number];

export class Program {
  readonly handle: WebGLProgram;
  private places = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private gl: WebGL2RenderingContext,
    vertex: string,
    fragment: string,
  ) {
    const handle = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
      // Flagged now, freed with the program.
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "shader did not compile");
      }
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(handle) ?? "program did not link");
    }
    this.handle = handle;
  }

  use(): this {
    this.gl.useProgram(this.handle);
    return this;
  }

  /** The place of a uniform. WebGL ignores a null place, so unused uniforms are harmless. */
  at(name: string): WebGLUniformLocation | null {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.handle, name));
    return this.places.get(name)!;
  }
}

/** A buffer of floats laid out as consecutive attributes; `sizes` are floats per attribute. */
export function layout(
  gl: WebGL2RenderingContext,
  data: Float32Array | null,
  sizes: number[],
  { first = 0, perInstance = false, usage = gl.STATIC_DRAW as number } = {},
): WebGLBuffer {
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  if (data) gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  const stride = sizes.reduce((a, b) => a + b, 0) * 4;
  let offset = 0;
  sizes.forEach((size, i) => {
    gl.enableVertexAttribArray(first + i);
    gl.vertexAttribPointer(first + i, size, gl.FLOAT, false, stride, offset);
    if (perInstance) gl.vertexAttribDivisor(first + i, 1);
    offset += size * 4;
  });
  return buffer;
}

/** A turn about y, then x, then z, in radians, as a 3 by 3 matrix in WebGL's column order. */
export function turn(yaw: number, pitch = 0, roll = 0): number[] {
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  // Rz * Rx * Ry
  return [
    cz * cy - sz * sx * sy, sz * cy + cz * sx * sy, -cx * sy,
    -sz * cx, cz * cx, sx,
    cz * sy + sz * sx * cy, sz * sy - cz * sx * cy, cx * cy,
  ]; // prettier-ignore
}

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;
