const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
uniform vec2 texelSize;
void main () {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const FRAG_HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 outColor;
`;

const FS_COPY = `
uniform sampler2D uTexture;
void main () {
  outColor = texture(uTexture, vUv);
}`;

const FS_CLEAR = `
uniform sampler2D uTexture;
uniform float value;
void main () {
  outColor = value * texture(uTexture, vUv);
}`;

const FS_SPLAT = `
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec3 color;
uniform vec2 point;
uniform float radius;
void main () {
  vec2 p = vUv - point.xy;
  p.x *= aspectRatio;
  vec3 splat = exp(-dot(p, p) / radius) * color;
  vec3 base = texture(uTarget, vUv).xyz;
  outColor = vec4(base + splat, 1.0);
}`;

const FS_ADVECTION = `
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 texelSize;
uniform float dt;
uniform float dissipation;
void main () {
  vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * texelSize;
  vec4 result = texture(uSource, coord);
  float decay = 1.0 + dissipation * dt;
  outColor = result / decay;
}`;

const FS_DIVERGENCE = `
uniform sampler2D uVelocity;
void main () {
  float L = texture(uVelocity, vL).x;
  float R = texture(uVelocity, vR).x;
  float T = texture(uVelocity, vT).y;
  float B = texture(uVelocity, vB).y;
  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) { L = -C.x; }
  if (vR.x > 1.0) { R = -C.x; }
  if (vT.y > 1.0) { T = -C.y; }
  if (vB.y < 0.0) { B = -C.y; }
  float div = 0.5 * (R - L + T - B);
  outColor = vec4(div, 0.0, 0.0, 1.0);
}`;

const FS_CURL = `
uniform sampler2D uVelocity;
void main () {
  float L = texture(uVelocity, vL).y;
  float R = texture(uVelocity, vR).y;
  float T = texture(uVelocity, vT).x;
  float B = texture(uVelocity, vB).x;
  float vorticity = R - L - T + B;
  outColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
}`;

const FS_VORTICITY = `
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float curl;
uniform float dt;
void main () {
  float L = texture(uCurl, vL).x;
  float R = texture(uCurl, vR).x;
  float T = texture(uCurl, vT).x;
  float B = texture(uCurl, vB).x;
  float C = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= curl * C;
  force.y *= -1.0;
  vec2 velocity = texture(uVelocity, vUv).xy;
  velocity += force * dt;
  velocity = min(max(velocity, -1000.0), 1000.0);
  outColor = vec4(velocity, 0.0, 1.0);
}`;

const FS_PRESSURE = `
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main () {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  float divergence = texture(uDivergence, vUv).x;
  float pressure = (L + R + B + T - divergence) * 0.25;
  outColor = vec4(pressure, 0.0, 0.0, 1.0);
}`;

const FS_GRADIENT_SUBTRACT = `
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main () {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  vec2 velocity = texture(uVelocity, vUv).xy;
  velocity.xy -= vec2(R - L, T - B);
  outColor = vec4(velocity, 0.0, 1.0);
}`;

const FS_DISPLAY = `
uniform sampler2D uTexture;
uniform vec2 texelSize;
uniform float uTime;
void main () {
  vec3 c = texture(uTexture, vUv).rgb;
  vec3 lc = texture(uTexture, vL).rgb;
  vec3 rc = texture(uTexture, vR).rgb;
  vec3 tc = texture(uTexture, vT).rgb;
  vec3 bc = texture(uTexture, vB).rgb;
  float dx = length(rc) - length(lc);
  float dy = length(tc) - length(bc);
  vec3 n = normalize(vec3(dx, dy, 0.02));
  float diffuse = clamp(dot(n, vec3(0.0, 0.0, 1.0)) + 0.72, 0.72, 1.0);
  c *= diffuse;
  c = 1.0 - exp(-c * 1.25);
  c = pow(c, vec3(0.85));
  vec2 q = vUv - 0.5;
  float vig = 1.0 - smoothstep(0.32, 0.95, length(q));
  c *= mix(0.74, 1.0, vig);
  float g = fract(sin(dot(gl_FragCoord.xy + uTime * 60.0, vec2(12.9898, 78.233))) * 43758.5453);
  c += (g - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}`;

const DEFAULTS = {
  SIM_RESOLUTION: 128,
  DYE_RESOLUTION: 1024,
  DENSITY_DISSIPATION: 0.65,
  VELOCITY_DISSIPATION: 0.28,
  PRESSURE: 0.8,
  PRESSURE_ITERATIONS: 20,
  CURL: 28,
  SPLAT_RADIUS: 0.0022,
  SPLAT_FORCE: 6000,
};

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return shader;
}

function createProgram(gl, fragSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_HEAD + fragSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link failed: ${log}`);
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, u: uniforms, bind() { gl.useProgram(program); } };
}

