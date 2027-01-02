// Draws the moving picture on /print/ (motion.ts says where the parts are) with WebGL 2: the parts' own meshes
// (parts.json, made by experiments/site_renders.py): near-black parts with the lines of their layers, white rims, a
// soft shadow on the pictures' gray, and light from the upper left, as in the page's renders. The layers are only shading.
//
// A picture has three stages. The shadow: from each of 16 directions, 6 of them round the main light and 10 over the
// sky, the parts' coarse hulls are drawn onto the table, each direction into a channel of its own of four small
// textures; their mean, blurred, is how much light reaches the table. Then the table with the marks on it, and the parts
// with their lines. How much of the sky each corner of a part sees was worked out beforehand.

import { LIES, SNAP, way, type Part, type Picture } from "./motion";

type Kind = Part["kind"];
type Packed = Record<"xyz" | "normal" | "sky" | "corners" | "edges" | "shadow", string>;
export type PartsFile = Record<Kind, Packed>;

/** What of the table is in the picture: its width and height, and where the open hook is in it, from the left and the bottom, mm
 * on the screen. A wider picture shows more of the chain. */
const TALL = 52, LEAST = 76, HOOK_LEFT = 0.43, MOST_LEFT = 40, HOOK_UP = 27;
/** How far above the table the eye is, degrees. Higher than in the renders, to look into the hook. */
const UP = 57 * Math.PI / 180;

// The light; parts.json's `sky` is worked out with the same rays (experiments/site_renders.py).
const KEY = unit([-0.62, 0.16, 1]), KEY_RAYS = 6, SKY_RAYS = 10;
const LIT = `const float KEY_LIGHT = 1.0, SKY_LIGHT = 0.62, FILL_LIGHT = 0.16, SHADOW = 0.44;`;
const GRAY = [0xc9 / 255, 0xc9 / 255, 0xc5 / 255] as const;
const RIM_FOOT = 12.65;
/** How strong the thin lines on the parts' edges are. */
const EDGE = 0.3;
const SHADOW_W = 320, SHADOW_H = 200;

/** How much height one drawn line stands for, mm, where a mm is this many pixels. A printed layer is 0.2 mm, which on most
 * screens is less than a pixel here: as many layers go into a line as make it wide enough to see. */
export function layerLines(pixels: number): number {
  return 0.2 * Math.max(1, Math.ceil(LINE_PX / (0.2 * pixels * Math.cos(UP)) - 1e-6));
}
const LINE_PX = 2.8;

