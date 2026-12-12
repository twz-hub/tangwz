import * as THREE from 'three'

import { makeCanvasTexture } from './helpers.ts'
import type { RoomPhase } from './room-atmosphere.ts'

export interface BedsideLandscape {
  /** Compatibility aliases; these reference the same objects as phases.day/night. */
  day: THREE.CanvasTexture
  night: THREE.CanvasTexture
  phases: Record<RoomPhase, THREE.CanvasTexture>
}

const PALETTES = {
  dawn: {
    sky: ['#708da9', '#e2b9aa', '#f4dfc4'], ridge: '#a8a6b6', rock: '#686b7c',
    shade: '#bdacbb', snow: '#fff0dc', snowShade: '#d6ccdc', foreground: '#626c72',
  },
  day: {
    sky: ['#609cc8', '#acd2e7', '#e3eff2'], ridge: '#a1becd', rock: '#566c7a',
    shade: '#9cb9cd', snow: '#f4f8f8', snowShade: '#d4e4ec', foreground: '#486568',
  },
  dusk: {
    sky: ['#696d94', '#d5a5ac', '#efc4a6'], ridge: '#9c92aa', rock: '#5c6079',
    shade: '#a995b3', snow: '#f5d9d1', snowShade: '#c8b6cc', foreground: '#4b5668',
  },
  night: {
    sky: ['#122741', '#365575', '#849fb2'], ridge: '#4e6982', rock: '#354c63',
    shade: '#7d9ab5', snow: '#c8d9e6', snowShade: '#a1bacf', foreground: '#243e51',
  },
} as const

type Painter = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  phase: boolean | RoomPhase,
) => void

const POLYGON = (ctx: CanvasRenderingContext2D, color: string, points: number[][], w: number, h: number) => {
  ctx.fillStyle = color
  ctx.beginPath()
  points.forEach(([x, y], index) => {
    if (index) ctx.lineTo(x! * w, y! * h)
    else ctx.moveTo(x! * w, y! * h)
  })
  ctx.closePath()
  ctx.fill()
}

/** Fictional offline landscape, not a live camera or observed weather.
 * Shared silhouettes keep the view recognizable as daylight fades; the separate
 * seasonal illustration adds no variants to this four-map texture budget.
 */
export const paintBedsideLandscape: Painter = (ctx, w, h, phase) => {
  const name = typeof phase === 'boolean' ? phase ? 'night' : 'day' : phase
  const night = name === 'night'
  const palette = PALETTES[name]
  const polygon = (color: string, points: number[][]) => POLYGON(ctx, color, points, w, h)
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  palette.sky.forEach((color, index) => sky.addColorStop(index / 2, color))
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)

  if (night) {
    const moonGlow = ctx.createRadialGradient(w * 0.78, h * 0.14, 0, w * 0.78, h * 0.14, w * 0.2)
    moonGlow.addColorStop(0, 'rgba(226,238,247,0.22)')
    moonGlow.addColorStop(1, 'rgba(226,238,247,0)')
    ctx.fillStyle = moonGlow
    ctx.fillRect(0, 0, w, h * 0.4)
    ctx.fillStyle = '#e5edf0'
    ctx.beginPath()
    ctx.arc(w * 0.78, h * 0.14, w * 0.035, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.25)'
    ctx.beginPath()
    ctx.ellipse(w * 0.68, h * 0.16, w * 0.16, h * 0.025, -0.1, 0, Math.PI * 2)
    ctx.fill()
  }

  // Haze and distant ridges separate the snow-covered foreground from the sky.
  polygon(palette.ridge, [
    [0, 0.67], [0.14, 0.5], [0.29, 0.59], [0.43, 0.43], [0.6, 0.59],
    [0.75, 0.48], [1, 0.64], [1, 1], [0, 1],
  ])
  const peaks = [
    [0.11, 0.4, 0.33],
    [0.82, 0.36, 0.36],
    [0.47, 0.18, 0.45],
  ]
  const { rock, shade, snow, snowShade } = palette
  for (const [peak, height, width] of peaks) {
    const x = peak!, y = height!, r = width!
    polygon(rock, [
      [x - r, 1], [x - r * 0.56, y + 0.33], [x - r * 0.2, y + 0.2],
      [x, y], [x + r * 0.19, y + 0.17], [x + r * 0.52, y + 0.41], [x + r, 1],
    ])
    // An irregular snowline avoids the repeated triangular cutouts of the old panorama.
    polygon(snow, [
      [x - r * 0.57, y + 0.35], [x - r * 0.2, y + 0.2], [x, y],
      [x + r * 0.19, y + 0.17], [x + r * 0.43, y + 0.37],
      [x + r * 0.27, y + 0.3], [x + r * 0.19, y + 0.48],
      [x + r * 0.04, y + 0.35], [x - r * 0.09, y + 0.5],
      [x - r * 0.24, y + 0.35], [x - r * 0.38, y + 0.46],
    ])
    polygon(shade, [
      [x, y], [x + r * 0.19, y + 0.17], [x + r * 0.43, y + 0.37],
      [x + r * 0.27, y + 0.3], [x + r * 0.19, y + 0.48],
      [x + r * 0.04, y + 0.35], [x + r * 0.02, y + 0.17],
    ])
    polygon(snowShade, [
      [x - r * 0.24, y + 0.35], [x - r * 0.09, y + 0.5],
      [x - r * 0.43, 0.94], [x - r * 0.27, 0.76], [x - r * 0.36, y + 0.45],
    ])
  }
  polygon(palette.foreground, [
    [0, 0.94], [0.16, 0.87], [0.33, 0.94], [0.57, 0.88], [0.8, 0.95], [1, 0.87],
    [1, 1], [0, 1],
  ])
}

export function createBedsideLandscape(): BedsideLandscape {
  const texture = (phase: RoomPhase) => makeCanvasTexture(
    (ctx, w, h) => paintBedsideLandscape(ctx, w, h, phase), 512, 512,
  )
  // Four 512² maps use fewer texels than the previous pair of 768² maps.
  // Build once; the scene blends two ordinary planes without repainting canvases.
  const phases = { dawn: texture('dawn'), day: texture('day'), dusk: texture('dusk'), night: texture('night') }
  return { day: phases.day, night: phases.night, phases }
}