function createFBO(gl, w, h, internalFormat, format, type, param) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, param);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, param);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);

  return {
    texture, fbo, width: w, height: h,
    texelSizeX: 1 / w, texelSizeY: 1 / h,
    attach(unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      return unit;
    },
  };
}

function createDoubleFBO(gl, w, h, internalFormat, format, type, param) {
  let fbo1 = createFBO(gl, w, h, internalFormat, format, type, param);
  let fbo2 = createFBO(gl, w, h, internalFormat, format, type, param);
  return {
    width: w, height: h,
    texelSizeX: 1 / w, texelSizeY: 1 / h,
    get read() { return fbo1; },
    set read(v) { fbo1 = v; },
    get write() { return fbo2; },
    set write(v) { fbo2 = v; },
    swap() { const t = fbo1; fbo1 = fbo2; fbo2 = t; },
  };
}

function disposeFBO(gl, fbo) {
  if (!fbo) return;
  gl.deleteFramebuffer(fbo.fbo);
  gl.deleteTexture(fbo.texture);
}

function disposeDouble(gl, d) {
  if (!d) return;
  disposeFBO(gl, d.read);
  disposeFBO(gl, d.write);
}

function getResolution(gl, base) {
  let aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
  if (aspect < 1) aspect = 1 / aspect;
  const min = Math.round(base);
  const max = Math.round(base * aspect);
  return gl.drawingBufferWidth > gl.drawingBufferHeight
    ? { width: max, height: min }
    : { width: min, height: max };
}

export class FluidSim {
  constructor(canvas, config = {}) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, depth: false, stencil: false, antialias: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('NO_WEBGL2');
    const floatExt = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    if (!floatExt) throw new Error('NO_FLOAT_FBO');

    this.canvas = canvas;
    this.gl = gl;
    this.config = { ...DEFAULTS, ...config };

    this.internalFormat = gl.RGBA16F;
    this.format = gl.RGBA;
    this.texType = gl.HALF_FLOAT;

