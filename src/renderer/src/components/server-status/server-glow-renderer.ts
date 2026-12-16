const VERTEX_SHADER = `
  attribute vec2 position;
  varying vec2 point;

  void main() {
    point = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec2 point;
  uniform vec3 palette[4];
  uniform float phase;
  uniform float warp;
  uniform vec3 pointer;

  float glow(vec2 position, vec2 center, vec2 radius) {
    vec2 distance = (position - center) / radius;
    return exp(-dot(distance, distance));
  }

  void main() {
    vec2 flow = point + warp * vec2(
      sin(point.y * 5.0 + phase + sin(point.x * 4.0 - phase)),
      sin(point.x * 5.0 - phase + cos(point.y * 4.0 + phase))
    );
    vec2 offset = point - pointer.xy;
    flow += offset * exp(-dot(offset, offset) * 13.0) * pointer.z;

    float spread = smoothstep(0.12, 0.75, point.x);
    vec3 color = mix(palette[0], palette[1], spread);
    color = mix(color, palette[2], spread * glow(flow, vec2(0.79, 0.44), vec2(0.47, 0.56)));
    color = mix(color, palette[3], smoothstep(0.30, 0.89, point.x) *
      glow(flow, vec2(1.01, 0.97), vec2(0.48, 0.71)));
    color = mix(color, palette[0], 0.38 * glow(point, vec2(0.06, 0.94), vec2(0.42, 0.85)));

    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    gl_FragColor = vec4(color + grain / 255.0, 1.0);
  }
`

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return undefined
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
  gl.deleteShader(shader)
  return undefined
}

export function createServerGlowRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: 'low-power'
  })
  if (!gl) return undefined

  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const dispose = () => {
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    if (vertex) gl.deleteShader(vertex)
    if (fragment) gl.deleteShader(fragment)
  }
  if (!vertex || !fragment || !program || !buffer) {
    dispose()
    return undefined
  }

  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose()
    return undefined
  }

  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  // One triangle covers the viewport without a seam in the gradient.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

  const paletteUniform = gl.getUniformLocation(program, 'palette[0]')
  const phaseUniform = gl.getUniformLocation(program, 'phase')
  const warpUniform = gl.getUniformLocation(program, 'warp')
  const pointerUniform = gl.getUniformLocation(program, 'pointer')

  return {
    draw(palette: Float32Array, phase: number, warp: number, pointer: Float32Array) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform3fv(paletteUniform, palette)
      gl.uniform1f(phaseUniform, phase)
      gl.uniform1f(warpUniform, warp)
      gl.uniform3fv(pointerUniform, pointer)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose
  }
}
