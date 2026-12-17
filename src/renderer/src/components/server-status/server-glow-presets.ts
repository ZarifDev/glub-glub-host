import type { ServerGlowState } from './server-glow-states'
import type { ServerGlowTuning } from './server-glow-tuning'

export const DEFAULT_SERVER_GLOW_PRESETS = {
  idle: {
    playback: 'loop', speed: 0, morphSpeed: 163.97783877070538, direction: 268.134,
    shape: 3188, turbulence: 350, drift: 3395, size: 174, stretch: 25, formAngle: 130.134,
    definition: 20, softness: 81930, color: 1326, yellow: 185, saturation: 75, position: 90, pointer: 100, baseWarp: 0.16,
    palette: { backdrop: '#3d3945', ambient: '#3d3945', crest: '#242128', light: '#3d3945', cool: '#665969', warm: '#242128' }
  },
  preparing: {
    playback: 'loop', speed: 0, morphSpeed: 267.8664847227488, direction: 268.134,
    shape: 3188, turbulence: 350, drift: 3395, size: 324, stretch: 25, formAngle: 130.134,
    definition: 0, softness: 81930, color: 1326, yellow: 185, saturation: 100, position: 90, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#242128', ambient: '#7e50b9', crest: '#242128', light: '#358ce9', cool: '#1b171c', warm: '#242128' }
  },
  starting: {
    playback: 'loop', speed: 130.95238095238096, morphSpeed: 558.7546933884705, direction: 268.134,
    shape: 2243, turbulence: 1585, drift: 3395, size: 799, stretch: 25, formAngle: 130.134,
    definition: 0, softness: 81930, color: 1326, yellow: 155, saturation: 100, position: 67, pointer: 100, baseWarp: 0.16,
    palette: { backdrop: '#3b6ac9', ambient: '#30e8d3', crest: '#3fd9cf', light: '#ffb30f', cool: '#486ec7', warm: '#eeff05' }
  },
  open: {
    playback: 'continuous', speed: 142.14285714285714, morphSpeed: 540.4910694301012, direction: 1.407,
    shape: 765, turbulence: 815, drift: 960, size: 110, stretch: 85, formAngle: 12.407418527400743,
    definition: 0, softness: 25, color: 55, yellow: 590, saturation: 180, position: 60, pointer: 100, baseWarp: 0.065,
    palette: { backdrop: '#088d96', ambient: '#01ad90', crest: '#40b563', light: '#54d44a', cool: '#00e7d4', warm: '#c7ec42' }
  },
  stopping: {
    playback: 'continuous', speed: 125.00000000000001, morphSpeed: 615.0207840360971, direction: -185,
    shape: 2243, turbulence: 1460, drift: 3395, size: 274, stretch: 25, formAngle: 130.134,
    definition: 5, softness: 81930, color: 1326, yellow: 185, saturation: 100, position: 90, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#242128', ambient: '#eb002f', crest: '#6d2643', light: '#ec2727', cool: '#880c37', warm: '#bb2543' }
  },
  downloading: {
    playback: 'continuous', speed: 172.61904761904762, morphSpeed: 558.7546933884705, direction: 222.134,
    shape: 2243, turbulence: 1460, drift: 3395, size: 274, stretch: 25, formAngle: 130.134,
    definition: 5, softness: 81930, color: 1326, yellow: 185, saturation: 509.99999999999994, position: 90, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#4c4171', crest: '#0d83a0', light: '#2e7a7f', cool: '#5048c7', warm: '#5c99c7' }
  },
  uploading: {
    playback: 'continuous', speed: 172.61904761904762, morphSpeed: 558.7546933884705, direction: 63,
    shape: 2233, turbulence: 1689.9999999999998, drift: 3150, size: 274, stretch: 25, formAngle: 130.134,
    definition: 5, softness: 81930, color: 1326, yellow: 185, saturation: 509.99999999999994, position: 90, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#4c4171', ambient: '#075ac9', crest: '#0d83a0', light: '#2e7a7f', cool: '#5048c7', warm: '#5c99c7' }
  },
  backup: {
    playback: 'loop', speed: 142.85714285714286, morphSpeed: 558.7546933884705, direction: 268.134,
    shape: 2243, turbulence: 1585, drift: 3395, size: 469.00000000000006, stretch: 25, formAngle: 130.134,
    definition: 0, softness: 81930, color: 1326, yellow: 185, saturation: 100, position: 62, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#20153c', ambient: '#3107ca', crest: '#25d0cd', light: '#2e7a7f', cool: '#5048c7', warm: '#5c99c7' }
  },
  lookup: {
    playback: 'loop', speed: 142.85714285714286, morphSpeed: 558.7546933884705, direction: 268.134,
    shape: 2243, turbulence: 1585, drift: 3395, size: 219, stretch: 25, formAngle: 130.134,
    definition: 0, softness: 81930, color: 1326, yellow: 185, saturation: 500, position: 56, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#4c4171', ambient: '#3107ca', crest: '#0d83a0', light: '#2e7a7f', cool: '#5048c7', warm: '#5c99c7' }
  },
  unavailable: {
    playback: 'loop', speed: 0, morphSpeed: 267.8664847227488, direction: 268.134,
    shape: 3188, turbulence: 350, drift: 3395, size: 324, stretch: 25, formAngle: 130.134,
    definition: 0, softness: 81930, color: 1326, yellow: 185, saturation: 60, position: 90, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#242128', ambient: '#f10909', crest: '#242128', light: '#baae2c', cool: '#1b171c', warm: '#441a08' }
  },
  error: {
    playback: 'loop', speed: 0, morphSpeed: 267.8664847227488, direction: 268.134,
    shape: 3188, turbulence: 350, drift: 3395, size: 389, stretch: 25, formAngle: 130.134,
    definition: 0, softness: 81930, color: 1421, yellow: 185, saturation: 100, position: 48, pointer: 95, baseWarp: 0.16,
    palette: { backdrop: '#242128', ambient: '#cd3a0a', crest: '#242128', light: '#e2031a', cool: '#1b171c', warm: '#392f46' }
  },
} satisfies Record<ServerGlowState, ServerGlowTuning>
