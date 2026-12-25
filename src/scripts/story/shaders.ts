// The drawing programs. Table Mountain is drawn the way the home page draws it:
// flat colours, and shading made of dots (bigger dots, darker ground).
// Distances are kilometres: x runs east, y up, z south.
const camera = `
uniform vec3 uEye;
uniform mat3 uView;
uniform vec4 uLens;      // focal length, width, height, dpr (pixels)
uniform vec2 uCentre;
const float NEAR = 0.6;
const float FAR = 60.0;
vec3 toView(vec3 p) { return (p - uEye) * uView; }
vec4 toClip(vec3 v) {
  float w = max(v.z, NEAR);
  vec2 px = uCentre + uLens.x * v.xy / w;
  float depth = (FAR + NEAR - 2.0 * FAR * NEAR / w) / (FAR - NEAR);
  return vec4((px / uLens.yz * 2.0 - 1.0) * w, depth * w, w);
}`;

// Words sit in front of the scene. Dots fade out behind them.
const open = `
uniform vec3 uWords;     // right edge and bottom edge of the words, and top edge of any words at the foot (pixels from the bottom left)
float open(vec2 px) {
  float soft = 30.0 * uLens.w;
  float head = max(1.0 - smoothstep(uWords.y - soft, uWords.y + soft * 0.4, px.y), smoothstep(uWords.x, uWords.x + soft * 2.0, px.x));
  return head * smoothstep(uWords.z - soft * 0.3, uWords.z + soft, px.y);
}`;

const ground = `
uniform highp sampler2D uMap;
uniform vec4 uArea;      // columns, rows, km between points, km at full red
uniform float uGrow;
uniform float uTime;
vec3 readMap(ivec2 cell) { return texelFetch(uMap, clamp(cell, ivec2(0), ivec2(uArea.xy) - 1), 0).rgb; }
float grown(vec2 p) {
  float t = clamp(uGrow * 1.8 - length(p - vec2(-0.3, 1.2)) * 0.12, 0.0, 1.0);
  return 1.0 - pow(1.0 - t, 3.0);
}`;

export const landVertex = `#version 300 es
precision highp float;
${camera}
${ground}
layout(location = 0) in vec2 aCell;
uniform vec3 uNudge;
out float vHeight;
void main() {
  vec2 p = (aCell - (uArea.xy - 1.0) * 0.5) * uArea.z;
  float h = readMap(ivec2(aCell)).r * uArea.w * grown(p);
  vHeight = h;
  vec3 v = toView(vec3(p.x, h, p.y));
  vec4 clip = toClip(v);
  if (uNudge.z > 0.0) {
    float z = toClip(vec3(v.xy, v.z + uNudge.z)).z / (v.z + uNudge.z);
    clip.xy += uNudge.xy * 2.0 / uLens.yz * clip.w;
    clip.z = z * clip.w;
  }
  gl_Position = clip;
}`;

export const landFragment = `#version 300 es
precision highp float;
uniform vec4 uLens;
${open}
uniform vec4 uColour;
uniform float uFadeLow;
in float vHeight;
out vec4 colour;
void main() {
  float a = uColour.a * (uFadeLow > 0.0 ? smoothstep(0.1, uFadeLow, vHeight) * open(gl_FragCoord.xy) : 1.0);
  colour = vec4(uColour.rgb * a, a);
}`;

