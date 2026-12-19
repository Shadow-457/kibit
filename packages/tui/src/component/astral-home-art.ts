import {
  Renderable,
  RGBA,
  type OptimizedBuffer,
  type RenderableOptions,
  type RenderContext,
} from "@opentui/core"
import { extend } from "@opentui/solid"
import { KIBIT_BITMAP, KIBIT_FONT_HEIGHT, KIBIT_LOGO_WIDTH, kibitColor } from "../logo"

// The astral home scene: a drifting starfield, glowing nebula, ringed planet,
// tumbling asteroids and shooting stars around the shimmering KIBIT wordmark.
const FPS = 30
const PERIOD = 180000
// The frame shown when animations are off.
const STILL = 9200
const UPPER_HALF = "▀".codePointAt(0)!

type RGB = readonly [number, number, number]
type Star = {
  x: number
  y: number
  depth: number
  phase: number
  speed: number
  color: RGB
  big: boolean
}
type Crater = { x: number; y: number; radius: number }
type Asteroid = {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  seed: number
  spin: number
  craters: Crater[]
}
type Meteor = {
  period: number
  offset: number
  x: number
  y: number
  vx: number
  vy: number
  length: number
  width: number
  color: RGB
}

const STAR_COLORS: RGB[] = [
  [255, 255, 255],
  [226, 232, 240],
  [203, 213, 225],
  [147, 197, 253],
  [96, 165, 250],
  [148, 163, 184],
]

function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const random = mulberry32(0x0a571a1d)

const STARS: Star[] = Array.from({ length: 46 }, () => {
  const depth = 0.3 + random() * 0.7
  return {
    x: random(),
    y: random(),
    depth,
    phase: random() * Math.PI * 2,
    speed: 0.0009 + random() * 0.0036,
    color: STAR_COLORS[Math.floor(random() * STAR_COLORS.length)]!,
    big: random() > 0.92,
  }
})

const METEORS: Meteor[] = [
  {
    period: 4700,
    offset: 0.08,
    x: 0.72,
    y: 0.06,
    vx: 0.36,
    vy: 0.9,
    length: 15,
    width: 1,
    color: [226, 232, 240],
  },
  {
    period: 6300,
    offset: 0.52,
    x: 0.18,
    y: 0.04,
    vx: 0.3,
    vy: 0.72,
    length: 12,
    width: 1,
    color: [147, 197, 253],
  },
]

const ASTEROIDS: Asteroid[] = [
  { x: 0.1, y: 0.3, vx: 0.000016, vy: 0.000004, radius: 2.8, seed: 1.7, spin: 0.00014, craters: [] },
  { x: 0.9, y: 0.72, vx: -0.000013, vy: -0.000003, radius: 2.3, seed: 4.1, spin: -0.00018, craters: [] },
  { x: 0.28, y: 0.86, vx: 0.000012, vy: -0.000005, radius: 3.0, seed: 2.6, spin: 0.00011, craters: [] },
  { x: 0.66, y: 0.18, vx: -0.000011, vy: 0.000003, radius: 2.0, seed: 5.9, spin: -0.00021, craters: [] },
].map((asteroid) => {
  const craters = Array.from({ length: 3 }, () => {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * 0.62
    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      radius: 0.12 + random() * 0.16,
    }
  })
  return { ...asteroid, craters }
})

const clamp = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value)
const smooth = (value: number) => {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}
const mixChannel = (a: number, b: number, amount: number) => a + (b - a) * amount

type Options = RenderableOptions<AstralHomeArtRenderable> & {
  animate?: boolean
  background?: RGBA
  primary?: RGBA
  ink?: RGBA
}

const put = (plane: Uint16Array, offset: number, color: RGBA) => {
  const source = color.buffer
  plane[offset] = source[0]!
  plane[offset + 1] = source[1]!
  plane[offset + 2] = source[2]!
  plane[offset + 3] = source[3]!
}

/**
 * Cel-shaded space scene drawn into its own frame buffer. Every terminal cell is an
 * upper-half block whose foreground and background carry two vertical subpixels,
 * giving a roughly square pixel canvas inside the character grid.
 */
