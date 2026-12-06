/*
 * THE VISUALIZER'S SCENE (openspec: media-captions). An original WebGL feedback loop in the MilkDrop manner, none
 * of its code or presets: every frame the last frame is drawn again slightly zoomed, turned and faded, and a
 * ring is inked over it in the theme's visualizer colours (--viz-1 … --viz-6), moving one step along them every
 * twenty seconds or so with a slow crossfade, up the arc and back down, so each change is to a neighbouring hue. With an analyser (hosted audio the page can read) the
 * ring and the warp follow the low, middle and high bands; without one they follow a slow clock, so the scene
 * still moves. Paused audio lets it drift; reduced motion keeps it near still.
 */

export interface SceneLevels { bass: number; mid: number; treble: number; level: number }
export interface SceneOptions {
  colors: [number, number, number][]   /* the palette, in order (RGB, 0..1): at least one */
  levels: () => SceneLevels | null      /* null: no audio to read, the clock drives it */
  playing: () => boolean
  reducedMotion: () => boolean
}
export interface Scene { dispose(): void; resize(): void }

const VERTEX = `attribute vec2 p; varying vec2 uv; void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`
const FEEDBACK = `precision mediump float;
uniform sampler2D prev; uniform vec2 res; uniform float t, bass, mid, treble, level, motion;
uniform vec3 c1, c2, c3; varying vec2 uv;
void main(){
  float aspect = res.x / res.y;
  vec2 p = uv - 0.5; p.x *= aspect;
  float r = length(p); float a = atan(p.y, p.x);
  float zoom = 1.0 - (0.010 + 0.030 * bass) * motion;
  float rot = (0.003 + 0.012 * mid * sin(t * 0.31)) * motion;
  vec2 q = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * (p * zoom);
  q += 0.0035 * motion * vec2(sin(q.y * 7.0 + t * 0.9), cos(q.x * 6.0 + t * 1.2));
  q.x /= aspect;
  vec3 old = texture2D(prev, q + 0.5).rgb * (0.965 - 0.025 * treble);
  float wob = (0.028 * sin(a * 5.0 + t * 1.6) * (0.35 + mid) + 0.018 * sin(a * 9.0 - t * 2.2) * treble) * motion;
  float ring = 0.20 + 0.07 * bass + wob;
  float line = smoothstep(0.011, 0.0, abs(r - ring));
  vec3 col = mix(c1, c2, 0.5 + 0.5 * sin(a * 2.0 + t * 0.4));
  col = mix(col, c3, 0.15 + 0.15 * sin(t * 0.21));
  /* trails fade but never build past the ink's own colour: adding frame on frame would burn to white */
  vec3 ink = col * line * min(1.0, 0.6 + 0.8 * level);
  vec3 glow = col * 0.012 * smoothstep(0.5, 0.0, r) * level;
  gl_FragColor = vec4(max(old, ink) + glow * (1.0 - old), 1.0);
}`
const DISPLAY = `precision mediump float;
uniform sampler2D img; uniform vec2 res; varying vec2 uv;
void main(){
  vec3 c = texture2D(img, uv).rgb;
  vec2 d = uv - 0.5; d.x *= res.x / res.y;
  float v = smoothstep(0.95, 0.25, length(d));
  gl_FragColor = vec4(mix(vec3(0.02, 0.02, 0.03), c, 0.35 + 0.65 * v), 1.0);
}`

