import { expect, it, vi } from 'vitest'
import { createServerGlowRenderer } from './server-glow-renderer'

it('keeps the CSS background when WebGL is unavailable', () => {
  const getContext = vi.fn(() => null)
  const canvas = { getContext } as unknown as HTMLCanvasElement
  expect(createServerGlowRenderer(canvas)).toBeUndefined()
  expect(getContext).toHaveBeenCalledWith('webgl', expect.objectContaining({ failIfMajorPerformanceCaveat: true }))
})

it('releases allocated resources when the shader program cannot link', () => {
  const shader = {}
  const program = {}
  const buffer = {}
  const gl = {
    createShader: vi.fn(() => shader),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    createProgram: vi.fn(() => program),
    createBuffer: vi.fn(() => buffer),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => false),
    getProgramInfoLog: vi.fn(() => 'Falha simulada'),
    deleteShader: vi.fn(),
    deleteProgram: vi.fn(),
    deleteBuffer: vi.fn()
  }
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement
  expect(createServerGlowRenderer(canvas)).toBeUndefined()
  expect(gl.deleteShader).toHaveBeenCalledTimes(2)
  expect(gl.deleteProgram).toHaveBeenCalledWith(program)
  expect(gl.deleteBuffer).toHaveBeenCalledWith(buffer)
})
