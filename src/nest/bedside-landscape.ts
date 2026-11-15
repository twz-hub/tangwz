import * as THREE from 'three'

import { makeCanvasTexture } from './helpers.ts'

type Painter = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  night: boolean,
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

/** Shared silhouettes keep the view recognizable as daylight fades. */
export const paintBedsideLandscape: Painter = (ctx, w, h, night) => {
  const polygon = (color: string, points: number[][]) => POLYGON(ctx, color, points, w, h)
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  const skyColors = night ? ['#122741', '#365575', '#849fb2'] : ['#609cc8', '#acd2e7', '#e3eff2']
  skyColors.forEach((color, index) => sky.addColorStop(index / 2, color))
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
  polygon(night ? '#4e6982' : '#a1becd', [
    [0, 0.67], [0.14, 0.5], [0.29, 0.59], [0.43, 0.43], [0.6, 0.59],
    [0.75, 0.48], [1, 0.64], [1, 1], [0, 1],
  ])
  const peaks = [
    [0.11, 0.4, 0.33],
    [0.82, 0.36, 0.36],
    [0.47, 0.18, 0.45],
  ]
  const rock = night ? '#354c63' : '#566c7a'
  const shade = night ? '#7d9ab5' : '#9cb9cd'
  const snow = night ? '#c8d9e6' : '#f4f8f8'
  const snowShade = night ? '#a1bacf' : '#d4e4ec'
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
  polygon(night ? '#243e51' : '#486568', [
    [0, 0.94], [0.16, 0.87], [0.33, 0.94], [0.57, 0.88], [0.8, 0.95], [1, 0.87],
    [1, 1], [0, 1],
  ])
}

export function createBedsideLandscape(): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } {
  return {
    day: makeCanvasTexture((ctx, w, h) => paintBedsideLandscape(ctx, w, h, false), 768, 768),
    night: makeCanvasTexture((ctx, w, h) => paintBedsideLandscape(ctx, w, h, true), 768, 768),
  }
}
