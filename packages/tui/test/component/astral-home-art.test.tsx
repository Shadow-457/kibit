import { expect, test } from "bun:test"
/** @jsxImportSource @opentui/solid */
import { RGBA } from "@opentui/core"
import { ManualClock } from "@opentui/core/testing"
import { testRender } from "@opentui/solid"
import { createSignal, Show } from "solid-js"
import "../../src/component/astral-home-art"
import type { AstralHomeArtRenderable } from "../../src/component/astral-home-art"
import { countTickers } from "../fixture/animation-ticks"

const colors = {
  background: RGBA.fromHex("#0a0a0a"),
  primary: RGBA.fromHex("#7dd3fc"),
  ink: RGBA.fromHex("#ffffff"),
}

test("the astral home scene animates in its own buffer and stops when hidden or still", async () => {
  const [open, setOpen] = createSignal(true)
  const [visible, setVisible] = createSignal(true)
  const [animate, setAnimate] = createSignal(true)
  let art: AstralHomeArtRenderable | undefined
  using tickers = countTickers()
  const clock = new ManualClock()
  const app = await testRender(
    () => (
      <box width="100%" height="100%">
        <Show when={open()}>
          <astral_home_art
            ref={(value: AstralHomeArtRenderable) => (art = value)}
            width="100%"
            height="100%"
            visible={visible()}
            animate={animate()}
            {...colors}
          />
        </Show>
      </box>
    ),
    { width: 76, height: 16, clock, maxFps: Number.POSITIVE_INFINITY },
  )

  let frames = 0
  app.renderer.on("frame", () => frames++)
  const run = async (ms: number) => {
    frames = 0
    for (let elapsed = 5; elapsed <= ms; elapsed += 5) {
      clock.advance(5)
      await app.renderer.idle()
    }
    return frames
  }

  try {
    await app.renderOnce()
    expect([art!.animationFps, tickers()]).toEqual([30, 1])
    expect(app.captureCharFrame()).toContain("▀")

    let colored = 0
    for (const line of app.captureSpans().lines) {
      for (const span of line.spans) {
        const channels = span.bg.buffer
        const spread = Math.max(channels[0]!, channels[1]!, channels[2]!) - Math.min(channels[0]!, channels[1]!, channels[2]!)
        if (spread > 24) colored += span.text.length
      }
    }
    expect(colored).toBeGreaterThan(200)

    const pictures = new Set<string>()
    for (let i = 0; i < 4; i++) {
      await run(400)
      pictures.add(JSON.stringify(app.captureSpans().lines))
    }
    expect(pictures.size).toBeGreaterThan(1)

    setVisible(false)
    await run(100)
    expect(await run(500)).toBe(0)
    expect(tickers()).toBe(0)
    setVisible(true)
    await run(500)

    setAnimate(false)
    expect(art!.animationFps).toBeUndefined()
    await run(300)
    await app.renderOnce()
    setAnimate(true)

    setOpen(false)
    await app.renderOnce()
    expect(art!.isDestroyed).toBe(true)
    expect(tickers()).toBe(0)
  } finally {
    app.renderer.destroy()
  }
})