export const dotVertex = `#version 300 es
precision highp float;
${camera}
${open}
${ground}
uniform ivec4 uGrid;
uniform vec3 uLight;
uniform float uNight;
uniform float uLamps;    // how much of the city is lit
uniform float uStride;
uniform int uExtra;
out vec4 vTint;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  ivec2 cell = (ivec2(gl_VertexID % uGrid.x, gl_VertexID / uGrid.x) * int(uStride)) + uGrid.zw;
  vec2 p = (vec2(cell) - (uArea.xy - 1.0) * 0.5) * uArea.z;
  vec3 m = readMap(cell);
  bool inside = all(greaterThanEqual(cell, ivec2(0))) && all(lessThan(cell, ivec2(uArea.xy)));
  bool sea = m.r == 0.0 || (!inside && (p.y < -3.0 || p.x < -4.0));
  float up = grown(p);
  float h = sea ? 0.0 : m.r * uArea.w * up;
  if (uExtra == 1) {
    float hx = readMap(cell + ivec2(1, 0)).r * uArea.w * up - h;
    float hz = readMap(cell + ivec2(0, 1)).r * uArea.w * up - h;
    bool alongX = abs(hx) > abs(hz);
    float rise = alongX ? hx : hz;
    float pieces = min(floor(abs(rise) / uArea.z + 0.4), 6.0);
    float k = float(gl_InstanceID + 1);
    if (sea || k >= pieces) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vTint = vec4(0.0); return; }
    h += rise * k / pieces;
    p += (alongX ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * uArea.z * k / pieces;
  }
  vec2 slope = sea ? vec2(0.0) : (m.gb * 255.0 - 128.0) / 64.0 * uArea.w / 1.1 * up;
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 v = toView(vec3(p.x, h, p.y));
  float spacing = uLens.x * uArea.z * uStride / max(v.z, 1.0);
  vec3 toEye = normalize(uEye - vec3(p.x, h, p.y));
  float facing = clamp(dot(normal, toEye), 0.0, 1.0);
  float lit = clamp(dot(normal, uLight) * 0.5 + 0.5, 0.0, 1.0);
  float tone = mix(1.0 - lit, lit, uNight);
  float size = mix(mix(0.1, 0.4, smoothstep(0.2, 0.8, tone)), mix(0.05, 0.4, smoothstep(0.35, 0.95, tone)), uNight);
  size *= mix(0.42, 1.0, smoothstep(0.0, 0.45, facing));
  if (((cell.x + cell.y) / int(uStride)) % 2 != 0 && normal.y > 0.985) size = 0.0;
  vTint = vec4(0.0, 0.0, 1.0, 0.0);
  if (sea) {
    float swell = sin(p.x * 2.1 + p.y * 3.4 - uTime * 0.9) + sin(p.x * -1.3 + p.y * 5.2 - uTime * 1.3);
    size = (((cell.x + cell.y) / int(uStride)) % 2 != 0) ? 0.0 : 0.13 + 0.075 * swell;
    h += 0.006 * swell;
  } else if (h < 0.16 * uArea.w && normal.y > 0.9 && uLamps > 0.0) {
    float r = hash(vec2(cell));
    size *= 1.0 - 0.6 * uNight;
    if (r > 0.86) {
      float flicker = 0.75 + 0.25 * sin(uTime * (1.0 + floor(r * 20.0) * 0.1) + r * 90.0);
      size = mix(size, 0.38 * flicker, uLamps);
      vTint.x = r > 0.93 ? uLamps : 0.0;
      vTint.y = r > 0.93 ? 0.0 : uLamps;
    }
  }
  size *= 1.0 - smoothstep(6.2, 9.5, length((p - vec2(0.0, 0.2)) * vec2(0.86, 1.0)));
  v = toView(vec3(p.x, h, p.y));
  float radius = max(size, 0.0) * spacing;
  float floorPx = 0.45 * uLens.w;
  vTint.z = clamp(radius / floorPx, 0.0, 1.0) * open(uCentre + uLens.x * v.xy / max(v.z, NEAR));
  radius = max(radius, floorPx);
  vTint.w = radius;
  float nearer = 0.05 + 0.15 * max(vTint.x, vTint.y);
  gl_Position = toClip(vec3(v.xy * (1.0 - nearer / v.z), v.z - nearer));
  if (size <= 0.005 || v.z < NEAR) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = radius * 2.0 + 2.0;
}`;

export const dotFragment = `#version 300 es
precision mediump float;
uniform vec3 uDot;
uniform vec3 uWarm;
uniform vec3 uPale;
in vec4 vTint;
out vec4 colour;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vTint.w * 2.0 + 2.0);
  float a = clamp(vTint.w - d + 0.5, 0.0, 1.0) * vTint.z;
  if (a < 0.02) discard;
  vec3 c = mix(mix(uDot, uWarm, vTint.x), uPale, vTint.y);
  colour = vec4(c * a, a);
}`;

// Stars, sparks, steam and fireworks: loose dots, each with its own colour.
export const sparkVertex = `#version 300 es
precision highp float;
${camera}
${open}
layout(location = 0) in vec4 aSpot;     // place, radius in pixels
layout(location = 1) in vec4 aColour;
uniform float uTwinkle;
uniform float uTime;
uniform float uMask;
out vec4 vColour;
out float vRadius;
void main() {
  vec3 v = toView(aSpot.xyz);
  vRadius = aSpot.w * uLens.w;
  vColour = aColour;
  vColour.a *= mix(1.0, 0.6 + 0.4 * sin(uTime * (0.8 + fract(aSpot.x * 7.7)) + aSpot.x * 40.0), uTwinkle);
  vColour.a *= mix(1.0, open(uCentre + uLens.x * v.xy / max(v.z, NEAR)), uMask);
  gl_Position = v.z < NEAR ? vec4(2.0, 2.0, 2.0, 1.0) : toClip(v);
  gl_PointSize = vRadius * 2.0 + 2.0;
}`;