type V3 = readonly [number, number, number];
function unit([x, y, z]: V3): V3 {
  const d = Math.hypot(x, y, z);
  return [x / d, y / d, z / d];
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The directions the shadow is made from: a narrow cone round the main light, then the sky, as thick as it lights a table. */
function rays(): V3[] {
  const spiral = (n: number) => Array.from({ length: n }, (_, k) => [Math.sqrt((k + 0.5) / n), (k + 0.5) * Math.PI * (3 - Math.sqrt(5))] as const);
  const x = unit(cross([0, 1, 0], KEY)), y = cross(KEY, x);
  const key = spiral(KEY_RAYS).map(([r, a]) => {
    const u = r * Math.tan(8 * Math.PI / 180) * Math.cos(a), v = r * Math.tan(8 * Math.PI / 180) * Math.sin(a);
    return unit([KEY[0] + u * x[0] + v * y[0], KEY[1] + u * x[1] + v * y[1], KEY[2] + u * x[2] + v * y[2]]);
  });
  return [...key, ...spiral(SKY_RAYS).map(([r, a]): V3 => [0.95 * r * Math.cos(a), 0.95 * r * Math.sin(a), Math.sqrt(1 - (0.95 * r) ** 2)])];
}

/** `at`: a corner of a part (0.5 micrometers, from (-20, -10, 0) mm) put in its place; `place`: x, y and the heading's cosine and sine. */
const PLACE = `uniform vec4 place;
vec3 mm(vec3 q) { return q / 2000.0 - vec3(20.0, 10.0, 0.0); }
vec3 turned(vec3 p) { return vec3(place.z * p.x - place.w * p.y, place.w * p.x + place.z * p.y, p.z); }
vec3 at(vec3 q) { return turned(mm(q)) + vec3(place.xy, 0.0); }
`;
/** From the table's mm to the screen: \`view\` is the picture's middle and half its size, mm. */
const SCREEN = `uniform vec4 view;
const float SU = ${Math.sin(UP).toFixed(6)}, CU = ${Math.cos(UP).toFixed(6)};
const vec3 EYE = vec3(0.0, -CU, SU);
vec4 screen(vec3 p) { return vec4((vec2(p.x, p.y * SU + p.z * CU) - view.xy) / view.zw, -dot(p, EYE) / 400.0, 1.0); }
`;
const SRGB = `vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
`;

const SHADERS = {
  shadow: [`${PLACE}in vec3 xyz; uniform vec3 ray; uniform vec4 table;
void main() { vec3 p = at(xyz); gl_Position = vec4((p.xy - ray.xy / ray.z * p.z - table.xy) / table.zw, 0.0, 1.0); }`,
  `out vec4 color; void main() { color = vec4(1.0); }`],
  soft: [`in vec2 corner; out vec2 uv; void main() { uv = corner * 0.5 + 0.5; gl_Position = vec4(corner, 0.0, 1.0); }`,
  `${LIT} in vec2 uv; out vec4 color; uniform sampler2D a, b, c, d; uniform vec2 texel;
float kept(vec2 at) { vec4 s = texture(b, at), t = texture(c, at);
  return (KEY_LIGHT * (dot(texture(a, at), vec4(1.0)) + s.x + s.y) / ${KEY_RAYS}.0
    + SKY_LIGHT * (s.z + s.w + dot(t, vec4(1.0)) + dot(texture(d, at), vec4(1.0))) / ${SKY_RAYS}.0) / (KEY_LIGHT + SKY_LIGHT); }
void main() { float sum = 0.0, all = 0.0;
  for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) { float w = exp(-float(i * i + j * j) / 5.0); all += w; sum += w * kept(uv + 1.4 * vec2(i, j) * texel); }
  color = vec4(sum / all); }`],
  table: [`${SCREEN}in vec2 corner; out vec2 on; uniform vec4 table;
void main() { vec2 s = view.xy + corner * view.zw; on = (vec2(s.x, s.y / SU) - table.xy) / table.zw * 0.5 + 0.5; gl_Position = vec4(corner, 0.0, 1.0); }`,
  `${LIT} in vec2 on; out vec4 color; uniform sampler2D light;
void main() { float dark = max(0.0, (SHADOW * texture(light, on).r - 0.035) / 0.965);
  color = vec4(vec3(${GRAY.map((v) => v.toFixed(5)).join(", ")}) * (1.0 - dark), 1.0); }`],
  // A part, with the lines of its layers: each layer's side bulges, so the light runs along it. `layer` is how much height a
  // line stands for (layerLines). On a level top, the lines of the plastic: round the pin, round the sleeve, or slanting.
  part: [`${PLACE}${SCREEN}in vec3 xyz; in vec3 normal; in float sky; out vec3 n; out float seen; out vec3 on; out vec3 flatX; out vec3 flatY;
void main() { on = mm(xyz); n = turned(normal); flatX = turned(vec3(1.0, 0.0, 0.0)); flatY = turned(vec3(0.0, 1.0, 0.0)); seen = sky; gl_Position = screen(at(xyz)); }`,
  `${LIT}${SRGB}in vec3 n; in float seen; in vec3 on; in vec3 flatX; in vec3 flatY; out vec4 color; uniform vec3 key; uniform float layer;
const vec3 EYE = vec3(0.0, ${(-Math.cos(UP)).toFixed(6)}, ${Math.sin(UP).toFixed(6)}), FILL = normalize(vec3(-0.45, -1.0, 0.35)), SHEEN = normalize(vec3(-0.62, -0.75, 0.3));
/** How far across its line a point is, -1 to 1, and how clearly the line shows: not where it is finer than the pixels. */
vec2 line(float at) { float f = fract(at); return vec2(2.0 * f - 1.0, 1.0 - smoothstep(0.35, 0.7, fwidth(at))); }
void main() {
  vec3 m = normalize(n);
  float rim = step(${RIM_FOOT + 0.005}, on.z), open = max(0.05, 0.5 * (1.0 + m.z)), around = clamp(seen / open, 0.0, 1.0);
  float wall = sqrt(max(0.0, 1.0 - m.z * m.z)), level = step(0.985, m.z);
  vec2 side = line((on.z - ${RIM_FOOT}) / layer);
  vec2 from = on.z > 12.0 ? on.xy : on.xy + vec2(13.0, 0.0);
  float far = length(from);
  bool slanting = on.z > 12.0 && rim < 0.5;
  vec2 top = line(slanting ? (on.x + on.y) * 0.7071 / 0.42 : (far - 3.535) / 0.43), away = slanting ? vec2(0.7071) : from / max(far, 0.01);
  float across = mix(side.x, top.x, level), clear = mix(side.y * wall, 0.45 * top.y, level);
  float groove = 1.0 - clear * mix(0.5, 0.25, rim) * pow(abs(across), 6.0);
  float lean = clear * across * abs(across);
  m = normalize(m + lean * mix(vec3(0.0, 0.0, 0.75), 0.5 * (away.x * flatX + away.y * flatY), level));
  float direct = max(0.0, dot(m, key)) * smoothstep(0.05, 0.6, around);
  float fill = (FILL_LIGHT * max(0.0, dot(m, FILL)) + 0.08 * (1.0 - m.z)) * (0.3 + 0.7 * around);
  float gleam = pow(max(0.0, dot(m, normalize(key + EYE))), 26.0) * mix(0.03, 0.05, rim) * (0.35 + direct)
    + pow(max(0.0, dot(m, normalize(SHEEN + EYE))), 14.0) * 0.085 * (1.0 - rim) * around;
  float grazing = pow(1.0 - clamp(dot(m, EYE), 0.0, 1.0), 4.0) * 0.022 * (1.0 - rim) * around;
  vec3 albedo = mix(vec3(0.026, 0.026, 0.027), vec3(0.60, 0.61, 0.58), rim);
  color = vec4(srgb((albedo * (KEY_LIGHT * direct + SKY_LIGHT * seen + fill) + gleam + grazing) * groove), 1.0); }`],
  // An edge: four corners, pushed apart across it on the screen, and a little towards the eye.
  edge: [`${PLACE}${SCREEN}in vec3 a; in vec3 b; in vec2 corner; uniform vec2 pixels; uniform float wide; out float up; out float across;
void main() { vec3 p = at(a), q = at(b); vec4 s = screen(p), e = screen(q); vec2 d = (e.xy - s.xy) * pixels;
  d = length(d) > 1e-4 ? normalize(d) : vec2(1.0, 0.0); vec4 o = corner.x < 0.5 ? s : e; up = corner.x < 0.5 ? p.z : q.z; across = corner.y * (wide + 1.0);
  gl_Position = vec4(o.xy + vec2(-d.y, d.x) * across / pixels, o.z - 0.06 / 400.0, 1.0); }`,
  `in float up; in float across; out vec4 color; uniform float wide;
void main() { float on = clamp(0.5 * (wide + 1.0) - abs(across), 0.0, min(1.0, wide)) ;
  color = vec4(up > ${RIM_FOOT - 0.01} ? vec3(150.0, 150.0, 145.0) / 255.0 : vec3(98.0, 98.0, 101.0) / 255.0, ${EDGE} * on); }`],
  // The marks: on the table or on a part in mm, or flat to the eye.
  mark: [`${SCREEN}in vec3 xyz; in vec4 tint; out vec4 c; void main() { c = tint; gl_Position = screen(xyz); }`,
  `in vec4 c; out vec4 color; void main() { color = c; }`],
} as const;

const INK = [0x15 / 255, 0x15 / 255, 0x15 / 255] as const, ORANGE = [1, 0x5a / 255, 0x14 / 255] as const, RED = [0xdc / 255, 0x2f / 255, 0x1c / 255] as const;

function program(gl: WebGL2RenderingContext, [vertex, fragment]: readonly [string, string]) {
  const p = gl.createProgram();
  for (const [type, body] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${body}`);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`a shader doesn't build: ${gl.getProgramInfoLog(p)} ${gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join(" ")}`);
  }
  const at = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(p),
    attribute: (name: string) => gl.getAttribLocation(p, name),
    /** Sets a uniform of 1 to 4 numbers. */
    set(name: string, ...v: number[]) {
      if (!at.has(name)) at.set(name, gl.getUniformLocation(p, name));
      const where = at.get(name)!;
      if (v.length === 1) gl.uniform1f(where, v[0]!);
      else if (v.length === 2) gl.uniform2f(where, v[0]!, v[1]!);
      else if (v.length === 3) gl.uniform3f(where, v[0]!, v[1]!, v[2]!);
      else gl.uniform4f(where, v[0]!, v[1]!, v[2]!, v[3]!);
    },
    texture: (name: string, unitAt: number) => gl.uniform1i(gl.getUniformLocation(p, name), unitAt),
  };
}

