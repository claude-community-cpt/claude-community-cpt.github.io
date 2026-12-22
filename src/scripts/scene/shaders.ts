// The GLSL programs for the 3D hero scene. Everything is drawn the way the rest
// of the site is: flat colours, and shading made of dots (bigger dots, darker
// ground). Distances are in kilometres: x runs east, y up, z south.
//
// Every speed that uTime is multiplied by is a whole number of tenths, so the
// scene repeats exactly after LOOP seconds (world.ts). The Zoom backgrounds
// depend on that.

const camera = /* glsl */ `
uniform vec3 uEye;
uniform mat3 uView;      // rows: right, up, forward
uniform vec4 uLens;      // focal length and size of the canvas, in pixels: f, width, height, dpr
uniform vec2 uCentre;    // where the camera's target sits on the canvas, in pixels from the bottom left
const float NEAR = 1.0;
const float FAR = 60.0;

vec3 toView(vec3 p) { return (p - uEye) * uView; }
vec4 toClip(vec3 v) {
  float w = max(v.z, NEAR);
  vec2 px = uCentre + uLens.x * v.xy / w;
  float depth = (FAR + NEAR - 2.0 * FAR * NEAR / w) / (FAR - NEAR);
  return vec4((px / uLens.yz * 2.0 - 1.0) * w, depth * w, w);
}
`;

// The page's words sit in front of the scene. Nothing is drawn behind them:
// this is 0 there and 1 in the open, with a soft edge like mist.
const open = /* glsl */ `
uniform vec4 uWords;     // right edge of the title, top and bottom of the row under it (pixels from the bottom left), dpr
float open(vec2 px) {
  float soft = 26.0 * uWords.w;
  float below = 1.0 - smoothstep(uWords.z - soft, uWords.z, px.y);
  float beside = smoothstep(uWords.x, uWords.x + soft * 2.0, px.x) * smoothstep(uWords.y, uWords.y + soft, px.y);
  return max(below, beside);
}
`;

// Reads the height map and grows the land out of the sea as the page opens.
const ground = /* glsl */ `
uniform highp sampler2D uMap;
uniform vec4 uArea;      // columns, rows, kilometres between points, kilometres of height at full red
uniform float uGrow;     // 0 flat, 1 full height
uniform float uTime;

vec3 readMap(ivec2 cell) { return texelFetch(uMap, clamp(cell, ivec2(0), ivec2(uArea.xy) - 1), 0).rgb; }
float grown(vec2 p) {
  float t = clamp(uGrow * 1.8 - length(p - vec2(-0.3, 1.2)) * 0.12, 0.0, 1.0);
  return 1.0 - pow(1.0 - t, 3.0);
}
`;

