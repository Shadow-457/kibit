import { KIBIT_BITMAP, KIBIT_FONT_HEIGHT, KIBIT_LOGO_WIDTH, kibitColor } from "../logo"

const reset = "\x1b[0m"
const bold = "\x1b[1m"
const dim = "\x1b[90m"

const fg = (color: readonly number[]) => `\x1b[38;2;${color[0]};${color[1]};${color[2]}m`
const bg = (color: readonly number[]) => `\x1b[48;2;${color[0]};${color[1]};${color[2]}m`
const on = (x: number, y: number) => y >= 0 && y < KIBIT_FONT_HEIGHT && KIBIT_BITMAP[y * KIBIT_LOGO_WIDTH + x] === 1

function wordmark(pad = "") {
  return Array.from({ length: Math.ceil(KIBIT_FONT_HEIGHT / 2) }, (_, row) => {
    const top = row * 2
    const bottom = top + 1
    let line = ""
    for (let x = 0; x < KIBIT_LOGO_WIDTH; x++) {
      const hasTop = on(x, top)
      const hasBottom = on(x, bottom)
      const position = x / Math.max(1, KIBIT_LOGO_WIDTH - 1)
      if (!hasTop && !hasBottom) {
        line += " "
        continue
      }
      if (!hasTop) {
        line += `${fg(kibitColor(position))}▄${reset}`
        continue
      }
      if (!hasBottom) {
        line += `${fg(kibitColor(position))}▀${reset}`
        continue
      }
      line += `${fg(kibitColor(position))}${bg(kibitColor((x + 0.35) / Math.max(1, KIBIT_LOGO_WIDTH - 1)))}▀${reset}`
    }
    return `${pad}${line}`
  })
}

export type SessionEpilogue = { readonly title: string; readonly sessionID?: string }

// Printed after the TUI closes.
export function epilogue(input: { readonly session?: SessionEpilogue; readonly updatedVersion?: string }) {
  if (!input.session && !input.updatedVersion) return
  const row = (label: string, value: string) => `  ${dim}${label.padEnd(10, " ")}${reset}${bold}${value}${reset}`
  return [
    ...wordmark("  "),
    "",
    ...(input.updatedVersion
      ? [`  ${dim}Run ${reset}${bold}kibit${reset}${dim} to use ${reset}${bold}${input.updatedVersion}${reset}`, ""]
      : []),
    ...(input.session
      ? [row("Session", input.session.title), row("Continue", `kibit -s ${input.session.sessionID}`), ""]
      : []),
  ].join("\n")
}