/** Draws into `canvas`, at the size it has on the page; null if the browser has no WebGL 2. The function takes a picture
 * and gives how far along the chain can be seen, which motion.ts asks for. */
export function snapDrawer(canvas: HTMLCanvasElement, file: PartsFile): { draw: (p: Picture) => void; reach: () => number } | null {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "low-power" });
  if (!gl) return null;
  const built = Object.fromEntries(Object.entries(SHADERS).map(([k, v]) => [k, program(gl, v)])) as Record<keyof typeof SHADERS, ReturnType<typeof program>>;
  const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const buffer = (data: AllowSharedBufferSource, target: number = gl.ARRAY_BUFFER) => {
    gl.bindBuffer(target, gl.createBuffer());
    gl.bufferData(target, data, gl.STATIC_DRAW);
  };
  const points = (where: number, size: number, type: number, normalized = false, stride = 0, offset = 0, each = 0) => {
    gl.enableVertexAttribArray(where);
    gl.vertexAttribPointer(where, size, type, normalized, stride, offset);
    gl.vertexAttribDivisor(where, each);
  };

  const shape = (packed: Packed) => {
    const vao = () => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      return v;
    };
    const { part, edge, shadow } = built, corners = bytes(packed.corners), edges = bytes(packed.edges), hull = bytes(packed.shadow);
    const face = vao();
    buffer(bytes(packed.xyz));
    points(part.attribute("xyz"), 3, gl.UNSIGNED_SHORT);
    buffer(bytes(packed.normal));
    points(part.attribute("normal"), 3, gl.BYTE, true);
    buffer(bytes(packed.sky));
    points(part.attribute("sky"), 1, gl.UNSIGNED_BYTE, true);
    buffer(corners, gl.ELEMENT_ARRAY_BUFFER);
    const line = vao();
    buffer(edges);
    points(edge.attribute("a"), 3, gl.UNSIGNED_SHORT, false, 12, 0, 1);
    points(edge.attribute("b"), 3, gl.UNSIGNED_SHORT, false, 12, 6, 1);
    buffer(new Float32Array([0, -0.5, 0, 0.5, 1, -0.5, 1, 0.5]));
    points(edge.attribute("corner"), 2, gl.FLOAT);
    const cast = vao();
    buffer(hull);
    points(shadow.attribute("xyz"), 3, gl.UNSIGNED_SHORT);
    return { face, faces: corners.length / 2, line, lines: edges.length / 12, cast, casts: hull.length / 6 };
  };
  const shapes = { link: shape(file.link), start: shape(file.start), end: shape(file.end) };

  const whole = (p: ReturnType<typeof program>) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    points(p.attribute("corner"), 2, gl.FLOAT);
    return v;
  };
  const softQuad = whole(built.soft), tableQuad = whole(built.table);
  const marks = gl.createVertexArray(), markBuffer = gl.createBuffer();
  gl.bindVertexArray(marks);
  gl.bindBuffer(gl.ARRAY_BUFFER, markBuffer);
  points(built.mark.attribute("xyz"), 3, gl.FLOAT, false, 28, 0);
  points(built.mark.attribute("tint"), 4, gl.FLOAT, false, 28, 12);

  const target = () => {
    const texture = gl.createTexture(), frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SHADOW_W, SHADOW_H);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, frame };
  };
  const casts = [target(), target(), target(), target()], soft = target(), directions = rays();

  /** The picture's size in pixels and in mm, and its middle. */
  const size = () => {
    const box = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(box.width * dpr)), h = Math.max(1, Math.round(box.height * dpr));
    const mm = Math.max(TALL / h, LEAST / w), halfW = w * mm / 2, halfH = h * mm / 2;
    return { w, h, dpr, halfW, halfH, x: halfW - Math.min(2 * halfW * HOOK_LEFT, MOST_LEFT), y: halfH - HOOK_UP * (2 * halfH / TALL) };
  };

  return {
    reach() {
      const { x, halfW } = size();
      return (x + halfW) / way(LIES)[0] + 10;
    },
    draw(p) {
      const s = size();
      if (canvas.width !== s.w || canvas.height !== s.h) [canvas.width, canvas.height] = [s.w, s.h];
      const view = [s.x, s.y, s.halfW, s.halfH], low = (s.y - s.halfH) / Math.sin(UP), high = (s.y + s.halfH) / Math.sin(UP);
      const table = [s.x, (low + high) / 2, s.halfW + 3, (high - low) / 2 + 3];
      const place = (prog: ReturnType<typeof program>, q: Part) => prog.set("place", q.x, q.y, ...way(q.heading));

      // The shadow.
      gl.viewport(0, 0, SHADOW_W, SHADOW_H);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      built.shadow.use();
      built.shadow.set("table", ...table);
      casts.forEach((c, i) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, c.frame);
        gl.colorMask(true, true, true, true);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (let k = 0; k < 4; k++) {
          gl.colorMask(k === 0, k === 1, k === 2, k === 3);
          built.shadow.set("ray", ...directions[4 * i + k]!);
          for (const q of p.parts) {
            place(built.shadow, q);
            gl.bindVertexArray(shapes[q.kind].cast);
            gl.drawArrays(gl.TRIANGLES, 0, shapes[q.kind].casts);
          }
        }
      });
      gl.colorMask(true, true, true, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, soft.frame);
      built.soft.use();
      casts.forEach((c, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, c.texture);
        built.soft.texture("abcd"[i]!, i);
      });
      built.soft.set("texel", 1 / SHADOW_W, 1 / SHADOW_H);
      gl.bindVertexArray(softQuad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // The table, and the marks that lie on it.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, s.w, s.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      built.table.use();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, soft.texture);
      built.table.texture("light", 0);
      built.table.set("view", ...view);
      built.table.set("table", ...table);
      gl.bindVertexArray(tableQuad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const draw = (shapesOf: number[]) => {
        if (!shapesOf.length) return;
        built.mark.use();
        built.mark.set("view", ...view);
        gl.bindVertexArray(marks);
        gl.bindBuffer(gl.ARRAY_BUFFER, markBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shapesOf), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, shapesOf.length / 7);
      };
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      draw([...turnArrow(p), ...pushArrow(p)]);

      // The parts, and their edges.
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      built.part.use();
      built.part.set("view", ...view);
      built.part.set("key", ...KEY);
      built.part.set("layer", layerLines(s.h / (2 * s.halfH)));
      for (const q of p.parts) {
        place(built.part, q);
        gl.bindVertexArray(shapes[q.kind].face);
        gl.drawElements(gl.TRIANGLES, shapes[q.kind].faces, gl.UNSIGNED_SHORT, 0);
      }
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      built.edge.use();
      built.edge.set("view", ...view);
      built.edge.set("pixels", s.w / 2, s.h / 2);
      built.edge.set("wide", 0.55 * s.dpr);
      for (const q of p.parts) {
        place(built.edge, q);
        gl.bindVertexArray(shapes[q.kind].line);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shapes[q.kind].lines);
      }
      draw(openingMark(p));
      gl.disable(gl.DEPTH_TEST);
      draw(crossMark(p));
      gl.depthMask(true);
    },
  };
}