    this.programs = {
      copy: createProgram(gl, FS_COPY),
      clear: createProgram(gl, FS_CLEAR),
      splat: createProgram(gl, FS_SPLAT),
      advection: createProgram(gl, FS_ADVECTION),
      divergence: createProgram(gl, FS_DIVERGENCE),
      curl: createProgram(gl, FS_CURL),
      vorticity: createProgram(gl, FS_VORTICITY),
      pressure: createProgram(gl, FS_PRESSURE),
      gradientSubtract: createProgram(gl, FS_GRADIENT_SUBTRACT),
      display: createProgram(gl, FS_DISPLAY),
    };

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);

    this.velocity = null;
    this.dye = null;
    this.divergence = null;
    this.curl = null;
    this.pressure = null;
    this.resize();
  }

  resize() {
    const canvas = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    let h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    const longest = Math.max(w, h);
    if (longest > 2880) {
      const k = 2880 / longest;
      w = Math.max(1, Math.floor(w * k));
      h = Math.max(1, Math.floor(h * k));
    }
    if (canvas.width === w && canvas.height === h && this.dye) return;
    canvas.width = w;
    canvas.height = h;
    this.initFramebuffers();
  }

  initFramebuffers() {
    const gl = this.gl;
    const C = this.config;
    disposeDouble(gl, this.velocity);
    disposeDouble(gl, this.dye);
    disposeDouble(gl, this.pressure);
    disposeFBO(gl, this.divergence);
    disposeFBO(gl, this.curl);

    const sim = getResolution(gl, C.SIM_RESOLUTION);
    const dye = getResolution(gl, C.DYE_RESOLUTION);
    const { internalFormat, format, texType } = this;

    this.velocity = createDoubleFBO(gl, sim.width, sim.height, internalFormat, format, texType, gl.LINEAR);
    this.dye = createDoubleFBO(gl, dye.width, dye.height, internalFormat, format, texType, gl.LINEAR);
    this.divergence = createFBO(gl, sim.width, sim.height, internalFormat, format, texType, gl.NEAREST);
    this.curl = createFBO(gl, sim.width, sim.height, internalFormat, format, texType, gl.NEAREST);
    this.pressure = createDoubleFBO(gl, sim.width, sim.height, internalFormat, format, texType, gl.NEAREST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  clear() {
    const gl = this.gl;
    const targets = [this.velocity.read, this.velocity.write, this.dye.read, this.dye.write, this.pressure.read, this.pressure.write, this.divergence, this.curl];
    gl.clearColor(0, 0, 0, 1);
    for (const f of targets) {
      if (!f) continue;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.viewport(0, 0, f.width, f.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  blit(target) {
    const gl = this.gl;
    if (target == null) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    } else {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  splat(x, y, dx, dy, color) {
    const gl = this.gl;
    const P = this.programs.splat;
    gl.bindVertexArray(this.vao);
    P.bind();
    gl.uniform1i(P.u.uTarget, 0);
    gl.uniform1f(P.u.aspectRatio, this.canvas.width / this.canvas.height);
    gl.uniform2f(P.u.point, x, y);
    gl.uniform1f(P.u.radius, this.config.SPLAT_RADIUS);

    this.velocity.read.attach(0);
    gl.uniform3f(P.u.color, dx, dy, 0);
    this.blit(this.velocity.write);
    this.velocity.swap();

    this.dye.read.attach(0);
    gl.uniform3f(P.u.color, color[0], color[1], color[2]);
    this.blit(this.dye.write);
    this.dye.swap();
  }

  step(dt) {
    const gl = this.gl;
    const C = this.config;
    const P = this.programs;
    const vel = this.velocity;
    const dye = this.dye;
    const curl = this.curl;
    const div = this.divergence;
    const pressure = this.pressure;
    const tx = vel.texelSizeX;
    const ty = vel.texelSizeY;

    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);

    P.curl.bind();
    gl.uniform2f(P.curl.u.texelSize, tx, ty);
    gl.uniform1i(P.curl.u.uVelocity, vel.read.attach(0));
    this.blit(curl);

    P.vorticity.bind();
    gl.uniform2f(P.vorticity.u.texelSize, tx, ty);
    gl.uniform1i(P.vorticity.u.uVelocity, vel.read.attach(0));
    gl.uniform1i(P.vorticity.u.uCurl, curl.attach(1));
    gl.uniform1f(P.vorticity.u.curl, C.CURL);
    gl.uniform1f(P.vorticity.u.dt, dt);
    this.blit(vel.write);
    vel.swap();

    P.divergence.bind();
    gl.uniform2f(P.divergence.u.texelSize, tx, ty);
    gl.uniform1i(P.divergence.u.uVelocity, vel.read.attach(0));
    this.blit(div);

    P.clear.bind();
    gl.uniform1i(P.clear.u.uTexture, pressure.read.attach(0));
    gl.uniform1f(P.clear.u.value, C.PRESSURE);
    this.blit(pressure.write);
    pressure.swap();

    P.pressure.bind();
    gl.uniform2f(P.pressure.u.texelSize, tx, ty);
    gl.uniform1i(P.pressure.u.uDivergence, div.attach(1));
    for (let i = 0; i < C.PRESSURE_ITERATIONS; i++) {
      gl.uniform1i(P.pressure.u.uPressure, pressure.read.attach(0));
      this.blit(pressure.write);
      pressure.swap();
    }

    P.gradientSubtract.bind();
    gl.uniform2f(P.gradientSubtract.u.texelSize, tx, ty);
    gl.uniform1i(P.gradientSubtract.u.uPressure, pressure.read.attach(0));
    gl.uniform1i(P.gradientSubtract.u.uVelocity, vel.read.attach(1));
    this.blit(vel.write);
    vel.swap();

    P.advection.bind();
    gl.uniform2f(P.advection.u.texelSize, tx, ty);
    gl.uniform1f(P.advection.u.dt, dt);
    gl.uniform1i(P.advection.u.uVelocity, vel.read.attach(0));
    gl.uniform1i(P.advection.u.uSource, vel.read.attach(0));
    gl.uniform1f(P.advection.u.dissipation, C.VELOCITY_DISSIPATION);
    this.blit(vel.write);
    vel.swap();

    gl.uniform2f(P.advection.u.texelSize, tx, ty);
    gl.uniform1i(P.advection.u.uVelocity, vel.read.attach(0));
    gl.uniform1i(P.advection.u.uSource, dye.read.attach(1));
    gl.uniform1f(P.advection.u.dissipation, C.DENSITY_DISSIPATION);
    this.blit(dye.write);
    dye.swap();
  }

  render(time) {
    const gl = this.gl;
    const P = this.programs.display;
    const dye = this.dye;
    gl.bindVertexArray(this.vao);
    P.bind();
    gl.uniform1i(P.u.uTexture, dye.read.attach(0));
    gl.uniform2f(P.u.texelSize, dye.texelSizeX, dye.texelSizeY);
    gl.uniform1f(P.u.uTime, time);
    this.blit(null);
  }
}