export class AstralHomeArtRenderable extends Renderable {
  private elapsed: number
  private _animate: boolean
  private _background = RGBA.fromInts(0, 0, 0, 255)
  private _primary = RGBA.fromInts(125, 211, 252, 255)
  private _ink = RGBA.fromInts(255, 255, 255, 255)
  private readonly top = RGBA.fromInts(0, 0, 0, 255)
  private readonly bottom = RGBA.fromInts(0, 0, 0, 255)
  private red = new Float32Array(0)
  private green = new Float32Array(0)
  private blue = new Float32Array(0)
  private fieldKey = ""
  private drawnKey = ""

  constructor(ctx: RenderContext, options: Options = {}) {
    const animate = options.animate ?? true
    super(ctx, { ...options, animationFps: animate ? FPS : undefined, buffered: true })
    this._animate = animate
    this.elapsed = animate ? 0 : STILL
    if (options.background) this._background = options.background
    if (options.primary) this._primary = options.primary
    if (options.ink) this._ink = options.ink
  }

  set animate(value: boolean) {
    if (value === this._animate) return
    this._animate = value
    this.animationFps = value ? FPS : undefined
    if (!value) this.elapsed = STILL
    this.redraw()
  }

  set background(value: RGBA) {
    this._background = value
    this.redraw()
  }

  set primary(value: RGBA) {
    this._primary = value
    this.redraw()
  }

  set ink(value: RGBA) {
    this._ink = value
    this.redraw()
  }

  private redraw() {
    this.drawnKey = ""
    this.requestRender()
  }

  protected override onAnimationTick(deltaTime: number) {
    this.elapsed = (this.elapsed + deltaTime) % PERIOD
    this.requestRender()
  }

  protected override destroySelf() {
    this.red = new Float32Array(0)
    this.green = new Float32Array(0)
    this.blue = new Float32Array(0)
    super.destroySelf()
  }

  private ensure(width: number, height: number) {
    const key = `${width}x${height}`
    if (key === this.fieldKey) return
    this.fieldKey = key
    const size = width * height * 2
    if (this.red.length !== size) {
      this.red = new Float32Array(size)
      this.green = new Float32Array(size)
      this.blue = new Float32Array(size)
    }
  }

  private add(x: number, y: number, width: number, height: number, r: number, g: number, b: number, alpha: number) {
    const px = Math.round(x)
    const py = Math.round(y)
    if (px < 0 || py < 0 || px >= width || py >= height) return
    const index = py * width + px
    const factor = alpha / 255
    this.red[index] = this.red[index]! + r * factor
    this.green[index] = this.green[index]! + g * factor
    this.blue[index] = this.blue[index]! + b * factor
  }

  private blend(
    x: number,
    y: number,
    width: number,
    height: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
  ) {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const index = y * width + x
    const amount = clamp(alpha)
    this.red[index] = this.red[index]! + (r - this.red[index]!) * amount
    this.green[index] = this.green[index]! + (g - this.green[index]!) * amount
    this.blue[index] = this.blue[index]! + (b - this.blue[index]!) * amount
  }