// ---- the marks: triangles, each corner x, y, z, red, green, blue, how clearly --------------------------------------

type Tint = readonly [number, number, number];

/** A band round the origin from one angle to another, between two radii, at one height. */
function band(from: number, to: number, inner: number, outer: number, z: number, [r, g, b]: Tint, a: number): number[] {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / 3)), out: number[] = [];
  for (let i = 0; i < n; i++) {
    const [c, d] = way(from + (to - from) * i / n), [e, f] = way(from + (to - from) * (i + 1) / n);
    for (const [x, y] of [[inner * c, inner * d], [outer * c, outer * d], [outer * e, outer * f], [inner * c, inner * d], [outer * e, outer * f], [inner * e, inner * f]]) {
      out.push(x!, y!, z, r, g, b, a);
    }
  }
  return out;
}

/** The way the link turns, on the table: an arc about the hook, under the link, from in line with the chain to folded. */
function turnArrow(p: Picture): number[] {
  if (p.turn <= 0) return [];
  const R = 20, from = LIES + 180, to = from + SNAP.folded, out = band(from, to - 11, R - 0.55, R + 0.55, 0, INK, p.turn);
  const [c, s] = way(to), [e, f] = way(to - 12);
  for (const [x, y] of [[R * c, R * s], [(R + 2) * e, (R + 2) * f], [(R - 2) * e, (R - 2) * f]]) out.push(x!, y!, 0, ...INK, p.turn);
  return out;
}

