// The live view: the film process of core/src/film.blood, on the GPU.
// Every pass but the last keeps row 0 at the top of the picture, as the core does.

const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
out vec4 color;
float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

const LOOK = `${HEAD}
uniform sampler2D frame; uniform sampler3D look; uniform vec2 size; uniform vec4 crop; uniform bool mirror;
void main() {
  vec2 uv = gl_FragCoord.xy / size;
  if (mirror) uv.x = 1.0 - uv.x;
  vec3 c = texture(frame, crop.xy + uv * crop.zw).rgb;
  color = vec4(texture(look, (c * 32.0 + 0.5) / 33.0).rgb, 1.0);
}`;

const BRIGHT = `${HEAD}
uniform sampler2D picture;
void main() {
  float l = luminance(texelFetch(picture, ivec2(gl_FragCoord.xy), 0).rgb) * 255.0;
  color = vec4(clamp((l - 200.0) / 55.0, 0.0, 1.0));
}`;

const BLUR = `${HEAD}
uniform sampler2D glow; uniform ivec2 step_; uniform ivec2 last; uniform int radius;
void main() {
  float sum = 0.0;
  for (int i = -radius; i <= radius; i++) sum += texelFetch(glow, clamp(ivec2(gl_FragCoord.xy) + i * step_, ivec2(0), last), 0).r;
  color = vec4(sum / float(2 * radius + 1));
}`;

const FINISH = `${HEAD}
uniform sampler2D picture; uniform sampler2D glow; uniform int height; uniform float halation; uniform float grain; uniform uint seed;
float noise(uvec2 p) {
  uint n = (p.x * 0x9E3779B1u) ^ (p.y * 0x85EBCA6Bu);
  n ^= n >> 13; n *= 0xC2B2AE35u; n ^= n >> 16;
  return float(n % 10000u) / 10000.0;
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.x, height - 1 - int(gl_FragCoord.y));
  vec3 c = texelFetch(picture, at, 0).rgb;
  if (halation > 0.0) c = 1.0 - (1.0 - c) * (1.0 - texelFetch(glow, at, 0).r * halation * vec3(1.0, 0.45, 0.25));
  float l = luminance(c);
  float room = min(min(c.r, min(c.g, c.b)), 1.0 - max(c.r, max(c.g, c.b))) * 0.45;
  float strength = min(grain * 32.0 / 255.0 * sqrt(clamp(4.0 * l * (1.0 - l), 0.0, 1.0)), room);
  color = vec4(c + (noise(uvec2(at) + seed) - 0.5) * 2.0 * strength, 1.0);
}`;

export class Film {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser has no WebGL 2.');
    this.canvas = canvas;
    this.gl = gl;
    this.look = this.program(LOOK);
    this.bright = this.program(BRIGHT);
    this.blur = this.program(BLUR);
    this.finish = this.program(FINISH);
    gl.bindVertexArray(gl.createVertexArray());
    this.frame = this.texture(gl.TEXTURE_2D, gl.LINEAR);
    this.table = this.texture(gl.TEXTURE_3D, gl.LINEAR);
    this.targets = [];
    this.width = this.height = 0;
  }

  program(source) {
    const gl = this.gl, p = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`Shader: ${gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p)}`);
    }
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i);
      at[name] = gl.getUniformLocation(p, name);
    }
    return { p, at };
  }

  texture(kind, filter) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(kind, t);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, filter);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(kind, wrap, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** `table` is what `bake_look` wrote. */
  load(table, grain, halation) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, this.table);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 33, 33, 33, 0, gl.RGBA, gl.UNSIGNED_BYTE, table);
    this.grain = grain;
    this.halation = halation;
  }

  resize(width, height) {
    if (this.width === width && this.height === height) return;
    const gl = this.gl;
    this.canvas.width = this.width = width;
    this.canvas.height = this.height = height;
    for (const t of this.targets) { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.buffer); }
    // The coloured picture, then two for the glow to be blurred back and forth.
    this.targets = [gl.RGBA8, gl.R8, gl.R8].map((format) => {
      const texture = this.texture(gl.TEXTURE_2D, gl.NEAREST), buffer = gl.createFramebuffer();
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { texture, buffer };
    });
  }

  pass(program, target, textures) {
    const gl = this.gl;
    gl.useProgram(program.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.buffer : null);
    gl.viewport(0, 0, this.width, this.height);
    Object.entries(textures).forEach(([name, [kind, texture]], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(kind, texture);
      gl.uniform1i(program.at[name], unit);
    });
    return program.at;
  }

  /** Draws `source` (a video, image or canvas). `crop` is the part to use, in 0..1. */
  draw(source, crop, mirror, seed) {
    const gl = this.gl, flat = gl.TEXTURE_2D, [picture, a, b] = this.targets;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(flat, this.frame);
    gl.texImage2D(flat, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    let at = this.pass(this.look, picture, { frame: [flat, this.frame], look: [gl.TEXTURE_3D, this.table] });
    gl.uniform2f(at.size, this.width, this.height);
    gl.uniform4f(at.crop, crop.x, crop.y, crop.w, crop.h);
    gl.uniform1i(at.mirror, mirror ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (this.halation > 0) {
      this.pass(this.bright, a, { picture: [flat, picture.texture] });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const radius = Math.max(Math.floor(Math.min(this.width, this.height) / 40), 1);
      for (const [from, to, x, y] of [[a, b, 1, 0], [b, a, 0, 1], [a, b, 1, 0], [b, a, 0, 1]]) {
        at = this.pass(this.blur, to, { glow: [flat, from.texture] });
        gl.uniform2i(at.step_, x, y);
        gl.uniform2i(at.last, this.width - 1, this.height - 1);
        gl.uniform1i(at.radius, radius);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    at = this.pass(this.finish, null, { picture: [flat, picture.texture], glow: [flat, a.texture] });
    gl.uniform1i(at.height, this.height);
    gl.uniform1f(at.halation, this.halation);
    gl.uniform1f(at.grain, this.grain);
    gl.uniform1ui(at.seed, seed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