  private glow(
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
    r: number,
    g: number,
    b: number,
    intensity: number,
  ) {
    const px = Math.round(x)
    const py = Math.round(y)
    const reach = Math.ceil(radius)
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const distance = Math.hypot(dx, dy)
        if (distance > radius) continue
        const falloff = (1 - distance / radius) ** 2
        this.add(px + dx, py + dy, width, height, r, g, b, falloff * intensity)
      }
    }
  }

  private backgroundField(width: number, height: number, t: number) {
    const bgR = 0.002 + this._background.r * 0.02
    const bgG = 0.002 + this._background.g * 0.02
    const bgB = 0.006 + this._background.b * 0.03
    const orbit = t * 0.0001
    for (let y = 0; y < height; y++) {
      const v = y / height
      for (let x = 0; x < width; x++) {
        const u = x / width
        const waveA = Math.sin(u * 5.2 + t * 0.00011 + Math.sin(v * 4.4 + t * 0.00006) * 1.35)
        const waveB = Math.sin(v * 6.4 - t * 0.00008 + Math.sin(u * 3.3 - t * 0.00005) * 1.2)
        const waveC = Math.sin((u + v) * 4.6 + orbit + Math.sin(u * 7.0 - v * 3.0 + t * 0.00004))
        const cloud = clamp((waveA + waveB + waveC) / 3 + 0.32)
        const violet = cloud ** 3.2 * 0.16
        const teal = clamp((waveB + 0.45) / 1.4) ** 3.2 * 0.07
        const warm = clamp((waveA - 0.2) / 0.8) * clamp((waveC + 0.1) / 1.1) * 0.03
        const index = y * width + x
        this.red[index] = bgR + violet * 0.44 + teal * 0.1 + warm * 0.7
        this.green[index] = bgG + violet * 0.17 + teal * 0.62 + warm * 0.24
        this.blue[index] = bgB + violet * 0.76 + teal * 0.78 + warm * 0.42
      }
    }
  }

  private logoLayout(width: number, height: number) {
    const scale = width >= 68 && height >= 20 ? 2 : 1
    const logoWidth = KIBIT_LOGO_WIDTH * scale
    const logoHeight = KIBIT_FONT_HEIGHT * scale
    const left = Math.max(0, Math.floor((width - logoWidth) / 2))
    const top = Math.max(0, Math.floor((height - logoHeight) * 0.44))
    return {
      scale,
      width: logoWidth,
      height: logoHeight,
      left,
      top,
      cx: left + logoWidth / 2,
      cy: top + logoHeight / 2,
    }
  }

  private drawOrbits(
    width: number,
    height: number,
    t: number,
    cx: number,
    cy: number,
    logoWidth: number,
  ) {
    const rings = [
      { rx: Math.max(logoWidth * 0.62, width * 0.3), ry: Math.max(4.5, height * 0.19), tilt: -0.18, speed: 0.00042, color: [148, 163, 184] as RGB },
      { rx: Math.max(logoWidth * 0.72, width * 0.37), ry: Math.max(6.5, height * 0.29), tilt: 0.3, speed: -0.00031, color: [59, 130, 246] as RGB },
    ]
    for (let index = 0; index < rings.length; index++) {
      const ring = rings[index]!
      const cosTilt = Math.cos(ring.tilt)
      const sinTilt = Math.sin(ring.tilt)
      const points = Math.ceil((Math.PI * 2 * Math.max(ring.rx, ring.ry)) / 0.9)
      const step = (Math.PI * 2) / points
      for (let i = 0; i < points; i++) {
        const angle = i * step
        const ex = Math.cos(angle) * ring.rx
        const ey = Math.sin(angle) * ring.ry
        const x = cx + ex * cosTilt - ey * sinTilt
        const y = cy + ex * sinTilt + ey * cosTilt
        const breath = 0.5 + 0.5 * Math.sin(angle * 2 + t * 0.0008 + index * 1.7)
        const alpha = (0.05 + breath * 0.08) * (0.75 + 0.25 * Math.sin(angle - t * 0.0006))
        this.add(x, y, width, height, ring.color[0], ring.color[1], ring.color[2], alpha * 1.7)
      }
      for (let comet = 0; comet < 2; comet++) {
        const angle = t * ring.speed + comet * Math.PI + index * 1.1
        const ex = Math.cos(angle) * ring.rx
        const ey = Math.sin(angle) * ring.ry
        const x = cx + ex * cosTilt - ey * sinTilt
        const y = cy + ex * sinTilt + ey * cosTilt
        const pulse = 0.65 + 0.35 * Math.sin(angle * 3 + t * 0.002)
        const color = ring.color
        this.glow(x, y, width, height, 3.2, color[0], color[1], color[2], 0.12 * pulse)
        this.add(x, y, width, height, 255, 255, 255, 0.7 * pulse)
      }
    }
  }

  private drawStars(width: number, height: number, t: number) {
    for (const star of STARS) {
      const drift = (star.x + t * 0.000005 * star.depth) % 1
      const x = drift * width
      const y = star.y * height
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed + star.phase)
      const brightness = star.depth * (0.28 + 0.58 * twinkle ** 1.6)
      const [r, g, b] = star.color
      this.add(x, y, width, height, r, g, b, brightness)
      if (star.depth > 0.78) {
        this.add(x, y, width, height, 255, 255, 255, brightness * 0.35)
      }
      if (star.big && twinkle > 0.82) {
        const flare = (twinkle - 0.82) / 0.18
        const px = Math.round(x)
        const py = Math.round(y)
        this.add(px - 1, py, width, height, r, g, b, 0.36 * flare)
        this.add(px + 1, py, width, height, r, g, b, 0.36 * flare)
        this.add(px, py - 1, width, height, r, g, b, 0.36 * flare)
        this.add(px, py + 1, width, height, r, g, b, 0.36 * flare)
      }
    }
  }

  private drawMeteors(width: number, height: number, t: number) {
    for (const meteor of METEORS) {
      const cycle = (((t / meteor.period + meteor.offset) % 1) + 1) % 1
      if (cycle > 0.18) continue
      const progress = cycle / 0.18
      const envelope = Math.sin(progress * Math.PI) ** 0.7
      const headX = (meteor.x + meteor.vx * progress) * width
      const headY = (meteor.y + meteor.vy * progress) * height
      const moveX = meteor.vx * width
      const moveY = meteor.vy * height
      const length = Math.hypot(moveX, moveY) || 1
      const dirX = moveX / length
      const dirY = moveY / length
      const tail = meteor.length * Math.max(0.8, Math.min(1.6, height / 28))
      for (let step = 0; step < tail; step++) {
        const fraction = step / tail
        const falloff = (1 - fraction) ** 2
        const x = headX - dirX * step
        const y = headY - dirY * step
        const white = fraction ** 2
        const r = mixChannel(meteor.color[0], 255, white)
        const g = mixChannel(meteor.color[1], 255, white)
        const b = mixChannel(meteor.color[2], 255, white)
        this.add(x, y, width, height, r, g, b, falloff * envelope * 0.95)
        if (step < meteor.width + 1 && fraction < 0.2) {
          this.add(x + 1, y, width, height, r, g, b, falloff * envelope * 0.35)
        }
      }
      this.glow(headX, headY, width, height, 2.6, 255, 255, 255, 0.25 * envelope)
    }
  }

  private drawPlanet(
    width: number,
    height: number,
    t: number,
    planet: {
      cx: number
      cy: number
      radius: number
      tilt: number
      ringRx: number
      ringRy: number
      ringAlpha: number
      ringColor: RGB
      ringShade: RGB
      bandA: RGB
      bandB: RGB
      bandScale: number
      bandSpeed: number
      bandSeed: number
      rimColor: RGB
    },
  ) {
    const { cx, cy, radius, tilt } = planet
    const cosTilt = Math.cos(tilt)
    const sinTilt = Math.sin(tilt)
    const ringPoint = (angle: number) => {
      const ex = Math.cos(angle) * planet.ringRx
      const ey = Math.sin(angle) * planet.ringRy
      return { x: cx + ex * cosTilt - ey * sinTilt, y: cy + ex * sinTilt + ey * cosTilt }
    }
    const drawRingHalf = (front: boolean) => {
      const steps = Math.ceil((Math.PI * 2 * planet.ringRx) / 0.35)
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2
        const depth = Math.sin(angle)
        if (front ? depth < 0 : depth >= 0) continue
        const point = ringPoint(angle)
        const alpha =
          (front ? planet.ringAlpha : planet.ringAlpha * 0.48) *
          (0.62 + 0.38 * Math.sin(angle * 3 - t * 0.0012 + planet.bandSeed))
        this.add(point.x, point.y, width, height, planet.ringColor[0], planet.ringColor[1], planet.ringColor[2], alpha)
        this.add(
          point.x + 0.6,
          point.y + 0.5,
          width,
          height,
          planet.ringShade[0],
          planet.ringShade[1],
          planet.ringShade[2],
          alpha * 0.55,
        )
      }
    }

    drawRingHalf(false)
    const minX = Math.floor(cx - radius)
    const maxX = Math.ceil(cx + radius)
    const minY = Math.floor(cy - radius)
    const maxY = Math.ceil(cy + radius)
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = (x + 0.5 - cx) / radius
        const dy = (y + 0.5 - cy) / radius
        const distance = dx * dx + dy * dy
        if (distance > 1) continue
        const z = Math.sqrt(1 - distance)
        const diffuse = clamp(dx * -0.42 + dy * -0.56 + z * 0.72)
        const bands =
          0.5 +
          0.5 *
            Math.sin(
              dy * planet.bandScale +
                Math.sin(dx * 3.2 + t * 0.0003 + planet.bandSeed) * 1.4 +
                t * planet.bandSpeed,
            )
        const baseR = mixChannel(planet.bandA[0], planet.bandB[0], bands)
        const baseG = mixChannel(planet.bandA[1], planet.bandB[1], bands)
        const baseB = mixChannel(planet.bandA[2], planet.bandB[2], bands)
        const shade = 0.28 + diffuse * 0.95
        const rim = (1 - z) ** 2.4
        const lit = clamp(-dx * 0.55 - dy * 0.45) * rim
        const r = clamp((baseR * shade + lit * planet.rimColor[0]) / 255)
        const g = clamp((baseG * shade + lit * planet.rimColor[1]) / 255)
        const b = clamp((baseB * shade + lit * planet.rimColor[2]) / 255)
        this.blend(x, y, width, height, r, g, b, 0.97)
      }
    }
    drawRingHalf(true)
  }

  private drawPlanets(width: number, height: number, t: number) {
    const iceRadius = Math.max(1.8, Math.min(width * 0.07, height * 0.16))
    this.drawPlanet(width, height, t, {
      cx: width * 0.84,
      cy: height * 0.26,
      radius: iceRadius,
      tilt: -0.36,
      ringRx: iceRadius * 2.25,
      ringRy: iceRadius * 0.6,
      ringAlpha: 0.42,
      ringColor: [203, 213, 225],
      ringShade: [59, 130, 246],
      bandA: [23, 37, 84],
      bandB: [96, 165, 250],
      bandScale: 9.5,
      bandSpeed: 0.00035,
      bandSeed: 0,
      rimColor: [147, 197, 253],
    })
    const emberRadius = Math.max(1.6, Math.min(width * 0.055, height * 0.13))
    this.drawPlanet(width, height, t, {
      cx: width * 0.12,
      cy: height * 0.25,
      radius: emberRadius,
      tilt: 0.52,
      ringRx: emberRadius * 1.95,
      ringRy: emberRadius * 0.48,
      ringAlpha: 0.34,
      ringColor: [226, 232, 240],
      ringShade: [96, 165, 250],
      bandA: [30, 41, 59],
      bandB: [148, 163, 184],
      bandScale: 8.2,
      bandSpeed: -0.00028,
      bandSeed: 2.1,
      rimColor: [226, 232, 240],
    })
  }

  private drawAsteroids(width: number, height: number, t: number) {
    const scale = Math.max(0.72, Math.min(1.35, Math.min(width / 76, height / 30)))
    const primaryR = this._primary.r * 0.09
    const primaryG = this._primary.g * 0.09
    const primaryB = this._primary.b * 0.09
    for (const asteroid of ASTEROIDS) {
      const x = (((asteroid.x + t * asteroid.vx) % 1) + 1) % 1
      const y = (((asteroid.y + t * asteroid.vy) % 1) + 1) % 1
      const cx = x * width
      const cy = y * height
      const radius = asteroid.radius * scale
      const angle = asteroid.seed + t * asteroid.spin
      const cosA = Math.cos(angle)
      const sinA = Math.sin(angle)
      const reach = Math.ceil(radius * 1.45)
      const minX = Math.floor(cx - reach)
      const maxX = Math.ceil(cx + reach)
      const minY = Math.floor(cy - reach)
      const maxY = Math.ceil(cy + reach)
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const dx = px + 0.5 - cx
          const dy = py + 0.5 - cy
          const localX = dx * cosA + dy * sinA
          const localY = -dx * sinA + dy * cosA
          const polar = Math.atan2(localY, localX)
          const lump = 1 + 0.16 * Math.sin(polar * 3 + asteroid.seed * 7) + 0.09 * Math.sin(polar * 5 - asteroid.seed * 3)
          const distance = Math.hypot(localX, localY)
          if (distance > radius * lump) continue
          const nx = dx / radius
          const ny = dy / radius
          const light = clamp(0.56 - nx * 0.46 - ny * 0.54)
          const ambient = clamp(nx * 0.42 + ny * 0.52)
          const grain = 0.9 + 0.1 * Math.sin(localX * 2.4 + localY * 1.8 + asteroid.seed * 3)
          let r = 0.44 * (0.32 + light * 1.0) * grain
          let g = 0.45 * (0.32 + light * 1.0) * grain
          let b = 0.49 * (0.32 + light * 1.0) * grain
          const highlight = light ** 3
          r += highlight * 0.26
          g += highlight * 0.23
          b += highlight * 0.28
          r += ambient * 0.07 + primaryR * (0.4 + light)
          g += ambient * 0.045 + primaryG * (0.4 + light)
          b += ambient * 0.14 + primaryB * (0.4 + light)
          for (const crater of asteroid.craters) {
            const cdx = localX / radius - crater.x
            const cdy = localY / radius - crater.y
            const craterDistance = Math.hypot(cdx, cdy)
            if (craterDistance < crater.radius) {
              const depth = 1 - craterDistance / crater.radius
              const darken = 1 - depth * 0.42
              r *= darken
              g *= darken
              b *= darken
              if (craterDistance > crater.radius * 0.72 && light > 0.4) {
                r += 0.08
                g += 0.075
                b += 0.09
              }
            }
          }
          this.blend(px, py, width, height, r, g, b, 0.97)
        }
      }
    }
  }

  private drawLogo(width: number, height: number, t: number) {
    const layout = this.logoLayout(width, height)
    const { scale, left, top, cx, cy } = layout
    const logoWidth = layout.width
    const logoHeight = layout.height
    const pulse = 0.78 + 0.22 * Math.sin(t * 0.0013)
    const haloMinX = Math.max(0, Math.floor(cx - logoWidth * 0.68))
    const haloMaxX = Math.min(width - 1, Math.ceil(cx + logoWidth * 0.68))
    const haloMinY = Math.max(0, Math.floor(cy - logoHeight * 1.3))
    const haloMaxY = Math.min(height - 1, Math.ceil(cy + logoHeight * 1.3))
    for (let y = haloMinY; y <= haloMaxY; y++) {
      for (let x = haloMinX; x <= haloMaxX; x++) {
        const dx = (x + 0.5 - cx) / (logoWidth * 0.66)
        const dy = (y + 0.5 - cy) / (logoHeight * 1.5)
        const distance = Math.hypot(dx, dy)
        if (distance >= 1) continue
        const falloff = (1 - distance) ** 2.1 * pulse
        const color = kibitColor((x - left) / Math.max(1, logoWidth - 1), 0.02)
        const index = y * width + x
        this.red[index] = this.red[index]! + (color[0] / 255) * falloff * 0.42
        this.green[index] = this.green[index]! + (color[1] / 255) * falloff * 0.42
        this.blue[index] = this.blue[index]! + (color[2] / 255) * falloff * 0.42
      }
    }

    const sweep = ((t * 0.00021) % 1.7) - 0.35
    const phase = t * 0.000055
    for (let py = 0; py < logoHeight; py++) {
      for (let px = 0; px < logoWidth; px++) {
        const bitmapX = Math.floor(px / scale)
        const bitmapY = Math.floor(py / scale)
        if (KIBIT_BITMAP[bitmapY * KIBIT_LOGO_WIDTH + bitmapX] !== 1) continue
        const x = left + px
        const y = top + py
        if (x < 0 || y < 0 || x >= width || y >= height) continue
        const u = px / Math.max(1, logoWidth - 1)
        const shimmer = Math.exp(-(((u - sweep) / 0.11) ** 2)) * 0.88
        const color = kibitColor(u * 0.86, phase, shimmer)
        const vertical = 0.86 + 0.14 * (1 - py / logoHeight)
        const index = y * width + x
        this.red[index] = (mixChannel(color[0] / 255, this._ink.r, 0.14)) * vertical
        this.green[index] = (mixChannel(color[1] / 255, this._ink.g, 0.14)) * vertical
        this.blue[index] = (mixChannel(color[2] / 255, this._ink.b, 0.14)) * vertical
      }
    }

    // A bright star flare pinned to the top-right of the wordmark.
    const flareX = left + logoWidth * 0.9
    const flareY = top - 0.5
    const flarePulse = 0.55 + 0.45 * Math.sin(t * 0.0021 + 1.2)
    this.glow(flareX, flareY, width, height, 2.8, 255, 255, 255, 0.45 * flarePulse)
    this.add(flareX, flareY, width, height, 255, 255, 255, 0.8 * flarePulse)
    this.add(flareX - 1, flareY, width, height, 186, 230, 253, 0.35 * flarePulse)
    this.add(flareX + 1, flareY, width, height, 186, 230, 253, 0.35 * flarePulse)
    this.add(flareX, flareY - 1, width, height, 186, 230, 253, 0.35 * flarePulse)
    this.add(flareX, flareY + 1, width, height, 186, 230, 253, 0.35 * flarePulse)
  }

  protected override renderSelf(buffer: OptimizedBuffer) {
    const cols = this.width
    const rows = this.height
    if (!this.visible || this.isDestroyed || cols <= 0 || rows <= 0) return
    if (buffer !== this.frameBuffer) return
    const width = cols
    const height = rows * 2
    this.ensure(width, height)
    const t = this.elapsed
    const rgb = this._ctx.capabilities?.rgb === true
    const drawnKey = this._animate ? "" : `${this.fieldKey}:${rgb}`
    if (drawnKey && drawnKey === this.drawnKey) return

    this.backgroundField(width, height, t)
    const layout = this.logoLayout(width, height)
    this.drawOrbits(width, height, t, layout.cx, layout.cy, layout.width)
    this.drawStars(width, height, t)
    this.drawMeteors(width, height, t)
    this.drawPlanets(width, height, t)
    this.drawAsteroids(width, height, t)
    this.drawLogo(width, height, t)

    const bgR = this._background.r
    const bgG = this._background.g
    const bgB = this._background.b
    const { red, green, blue, top, bottom } = this
    buffer.withBuffers((cells) => {
      const stride = cells.width
      const writeRows = Math.min(rows, cells.height)
      const writeCols = Math.min(cols, stride)
      const { char, fg, bg, attributes } = cells
      for (let y = 0; y < writeRows; y++) {
        const edgeY = smooth(Math.min(y + 0.5, rows - y - 0.5) / 2.4)
        for (let x = 0; x < writeCols; x++) {
          const edgeX = smooth(Math.min(x + 0.5, cols - x - 0.5) / 8)
          const mask = edgeX * edgeY
          const topIndex = (y * 2) * width + x
          const bottomIndex = topIndex + width
          top.r = bgR + (clamp(red[topIndex]!) - bgR) * mask
          top.g = bgG + (clamp(green[topIndex]!) - bgG) * mask
          top.b = bgB + (clamp(blue[topIndex]!) - bgB) * mask
          top.a = 1
          bottom.r = bgR + (clamp(red[bottomIndex]!) - bgR) * mask
          bottom.g = bgG + (clamp(green[bottomIndex]!) - bgG) * mask
          bottom.b = bgB + (clamp(blue[bottomIndex]!) - bgB) * mask
          bottom.a = 1
          const cell = y * stride + x
          const offset = cell * 4
          char[cell] = UPPER_HALF
          attributes[cell] = 0
          put(fg, offset, top)
          put(bg, offset, bottom)
        }
      }
    })
    this.drawnKey = drawnKey
  }
}

declare module "@opentui/solid" {
  interface OpenTUIComponents {
    astral_home_art: typeof AstralHomeArtRenderable
  }
}

extend({ astral_home_art: AstralHomeArtRenderable })