export const sparkFragment = `#version 300 es
precision mediump float;
in vec4 vColour;
in float vRadius;
out vec4 colour;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vRadius * 2.0 + 2.0);
  float a = clamp(vRadius - d + 0.5, 0.0, 1.0) * vColour.a;
  if (a < 0.02) discard;
  colour = vec4(vColour.rgb * a, a);
}`;

export const discVertex = `#version 300 es
precision highp float;
${camera}
uniform vec4 uDisc;
uniform float uReach;
out vec2 vAt;
out vec2 vPx;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 v = toView(uDisc.xyz);
  vec4 clip = toClip(v);
  float r = uDisc.w * uLens.x / v.z;
  vAt = corner * uReach;
  vPx = corner * uReach * r;
  clip.xy += vPx * 2.0 / uLens.yz * clip.w;
  gl_Position = v.z < NEAR ? vec4(2.0) : clip;
}`;

export const discFragment = `#version 300 es
precision highp float;
uniform vec4 uLens;
${open}
uniform vec4 uColour;
uniform float uMoon;
uniform float uPitch;
uniform float uPulse;
in vec2 vAt;
in vec2 vPx;
out vec4 colour;
void main() {
  float r = length(vAt);
  float edge = fwidth(r);
  float a = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);
  if (uMoon > 0.5) {
    float bite = length(vAt - vec2(0.45, 0.33)) - 0.88;
    a *= smoothstep(-edge, edge, bite);
  } else {
    vec2 cell = vec2(floor(vPx / uPitch) + 0.5) * uPitch;
    float reach = length(cell) / max(length(vPx), 0.001) * r;
    float size = uPitch * 0.34 * (1.0 - smoothstep(1.0, 2.1 * uPulse, reach));
    float d = length(vPx - cell);
    a = max(a, clamp(size - d + 0.5, 0.0, 1.0) * step(0.4, size));
  }
  a *= uColour.a * open(gl_FragCoord.xy);
  if (a < 0.01) discard;
  colour = vec4(uColour.rgb * a, a);
}`;

// Small cubes: Clawd and the things he carries, standing in the world.
export const cubeVertex = `#version 300 es
precision highp float;
${camera}
layout(location = 0) in vec3 aCorner;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aCube;    // place in the model, and which leg it is (0 for none)
layout(location = 3) in vec3 aColour;
uniform vec3 uPlace;
uniform mat3 uTurn;
uniform vec3 uScale;
uniform float uGrowBy;
uniform float uBack;
uniform float uStep;
flat out vec3 vColour;
flat out float vShade;
void main() {
  vec3 p = aCube.xyz + aCorner * (1.0 + uGrowBy);
  int code = int(aCube.w + 0.5);
  int leg = code & 7;
  int side = aNormal.x != 0.0 ? (aNormal.x > 0.0 ? 1 : 0) : aNormal.y != 0.0 ? (aNormal.y > 0.0 ? 3 : 2) : (aNormal.z > 0.0 ? 5 : 4);
  vColour = aColour;
// A side that touches the next cube is never seen, so it is folded away.
  if (((code >> 3) & (1 << side)) != 0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vShade = 1.0; return; }
  if (leg > 0) {
    float s = uStep + float(leg) * 3.14159;
    p.z += sin(s) * 1.4 * step(0.001, abs(uStep));
  }
  vec3 v = toView(uPlace + uTurn * (p * uScale));
// Pushed back without moving on the picture, so the white edge shows evenly all round.
  v.xy *= (v.z + uBack) / v.z;
  v.z += uBack;
  gl_Position = toClip(v);
  vec3 n = uTurn * aNormal;
  vec3 seen = n * uView;
  vShade = n.y > 0.7 ? 1.08 : seen.z < -0.72 ? 1.0 : seen.z < 0.0 ? 0.84 : 0.72;
}`;

export const cubeFragment = `#version 300 es
precision mediump float;
uniform vec4 uFlat;
flat in vec3 vColour;
flat in float vShade;
out vec4 colour;
void main() { colour = vec4(mix(vColour * vShade, uFlat.rgb, uFlat.a), 1.0); }`;