/** The land as a solid in the page colour, so near slopes hide far dots. Also drawn a hair larger first, as the ridge line. */
export const landVertex = /* glsl */ `#version 300 es
precision highp float;
${camera}
${ground}
layout(location = 0) in vec2 aCell;
uniform vec3 uNudge;     // pixels right, pixels up, kilometres back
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

export const landFragment = /* glsl */ `#version 300 es
precision highp float;
${open}
uniform vec4 uColour;
uniform float uFadeLow;  // ridge lines fade out near sea level
in float vHeight;
out vec4 colour;
void main() {
  float a = uColour.a * (uFadeLow > 0.0 ? smoothstep(0.1, uFadeLow, vHeight) * open(gl_FragCoord.xy) : 1.0);
  colour = vec4(uColour.rgb * a, a);
}`;

/** One dot for every point of the map, and a wider ring of sea around it. */
export const dotVertex = /* glsl */ `#version 300 es
precision highp float;
${camera}
${open}
${ground}
uniform ivec4 uGrid;     // columns, rows, first column, first row
uniform vec3 uLight;     // towards the sun or the moon
uniform float uNight;
uniform float uStride;   // draw every nth point on small screens
uniform int uExtra;      // 0 for the points themselves, 1 for the extra dots that fill in cliffs
out vec4 vTint;          // coral, ivory, brightness, radius in pixels
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  ivec2 cell = (ivec2(gl_VertexID % uGrid.x, gl_VertexID / uGrid.x) * int(uStride)) + uGrid.zw;
  vec2 p = (vec2(cell) - (uArea.xy - 1.0) * 0.5) * uArea.z;
  vec3 m = readMap(cell);
  bool inside = all(greaterThanEqual(cell, ivec2(0))) && all(lessThan(cell, ivec2(uArea.xy)));
  bool sea = m.r == 0.0 || (!inside && (p.y < -3.0 || p.x < -4.0));
  float up = grown(p);
  float h = sea ? 0.0 : m.r * uArea.w * up;

  // A cliff has few points for its height, so more dots are spaced up it.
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

  // Shade, as a dot size. By day the dark side has the big dots; at night, when
  // the dots are light, the side facing the moon has them.
  float lit = clamp(dot(normal, uLight) * 0.5 + 0.5, 0.0, 1.0);
  float tone = mix(1.0 - lit, lit, uNight);
  float size = mix(mix(0.1, 0.4, smoothstep(0.2, 0.8, tone)), mix(0.05, 0.4, smoothstep(0.35, 0.95, tone)), uNight);
  // Ground seen edge-on packs its dots together, so they shrink to keep its tone.
  size *= mix(0.42, 1.0, smoothstep(0.0, 0.45, facing));
  // Keep a plain diagonal grid on gentle ground: every other dot.
  if (((cell.x + cell.y) / int(uStride)) % 2 != 0 && normal.y > 0.985) size = 0.0;

  vTint = vec4(0.0, 0.0, 1.0, 0.0);
  if (sea) {
    float swell = sin(p.x * 2.1 + p.y * 3.4 - uTime * 0.9) + sin(p.x * -1.3 + p.y * 5.2 - uTime * 1.3);
    size = (((cell.x + cell.y) / int(uStride)) % 2 != 0) ? 0.0 : 0.13 + 0.075 * swell;
    h += 0.006 * swell;
  } else if (h < 0.16 * uArea.w && normal.y > 0.9 && uNight > 0.0) {
    // Street lights in the City Bowl and along the coast, on darker ground.
    float r = hash(vec2(cell));
    size *= 1.0 - 0.6 * uNight;
    if (r > 0.88) {
      float flicker = 0.75 + 0.25 * sin(uTime * (1.0 + floor(r * 20.0) * 0.1) + r * 90.0);
      size = mix(size, 0.36 * flicker, uNight);
      vTint.x = r > 0.94 ? uNight : 0.0;
      vTint.y = r > 0.94 ? 0.0 : uNight;
    }
  }

  // The map has no hard edge: dots shrink away with distance.
  size *= 1.0 - smoothstep(6.2, 9.5, length((p - vec2(0.0, 0.2)) * vec2(0.86, 1.0)));

  v = toView(vec3(p.x, h, p.y));
  float radius = max(size, 0.0) * spacing;
  float floorPx = 0.45 * uLens.w;
  vTint.z = clamp(radius / floorPx, 0.0, 1.0) * open(uCentre + uLens.x * v.xy / max(v.z, NEAR));
  radius = max(radius, floorPx);
  vTint.w = radius;
  // A touch nearer than the land it sits on; the street lights a touch nearer still.
  float nearer = 0.06 + 0.2 * max(vTint.x, vTint.y);
  gl_Position = toClip(vec3(v.xy * (1.0 - nearer / v.z), v.z - nearer));
  if (size <= 0.005 || v.z < NEAR) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = radius * 2.0 + 2.0;
}`;

export const dotFragment = /* glsl */ `#version 300 es
precision mediump float;
uniform vec4 uDot;
uniform vec3 uCoral;
uniform vec3 uPale;
in vec4 vTint;
out vec4 colour;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vTint.w * 2.0 + 2.0);
  float a = clamp(vTint.w - d + 0.5, 0.0, 1.0) * vTint.z;
  if (a < 0.02) discard;
  vec3 c = mix(mix(uDot.rgb, uCoral, vTint.x), uPale, vTint.y);
  a *= mix(uDot.a, 1.0, max(vTint.x, vTint.y));
  colour = vec4(c * a, a);
}`;

/** Loose dots placed in the world: the clouds and the stars. */
export const speckVertex = /* glsl */ `#version 300 es
precision highp float;
${camera}
${open}
layout(location = 0) in vec4 aSpeck;   // position, radius (kilometres; negative means pixels and twinkling)
uniform vec3 uShift;
uniform float uTime;
out vec4 vTint;
void main() {
  vec3 p = aSpeck.xyz + uShift;
  vec3 v = toView(p);
  float radius = aSpeck.w > 0.0 ? aSpeck.w * uLens.x / max(v.z, 1.0) : -aSpeck.w * uLens.w;
  float twinkle = aSpeck.w > 0.0 ? 1.0 : 0.65 + 0.35 * sin(uTime * (0.8 + floor(fract(aSpeck.x * 7.7) * 10.0) * 0.1) + aSpeck.x * 40.0);
  vTint = vec4(0.0, 0.0, twinkle, radius);
  gl_Position = v.z < NEAR ? vec4(2.0, 2.0, 2.0, 1.0) : toClip(v);
  gl_PointSize = radius * 2.0 + 2.0;
  vTint.z *= open(uCentre + uLens.x * v.xy / max(v.z, NEAR));
}`;

/** The sun and the moon: a flat disc, and for the sun a glow made of dots. */
export const discVertex = /* glsl */ `#version 300 es
precision highp float;
${camera}
uniform vec4 uDisc;      // position, radius in kilometres
uniform float uReach;    // how far the glow goes, in radii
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

