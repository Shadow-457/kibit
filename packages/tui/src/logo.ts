// KIBIT wordmark. Each letter is a 5x7 bitmap so terminals can render it either
// as a static half-block gradient (Logo) or as the live astral home animation.
export const kibitFont: Record<string, string[]> = {
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
}

export const kibitWord = "KIBIT"
export const KIBIT_FONT_WIDTH = 5
export const KIBIT_FONT_HEIGHT = 7
export const KIBIT_LOGO_WIDTH = kibitWord.length * (KIBIT_FONT_WIDTH + 1) - 1
export const KIBIT_LOGO_HEIGHT = KIBIT_FONT_HEIGHT

/** Returns the 5x7 bitmap pixels of the KIBIT wordmark laid out left to right. */
export const KIBIT_BITMAP: Uint8Array = (() => {
  const rows = new Uint8Array(KIBIT_LOGO_WIDTH * KIBIT_LOGO_HEIGHT)
  for (let letter = 0; letter < kibitWord.length; letter++) {
    const glyph = kibitFont[kibitWord[letter]!]!
    const offset = letter * (KIBIT_FONT_WIDTH + 1)
    for (let y = 0; y < KIBIT_FONT_HEIGHT; y++) {
      for (let x = 0; x < KIBIT_FONT_WIDTH; x++) {
        rows[y * KIBIT_LOGO_WIDTH + offset + x] = glyph[y]![x] === "1" ? 1 : 0
      }
    }
  }
  return rows
})()

/** Shared cosmic palette so the static and animated wordmarks match. */
export const KIBIT_COLORS = {
  white: [255, 255, 255],
  ice: [241, 245, 249],
  silver: [203, 213, 225],
  steel: [148, 163, 184],
  blue: [96, 165, 250],
  navy: [37, 99, 235],
  deep: [23, 37, 84],
} as const

/**
 * Samples the KIBIT aurora gradient at a normalized horizontal position.
 * `phase` scrolls the gradient; `shimmer` adds a white highlight.
 */
export function kibitColor(position: number, phase = 0, shimmer = 0): [number, number, number] {
  const stops = [KIBIT_COLORS.ice, KIBIT_COLORS.silver, KIBIT_COLORS.blue, KIBIT_COLORS.navy, KIBIT_COLORS.steel, KIBIT_COLORS.ice]
  const t = (((position + phase) % 1) + 1) % 1
  const scaled = t * (stops.length - 1)
  const index = Math.min(stops.length - 2, Math.floor(scaled))
  const blend = scaled - index
  const a = stops[index]!
  const b = stops[index + 1]!
  const r = a[0] + (b[0] - a[0]) * blend
  const g = a[1] + (b[1] - a[1]) * blend
  const bl = a[2] + (b[2] - a[2]) * blend
  const highlight = Math.max(0, Math.min(1, shimmer))
  return [
    r + (255 - r) * highlight,
    g + (255 - g) * highlight,
    bl + (255 - bl) * highlight,
  ]
}

export const go = {
  left: ["    ", "█▀▀▀", "█_^█", "▀▀▀▀"],
  right: ["    ", "█▀▀█", "█__█", "▀▀▀▀"],
}
