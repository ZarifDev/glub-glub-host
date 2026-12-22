import { GLOW_FIELD_PERIOD } from './server-glow-flow'

const VERTEX_SHADER = `
  attribute vec2 position;
  varying mediump vec2 point;

  void main() {
    point = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const FRAGMENT_SHADER = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  varying mediump vec2 point;
  uniform vec3 palette[6];
  uniform float morphPhase;
  uniform float loopTravelPhase;
  uniform float warp;
  uniform vec3 pointer;
  uniform vec2 travel;
  uniform vec2 travelAxis;
  uniform float organicMix;
  uniform float aspectRatio;
  uniform vec4 effects[3];

  float cellValue(vec2 cell) {
    vec2 seed = mod(cell, ${GLOW_FIELD_PERIOD}.0);
    return fract(sin(dot(seed, vec2(41.7, 73.9))) * 4375.45);
  }

  float field(vec2 position) {
    vec2 cell = floor(position);
    vec2 local = fract(position);
    vec2 weight = local * local * local * (local * (local * 6.0 - 15.0) + 10.0);
    return mix(
      mix(cellValue(cell), cellValue(cell + vec2(1.0, 0.0)), weight.x),
      mix(cellValue(cell + vec2(0.0, 1.0)), cellValue(cell + vec2(1.0, 1.0)), weight.x),
      weight.y
    );
  }

  float glow(vec2 position, vec2 center, vec2 radius, mat2 rotation) {
    vec2 separation = (rotation * (position - center)) / radius;
    return exp(-dot(separation, separation));
  }

  float movingField(vec2 samplePoint, vec2 across, vec2 morphOffset, float reach, float turbulence) {
    // Keep both layers attached to the same flow. Deformation only moves them across it.
    float bend = field(samplePoint + morphOffset) - 0.5;
    vec2 curve = across * bend;
    vec2 curvedPoint = samplePoint + curve * reach;
    float body = field(curvedPoint);
    if (turbulence <= 0.0) return body;

    vec2 wispsPoint = (curvedPoint + curve * turbulence * 0.18) * vec2(2.0, 3.0) + vec2(4.5, 7.2);
    float wisps = field(wispsPoint) - 0.5;
    return clamp(body + wisps * turbulence, 0.0, 1.0);
  }

  float movingShapes(vec2 shapePoint, float stretch, float drift) {
    vec2 morphDirection = vec2(cos(morphPhase), sin(morphPhase));
    vec2 morphOffset = vec2(8.3, 5.7) + morphDirection * 0.75;
    float reach = (warp / (0.3 + warp)) * (0.3 + 0.20 * drift);
    float turbulence = 0.68 * effects[2].z / (0.6 + effects[2].z);
    vec2 across = vec2(-travelAxis.y, travelAxis.x);
    vec2 fieldScale = vec2(1.0 / stretch, 1.0);
    vec2 travelingPoint = shapePoint - travel;
    if (organicMix >= 0.999) return movingField(travelingPoint, across * fieldScale, morphOffset, reach, turbulence);

    vec2 loopDirection = vec2(cos(loopTravelPhase), sin(loopTravelPhase));
    vec2 loopPoint = shapePoint - (travelAxis * loopDirection.x + across * loopDirection.y) * fieldScale * 0.8;
    vec2 loopNormal = travelAxis * loopDirection.x + across * loopDirection.y;
    float loopShapes = movingField(loopPoint, loopNormal * fieldScale, morphOffset, reach, turbulence);
    if (organicMix <= 0.001) return loopShapes;

    return mix(loopShapes, movingField(travelingPoint, across * fieldScale, morphOffset, reach, turbulence), organicMix);
  }

  float shapeOpacity(float fieldValue, float definition) {
    float edgeWidth = mix(0.55, 0.035, definition / (0.8 + definition));
    return smoothstep(0.56 - edgeWidth, 0.56 + edgeWidth, fieldValue);
  }

  void main() {
    vec4 colorEffects = effects[0];
    vec3 shapeEffects = effects[1].xyz;
    float shift = shapeEffects.x - 0.76;
    float motionMask = mix(0.35, 1.0, smoothstep(shapeEffects.x - 0.48, shapeEffects.x + 0.10, point.x));
    float drift = shapeEffects.z / (1.0 + shapeEffects.z);

    vec2 offset = point - pointer.xy;
    vec2 viewScale = vec2(aspectRatio, 1.0);
    vec2 pointerDistance = offset * viewScale;
    vec2 flow = point + offset * exp(-dot(pointerDistance, pointerDistance) * 8.0) * pointer.z * motionMask;

    float spread = mix(0.24, 1.0, smoothstep(0.12 + shift, 0.75 + shift, point.x));
    vec3 color = mix(palette[0], palette[1], smoothstep(0.12, 0.75, point.x));
    float size = 0.35 + 0.65 * effects[1].w;
    float stretch = 0.45 + 0.55 * effects[2].x;
    float tilt = effects[2].y;
    mat2 rotation = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt));
    vec2 shapeFrequency = vec2(1.0 / stretch, 1.0) * (3.0 / size);
    vec2 centeredPoint = (flow - vec2(0.5 + shift, 0.5)) * viewScale;
    vec2 shapePoint = (rotation * centeredPoint) * shapeFrequency;
    float shapeField = movingShapes(shapePoint, stretch, drift);
    float softness = shapeEffects.y / (0.65 + shapeEffects.y);
    float haloStrength = softness * 0.55;
    float haloStart = mix(0.56, 0.07, softness);
    color = mix(color, palette[2], haloStrength * spread * smoothstep(haloStart, 1.0, shapeField));
    color = mix(color, palette[3], haloStrength * spread * smoothstep(haloStart, 1.0, 1.0 - shapeField));
    float crest = shapeOpacity(shapeField, colorEffects.x);
    float light = shapeOpacity(1.0 - shapeField, colorEffects.x);
    color = mix(color, palette[2], spread * crest);
    color = mix(color, palette[3], spread * mix(0.32, 0.82, point.x) * light);

    float cool = smoothstep(-0.14, 0.82, flow.y - (0.52 + 0.22 * sin(tilt)) * flow.x);
    float warm = 1.0 - cool;
    float chroma = colorEffects.y * smoothstep(0.28 + shift, 0.93 + shift, point.x);
    color = mix(color, palette[4], 0.78 * (1.0 - exp(-chroma * cool * crest)));
    color = mix(color, palette[5], 0.48 * (1.0 - exp(-chroma * colorEffects.z * warm * light)));
    color = mix(color, palette[0], 0.38 * glow(point, vec2(0.06, 0.94), vec2(0.42, 0.85), mat2(1.0)));

    float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = clamp(mix(vec3(luminance), color, colorEffects.w), 0.0, 1.0);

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
  console.warn('Shader do gradiente não compilou', gl.getShaderInfoLog(shader))
  gl.deleteShader(shader)
  return undefined
}

interface GlowFrame {
  palette: Float32Array
  morphPhase: number
  loopTravelPhase: number
  warp: number
  pointer: Float32Array
  effects: Float32Array
  travel: readonly [number, number]
  travelAxis: readonly [number, number]
  organicMix: number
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
    console.warn('Programa do gradiente não vinculou', gl.getProgramInfoLog(program))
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
  const morphPhaseUniform = gl.getUniformLocation(program, 'morphPhase')
  const loopTravelPhaseUniform = gl.getUniformLocation(program, 'loopTravelPhase')
  const warpUniform = gl.getUniformLocation(program, 'warp')
  const pointerUniform = gl.getUniformLocation(program, 'pointer')
  const effectsUniform = gl.getUniformLocation(program, 'effects[0]')
  const travelUniform = gl.getUniformLocation(program, 'travel')
  const travelAxisUniform = gl.getUniformLocation(program, 'travelAxis')
  const organicMixUniform = gl.getUniformLocation(program, 'organicMix')
  const aspectRatioUniform = gl.getUniformLocation(program, 'aspectRatio')

  // The program keeps the last frame's values, so this alone paints the same picture at the current size.
  const redraw = (): void => {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform1f(aspectRatioUniform, canvas.width / Math.max(1, canvas.height))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  return {
    draw({ palette, morphPhase, loopTravelPhase, warp, pointer, effects, travel, travelAxis, organicMix }: GlowFrame) {
      gl.uniform3fv(paletteUniform, palette)
      gl.uniform1f(morphPhaseUniform, morphPhase)
      gl.uniform1f(loopTravelPhaseUniform, loopTravelPhase)
      gl.uniform1f(warpUniform, warp)
      gl.uniform3fv(pointerUniform, pointer)
      gl.uniform4fv(effectsUniform, effects)
      gl.uniform2f(travelUniform, ...travel)
      gl.uniform2f(travelAxisUniform, ...travelAxis)
      gl.uniform1f(organicMixUniform, organicMix)
      redraw()
    },
    redraw,
    dispose
  }
}