export const discFragment = /* glsl */ `#version 300 es
precision highp float;
${open}
uniform vec4 uColour;
uniform float uMoon;
uniform float uPitch;    // pixels between the glow's dots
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
    float reach = length(cell) / length(vPx) * r;
    float size = uPitch * 0.34 * (1.0 - smoothstep(1.0, 2.1 * uPulse, reach));
    float d = length(vPx - cell);
    a = max(a, clamp(size - d + 0.5, 0.0, 1.0) * step(0.4, size));
  }
  a *= uColour.a * open(gl_FragCoord.xy);
  if (a < 0.01) discard;
  colour = vec4(uColour.rgb * a, a);
}`;

/** Flat shapes worked out on the CPU, in canvas pixels: the cables and the birds. */
export const inkVertex = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPoint;   // pixels from the bottom left, depth
uniform vec2 uSize;
void main() { gl_Position = vec4(aPoint.xy / uSize * 2.0 - 1.0, aPoint.z, 1.0); }`;

export const inkFragment = /* glsl */ `#version 300 es
precision highp float;
${open}
uniform vec4 uColour;
out vec4 colour;
void main() {
  float a = uColour.a * open(gl_FragCoord.xy);
  colour = vec4(uColour.rgb * a, a);
}`;

/** The beach Clawd walks on, with the tide running up it. */
export const beachVertex = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTop;
out vec2 vPx;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vPx = corner * vec2(uSize.x, uTop * 1.6);
  gl_Position = vec4(vPx / uSize * 2.0 - 1.0, 0.99, 1.0);
}`;

export const beachFragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 uDot;
uniform vec3 uPage;
uniform float uTop;
uniform float uDpr;
uniform float uTime;
in vec2 vPx;
out vec4 colour;
float shore(float x, float t) {
  return uTop + uDpr * (4.0 * sin(x * 0.0046 + 0.6) + 3.0 * sin(x * 0.011 + t * 0.5) + 2.0 * sin(x * 0.027 - t * 0.8) + 3.0 * sin(t * 0.7));
}
void main() {
  float x = vPx.x / uDpr;
  float y = shore(x, uTime);
  if (vPx.y > y + 1.0) discard;
  float pitch = 4.0 * uDpr;
  vec2 cell = (fract(vPx / pitch) - 0.5) * pitch;
  // Wet sand near the water is darker; the dots thin out down the beach.
  float wet = 1.0 - smoothstep(0.0, 14.0 * uDpr, y - vPx.y);
  float size = uDpr * mix(1.2, 1.75, wet);
  float a = clamp(size - length(cell) + 0.5, 0.0, 1.0);
  // A clear line of foam between the sea and the sand.
  float foam = smoothstep(1.0, 0.0, (y - vPx.y) / (3.0 * uDpr) - 0.4);
  a *= 1.0 - foam;
  a *= uDot.a;
  colour = vec4(mix(uPage, uDot.rgb, a), 1.0);
}`;

/** Small cubes: Clawd and the strawberries, straight from their pixels, and the cable cars. */
export const cubeVertex = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aCorner;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aCube;    // position in the model, and which leg it belongs to (0 for none)
layout(location = 3) in vec3 aColour;
uniform mat4 uModel;
uniform mat3 uTurn;
uniform float uGrowBy;   // the outline pass draws every cube a little bigger
uniform float uBack;
uniform float uStep;     // walking
flat out vec3 vColour;
flat out float vShade;
void main() {
  vec3 p = aCube.xyz + aCorner * (1.0 + uGrowBy);
  if (aCube.w > 0.0) {
    float s = uStep + aCube.w * 3.14159 * 0.5 * (mod(aCube.w, 2.0) + 1.0);
    p.z += sin(s) * 1.5;
    p.y += max(0.0, cos(s)) * 1.0;
  }
  gl_Position = uModel * vec4(p, 1.0);
  gl_Position.z += uBack * gl_Position.w;
  vec3 n = uTurn * aNormal;
  // Three flat tones: lit from above, facing us, and turned away.
  vShade = n.y > 0.7 ? 1.07 : n.z > 0.72 ? 1.0 : n.z > 0.0 ? 0.84 : 0.72;
  vColour = aColour;
}`;

export const cubeFragment = /* glsl */ `#version 300 es
precision mediump float;
uniform vec4 uFlat;      // a = 1 paints everything one colour (the outline)
flat in vec3 vColour;
flat in float vShade;
out vec4 colour;
void main() { colour = vec4(mix(vColour * vShade, uFlat.rgb, uFlat.a), 1.0); }`;