function compile(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram {
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('visualizer shader: ' + gl.getShaderInfoLog(s))
    return s
  }
  const prog = gl.createProgram()!
  gl.attachShader(prog, make(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('visualizer program: ' + gl.getProgramInfoLog(prog))
  return prog
}

type RGB = [number, number, number]
const HOLD = 20, FADE = 5   /* seconds on a colour, of which the last few cross to the next */
const mixRGB = (a: RGB, b: RGB, f: number): RGB => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
/* up the palette and back down: 0 1 2 … n-1 n-2 … 1, then again */
function stepOf(palette: RGB[], k: number): RGB {
  const n = palette.length
  if (n < 2) return palette[0]
  const cycle = 2 * (n - 1), i = ((k % cycle) + cycle) % cycle
  return palette[i < n ? i : cycle - i]
}
/* the scene's three inks at a moment: the current colour, the one after it, and a paler current for highlights */
export function paletteAt(palette: RGB[], seconds: number): [RGB, RGB, RGB] {
  const k = Math.floor(seconds / HOLD)
  const into = seconds - k * HOLD
  const x = Math.max(0, (into - (HOLD - FADE)) / FADE)
  const f = x * x * (3 - 2 * x)
  const c1 = mixRGB(stepOf(palette, k), stepOf(palette, k + 1), f)
  const c2 = mixRGB(stepOf(palette, k + 1), stepOf(palette, k + 2), f)
  return [c1, c2, mixRGB(c1, [1, 1, 1], 0.4)]
}

/* the clock's stand-in for audio: slow, uneven, never still */
export function clockLevels(t: number, playing: boolean): SceneLevels {
  const k = playing ? 1 : 0.35
  const bass = (0.32 + 0.22 * Math.sin(t * 1.07) * Math.sin(t * 0.37)) * k
  const mid = (0.3 + 0.2 * Math.sin(t * 0.71 + 1.3)) * k
  const treble = (0.22 + 0.15 * Math.sin(t * 1.9 + 0.4)) * k
  return { bass, mid, treble, level: (bass + mid + treble) / 3 }
}

/* an analyser's bands as 0..1 */
export function analyserLevels(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): SceneLevels {
  analyser.getByteFrequencyData(buffer)
  const band = (from: number, to: number) => { let s = 0; for (let i = from; i < to; i++) s += buffer[i]; return s / ((to - from) * 255) }
  const n = buffer.length
  const bass = band(0, Math.max(2, Math.floor(n * 0.06))), mid = band(Math.floor(n * 0.06), Math.floor(n * 0.35)), treble = band(Math.floor(n * 0.35), n)
  return { bass, mid, treble, level: Math.min(1, bass * 0.5 + mid * 0.35 + treble * 0.15) * 1.4 }
}

/* null when the browser refuses WebGL: the caller shows its still ground instead */
export function createScene(canvas: HTMLCanvasElement, options: SceneOptions): Scene | null {
  const maybe = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' }) as WebGLRenderingContext | null
  if (!maybe) return null
  const gl: WebGLRenderingContext = maybe
  let feedback: WebGLProgram, display: WebGLProgram
  try { feedback = compile(gl, VERTEX, FEEDBACK); display = compile(gl, VERTEX, DISPLAY) } catch (reason) { console.error(reason); return null }
  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)

  let targets: { tex: WebGLTexture; fb: WebGLFramebuffer }[] = []
  let w = 0, h = 0
  const target = () => {
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const fb = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT)
    return { tex, fb }
  }
  function resize() {
    const rect = canvas.getBoundingClientRect()
    /* the scene is soft by nature: at most 1.5 device pixels a pixel and 1280 across */
    const scale = Math.min(window.devicePixelRatio || 1, 1.5)
    const nw = Math.max(64, Math.min(1280, Math.round(rect.width * scale)))
    const nh = Math.max(36, Math.round(nw * (rect.height / Math.max(1, rect.width))))
    if (nw === w && nh === h) return
    w = nw; h = nh; canvas.width = w; canvas.height = h
    for (const t of targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb) }
    targets = [target(), target()]
  }
  resize()

  const draw = (prog: WebGLProgram) => {
    gl.useProgram(prog)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  const u = (prog: WebGLProgram, name: string) => gl.getUniformLocation(prog, name)
  let frame = 0, at = 0, wall = Math.random() * HOLD, last = performance.now(), visible = true, motion = 1
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting) }) : null
  io?.observe(canvas)
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null
  ro?.observe(canvas)

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    if (!visible || document.hidden) { last = now; return }
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    const playing = options.playing()
    const still = options.reducedMotion()
    const want = still ? 0.12 : playing ? 1 : 0.35
    motion += (want - motion) * Math.min(1, dt * 2)
    at += dt * (still ? 0.25 : 1)
    wall += dt
    const lv = options.levels() ?? clockLevels(at, playing)
    const [c1, c2, c3] = paletteAt(options.colors, wall)
    const [read, write] = targets
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fb)
    gl.viewport(0, 0, w, h)
    gl.useProgram(feedback)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, read.tex)
    gl.uniform1i(u(feedback, 'prev'), 0)
    gl.uniform2f(u(feedback, 'res'), w, h)
    gl.uniform1f(u(feedback, 't'), at)
    gl.uniform1f(u(feedback, 'bass'), lv.bass)
    gl.uniform1f(u(feedback, 'mid'), lv.mid)
    gl.uniform1f(u(feedback, 'treble'), lv.treble)
    gl.uniform1f(u(feedback, 'level'), still ? Math.min(lv.level, 0.4) : lv.level)
    gl.uniform1f(u(feedback, 'motion'), motion)
    gl.uniform3f(u(feedback, 'c1'), ...c1)
    gl.uniform3f(u(feedback, 'c2'), ...c2)
    gl.uniform3f(u(feedback, 'c3'), ...c3)
    draw(feedback)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.useProgram(display)
    gl.bindTexture(gl.TEXTURE_2D, write.tex)
    gl.uniform1i(u(display, 'img'), 0)
    gl.uniform2f(u(display, 'res'), w, h)
    draw(display)
    targets = [write, read]
  }
  frame = requestAnimationFrame(tick)

  return {
    resize,
    dispose() {
      cancelAnimationFrame(frame)
      io?.disconnect(); ro?.disconnect()
      for (const t of targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb) }
      gl.deleteProgram(feedback); gl.deleteProgram(display); gl.deleteBuffer(quad)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
