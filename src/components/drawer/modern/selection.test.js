import { makeTestChart } from "@jest/testUtilities"
import { selectRange } from "./selection"

describe("selectRange", () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it("freezes a relative window at the chart's rendered window, not at the wall clock", () => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date(1_700_000_000_000))
    const { chart } = makeTestChart({
      attributes: { after: -300, before: 0, renderedAt: 1_700_000_000_000 },
    })
    jest.setSystemTime(new Date(1_700_000_600_000))
    const peak = [1_699_999_800, 1_699_999_820]

    selectRange(chart, peak)

    const { after, before, overlays } = chart.getAttributes()
    expect([after, before]).toEqual([1_699_999_700, 1_700_000_000])
    expect(after).toBeLessThanOrEqual(peak[0])
    expect(before).toBeGreaterThanOrEqual(peak[1])
    expect(overlays.highlight.range).toEqual(peak)
  })

  it("leaves an absolute window alone", () => {
    const { chart } = makeTestChart({ attributes: { after: 1000, before: 1300 } })

    selectRange(chart, [1100, 1200])

    expect(chart.getAttribute("after")).toBe(1000)
    expect(chart.getAttribute("before")).toBe(1300)
  })
})
