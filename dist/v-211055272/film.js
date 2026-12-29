// Draws a photo on a film: the sums of core/src/develop.blood, on the GPU.
import { SIDE } from './core.js';

const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
uniform sampler2D photo; uniform sampler3D table; uniform sampler2D glow; uniform sampler2D tile; uniform sampler2D stamp;
uniform sampler2D second; uniform sampler2D soft; uniform vec2 softSize; uniform float softScale; uniform float softness; uniform float flash;
uniform sampler2D leak; uniform sampler2D dust;
uniform vec2 shares; uniform vec2 leakSize; uniform float leakScale; uniform float leakGain; uniform bool dusty; uniform vec3 dustTone;
uniform ivec2 size; uniform vec2 glowSize; uniform float glowScale; uniform ivec4 box; uniform bool mono;
uniform float halation; uniform float mist; uniform float vignette; uniform float rough; uniform float cell;
out vec4 color;

vec3 light(vec3 v) { return mix(v / 12.92, pow((v + 0.055) / 1.055, vec3(2.4)), step(0.04045, v)); }

void main() {
  ivec2 at = ivec2(gl_FragCoord.x, size.y - 1 - int(gl_FragCoord.y));
  vec2 middle = vec2(at) + 0.5;
  vec3 c = light(texelFetch(photo, at, 0).rgb);
  if (shares.y > 0.0) c = min(c * shares.x + light(texelFetch(second, at, 0).rgb) * shares.y, 1.0);
  vec2 half_ = vec2(size) * 0.5, d = middle - half_;
  float r = dot(d, d) / dot(half_, half_);
  if (softness > 0.0) c = mix(c, texture(soft, middle / softScale / softSize).rgb, clamp(softness * (0.6 + r), 0.0, 1.0));
  if (halation > 0.0 || mist > 0.0 || flash > 0.0) {
    vec4 spread = texture(glow, middle / glowScale / glowSize);
    if (flash > 0.0) c *= 1.0 - 0.6 * flash + flash * exp(-3.0 * r) * 0.62 / (dot(spread.rgb, vec3(0.2126, 0.7152, 0.0722)) + 0.16) * vec3(0.97, 1.0, 1.07);
    float ring = spread.a * halation * 3.4 * (1.0 - clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0));
    c = mix(c, max(spread.rgb, c * 0.55), mist * 0.42) + ring * vec3(1.0, 0.15, 0.05);
  }
  if (vignette != 0.0) {
    c *= 1.0 - vignette * 0.72 * r * r * (1.5 - 0.5 * r);
  }
  if (leakGain > 0.0) c += texture(leak, middle / leakScale / leakSize).rgb * leakGain;
  if (at.x >= box.x && at.y >= box.y && at.x < box.z && at.y < box.w) {
    float root = texelFetch(stamp, at - box.xy, 0).r;
    c += root * root * vec3(2.6, 0.4, 0.05);
  }
  vec3 place = sqrt(sqrt(clamp(c / 4.4762653, 0.0, 1.0)));
  vec4 found = texture(table, (place * ${SIDE - 1}.0 + 0.5) / ${SIDE}.0);
  vec3 v = found.rgb;
  if (rough > 0.0) {
    vec4 n = (texture(tile, (middle / cell + 0.5) / 512.0) * 255.0 - 128.0) / 36.0;
    vec3 own = mono ? n.rrr : n.r * 0.9 + n.gba * 0.44;
    v += own * rough * found.a;
  }
  v = clamp(v, 0.0, 1.0);
  if (dusty) v = mix(v, dustTone, texelFetch(dust, at, 0).r);
  color = vec4(v, 1.0);
}`;

export class Film {
  /** `tile` is the core's grain tile. `restored` is called when everything has to be drawn again. */
  constructor(canvas, tile, restored = () => {}) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('Silverhour needs WebGL 2, which this browser does not have.');
    this.canvas = canvas;
    this.gl = gl;
    this.tile = tile;
    this.start();
    // A phone can take the GPU away while the page is in the background.
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.start(); restored(); });
  }

  start() {
    const { gl, tile } = this;
    this.photo = this.glow = this.table = this.stamp = this.second = this.soft = this.leak = this.dust = undefined;
    const program = this.program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Shader: ${gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(program)}`);
    }
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    this.at = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      this.at[name] = gl.getUniformLocation(program, name);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    this.units = {};
    const flat = gl.TEXTURE_2D;
    for (const [unit, [name, kind, filter, wrap]] of [
      ['photo', flat, gl.NEAREST, gl.CLAMP_TO_EDGE], ['table', gl.TEXTURE_3D, gl.LINEAR, gl.CLAMP_TO_EDGE],
      ['glow', flat, gl.LINEAR, gl.CLAMP_TO_EDGE], ['tile', flat, gl.LINEAR, gl.REPEAT], ['stamp', flat, gl.NEAREST, gl.CLAMP_TO_EDGE],
      ['second', flat, gl.NEAREST, gl.CLAMP_TO_EDGE], ['leak', flat, gl.LINEAR, gl.CLAMP_TO_EDGE], ['dust', flat, gl.NEAREST, gl.CLAMP_TO_EDGE],
      ['soft', flat, gl.LINEAR, gl.CLAMP_TO_EDGE],
    ].entries()) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(kind, gl.createTexture());
      gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, filter);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(kind, side, wrap);
      gl.uniform1i(this.at[name], unit);
      this.units[name] = unit;
    }
    this.use('tile');
    gl.texImage2D(flat, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, tile);
    this.setStamp(null);
  }

  use(name) { this.gl.activeTexture(this.gl.TEXTURE0 + this.units[name]); }

  /** `photo` is `{ pixels, width, height }`. */
  setPhoto(photo) {
    if (this.photo === photo) return;
    const gl = this.gl;
    this.photo = photo;
    this.canvas.width = photo.width;
    this.canvas.height = photo.height;
    this.use('photo');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, photo.width, photo.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, photo.pixels);
  }

  /** The core's glow map for the photo, or for both photos of a double exposure. */
  setGlow(glow) { this.setMap('glow', glow); this.setMap('soft', glow.soft); }
  /** The core's light leak, or null for none. */
  setLeak(leak) { this.setMap('leak', leak); }
  setMap(name, map) {
    if (this[name] === map) return;
    this[name] = map;
    if (!map) return;
    const gl = this.gl;
    this.use(name);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, map.width, map.height, 0, gl.RGBA, gl.FLOAT, map.texels);
  }

  /** The pixels of a second photo as large as the first, or null for none. */
  setSecond(pixels) {
    if (this.second === pixels) return;
    this.second = pixels;
    if (!pixels) return;
    const gl = this.gl;
    this.use('second');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.photo.width, this.photo.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  }

  /** The core's dust, a byte for each pixel of the photo, or null for none. */
  setDust(mask) {
    if (this.dust === mask) return;
    this.dust = mask;
    if (!mask) return;
    const gl = this.gl;
    this.use('dust');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.photo.width, this.photo.height, 0, gl.RED, gl.UNSIGNED_BYTE, mask);
  }

  setTable(table) {
    if (this.table === table) return;
    this.table = table;
    this.use('table');
    const gl = this.gl;
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, SIDE, SIDE, SIDE, 0, gl.RGBA, gl.FLOAT, table);
  }

  /** `stamp` is the core's date light, or null for none. */
  setStamp(stamp) {
    if (this.stamp === stamp) return;
    this.stamp = stamp;
    if (!stamp) return;
    const gl = this.gl, [left, top, right, bottom] = stamp.box;
    this.use('stamp');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, right - left, bottom - top, 0, gl.RED, gl.UNSIGNED_BYTE, stamp.mask);
  }

  /** Draws with `effects`: every tweak from the grain on. `cell` is the core's grain size for this photo. */
  draw(effects, { mono, slide }, cell) {
    const { gl, at, photo, glow, leak } = this;
    gl.viewport(0, 0, photo.width, photo.height);
    gl.uniform2i(at.size, photo.width, photo.height);
    gl.uniform2f(at.glowSize, glow.width, glow.height);
    gl.uniform1f(at.glowScale, glow.scale);
    gl.uniform4i(at.box, ...(this.stamp ? this.stamp.box : [0, 0, 0, 0]));
    // The same sums as `shares`, `leak_gain` and the two colours of dust in the core.
    const { blend = 0, leakStrength = 0 } = effects, more = 1 + 0.8 * blend * (1 - blend);
    gl.uniform2f(at.shares, this.second ? (1 - blend) * more : 1, this.second ? blend * more : 0);
    gl.uniform1f(at.leakGain, leak ? leakStrength * leakStrength * 2.8 : 0);
    gl.uniform2f(at.leakSize, leak?.width ?? 1, leak?.height ?? 1);
    gl.uniform1f(at.leakScale, leak?.scale ?? 1);
    gl.uniform1i(at.dusty, this.dust ? 1 : 0);
    gl.uniform3f(at.dustTone, ...(slide ? [16, 14, 13] : [247, 243, 235]).map((v) => v / 255));
    gl.uniform1i(at.mono, mono ? 1 : 0);
    gl.uniform1f(at.halation, effects.halation);
    gl.uniform1f(at.mist, effects.mist);
    gl.uniform1f(at.vignette, effects.vignette);
    gl.uniform1f(at.flash, effects.flash);
    gl.uniform1f(at.softness, effects.softness);
    gl.uniform2f(at.softSize, glow.soft.width, glow.soft.height);
    gl.uniform1f(at.softScale, glow.soft.scale);
    gl.uniform1f(at.rough, effects.grain * 2 * Math.min(cell, 1));
    gl.uniform1f(at.cell, cell);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
