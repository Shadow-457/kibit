import { RGBA, TextAttributes } from "@opentui/core"
import { For, type JSX } from "solid-js"
import { useTerminalDimensions } from "../util/terminal-dimensions"
import { useTheme } from "../context/theme"
import { KIBIT_BITMAP, KIBIT_FONT_HEIGHT, KIBIT_LOGO_WIDTH, kibitColor } from "../logo"

const rgba = (color: readonly number[]) => RGBA.fromInts(color[0]!, color[1]!, color[2]!)
const on = (x: number, y: number) => y >= 0 && y < KIBIT_FONT_HEIGHT && KIBIT_BITMAP[y * KIBIT_LOGO_WIDTH + x] === 1

export function Logo() {
  const theme = useTheme()
  const dimensions = useTerminalDimensions()

  const renderRow = (row: number): JSX.Element[] => {
    const top = row * 2
    const bottom = top + 1
    const base = theme.background.base
    return Array.from({ length: KIBIT_LOGO_WIDTH }, (_, x) => {
      const hasTop = on(x, top)
      const hasBottom = on(x, bottom)
      const position = x / Math.max(1, KIBIT_LOGO_WIDTH - 1)
      if (!hasTop && !hasBottom) {
        return (
          <text fg={base} bg={base} selectable={false}>
            {" "}
          </text>
        )
      }
      if (!hasTop) {
        return (
          <text fg={rgba(kibitColor(position))} bg={base} selectable={false}>
            ▄
          </text>
        )
      }
      if (!hasBottom) {
        return (
          <text fg={rgba(kibitColor(position))} bg={base} selectable={false}>
            ▀
          </text>
        )
      }
      return (
        <text fg={rgba(kibitColor(position))} bg={rgba(kibitColor((x + 0.35) / Math.max(1, KIBIT_LOGO_WIDTH - 1)))} selectable={false}>
          ▀
        </text>
      )
    })
  }

  return (
    <box>
      {dimensions().height < 12 ? null : dimensions().width < KIBIT_LOGO_WIDTH + 4 ? (
        <text fg={theme.text.base} attributes={TextAttributes.BOLD} selectable={false}>
          KIBIT
        </text>
      ) : (
        <For each={Array.from({ length: Math.ceil(KIBIT_FONT_HEIGHT / 2) }, (_, index) => index)}>
          {(row) => <box flexDirection="row">{renderRow(row)}</box>}
        </For>
      )}
    </box>
  )
}