/** The way to push, on the table beside the link, along it: the arrow of the page's render. */
function pushArrow(p: Picture): number[] {
  if (p.push <= 0) return [];
  const [u, v] = way(LIES + SNAP.folded), at = (along: number, across: number) => [along * u - across * v, along * v + across * u, 0, ...INK, p.push];
  const A = -6.5, B = 9.2;
  return [[A - 16, B - 0.55], [A - 4.2, B - 0.55], [A - 4.2, B + 0.55], [A - 16, B - 0.55], [A - 4.2, B + 0.55], [A - 16, B + 0.55], [A - 4.2, B - 1.8], [A, B], [A - 4.2, B + 1.8]]
    .flatMap(([x, y]) => at(x!, y!));
}

/** The opening of the hook, on a level with its top: the one place to act. */
function openingMark(p: Picture): number[] {
  const middle = LIES + SNAP.folded + 180;
  return p.opening > 0 ? band(middle - 38, middle + 38, 4.7, 5.9, 8.0, ORANGE, p.opening) : [];
}

/** That the link doesn't go in: a cross on a disc above where its pin meets the hook, flat to the eye. */
function crossMark(p: Picture): number[] {
  if (p.cross <= 0) return [];
  const [c, d] = way(LIES + 180), out: number[] = [], R = 3.7;
  const at = (x: number, y: number, tint: Tint) => out.push(4.5 * c + x, 4.5 * d + y * Math.sin(UP), 22.5 + y * Math.cos(UP), ...tint, p.cross);
  for (let i = 0; i < 48; i++) {
    const [a, b] = way(i * 7.5), [e, f] = way((i + 1) * 7.5);
    at(0, 0, RED); at(R * a, R * b, RED); at(R * e, R * f, RED);
  }
  for (const k of [1, -1]) {
    const L = 1.6, W = 0.42, corners = [[-L - W, -L + W], [-L + W, -L - W], [L + W, L - W], [L - W, L + W]].map(([x, y]) => [x!, k * y!] as const);
    for (const i of [0, 1, 2, 0, 2, 3]) at(...corners[i]!, [1, 1, 1]);
  }
  return out;
}
