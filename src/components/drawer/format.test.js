import { makeTestChart } from "@jest/testUtilities"
import {
  formatAnomalyRate,
  formatChange,
  formatClock,
  formatMagnitude,
  formatRange,
  formatShare,
  plural,
  pluralise,
} from "./format"

const day = 24 * 60 * 60
const morning = 1_700_000_000

const clock = (chart, seconds) => chart.formatTime(new Date(seconds * 1000))
const date = (chart, seconds) => chart.formatDate(new Date(seconds * 1000))

describe("drawer number formats", () => {
  const { chart } = makeTestChart({ attributes: { locale: "en-US" } })

  it("signs a change with one decimal", () => {
    expect(formatChange(chart, 12)).toBe("+12.0%")
    expect(formatChange(chart, -12.345678)).toBe("−12.3%")
  })

  it("shows a change that rounds to zero as level", () => {
    expect(formatChange(chart, 0)).toBe("0.0%")
    expect(formatChange(chart, 0.04)).toBe("0.0%")
    expect(formatChange(chart, -0.04)).toBe("0.0%")
  })

  it("marks a change with nothing to compare with", () => {
    expect(formatChange(chart, null)).toBe("n/a")
  })

  it("writes an ASCII minus for exports", () => {
    expect(formatChange(chart, -12, { ascii: true })).toBe("-12.0%")
    expect(formatChange(chart, 12, { ascii: true })).toBe("+12.0%")
  })

  it("drops the sign for a magnitude", () => {
    expect(formatMagnitude(chart, -7.25)).toBe("7.3%")
  })

  it("shows an anomaly rate with one decimal, zero included", () => {
    expect(formatAnomalyRate(chart, 0.954)).toBe("1.0")
    expect(formatAnomalyRate(chart, 12.3456)).toBe("12.3")
    expect(formatAnomalyRate(chart, 0)).toBe("0.0")
  })

  it("shows a share with up to two decimals", () => {
    expect(formatShare(chart, 33.3333)).toBe("33.33")
    expect(formatShare(chart, 50)).toBe("50")
    expect(formatShare(chart, 0)).toBe("0")
  })

  it("follows the chart locale", () => {
    const { chart: german } = makeTestChart({ attributes: { locale: "de-DE" } })

    expect(formatChange(german, 1234.56)).toBe("+1.234,6%")
    expect(formatAnomalyRate(german, 0.954)).toBe("1,0")
    expect(formatShare(german, 33.3333)).toBe("33,33")
  })
})

describe("drawer time formats", () => {
  const { chart } = makeTestChart({ attributes: { locale: "en-US" } })

  it("shows only the time for a range within one day", () => {
    const range = [morning, morning + 60]

    expect(formatRange(chart, range)).toBe(`${clock(chart, range[0])} – ${clock(chart, range[1])}`)
  })

  it("adds the date when the range spans days", () => {
    const range = [morning, morning + day]

    expect(formatRange(chart, range)).toBe(
      `${date(chart, range[0])} ${clock(chart, range[0])} – ${date(chart, range[1])} ${clock(
        chart,
        range[1]
      )}`
    )
  })

  it("adds the date when asked to", () => {
    const range = [morning, morning + 60]

    expect(formatRange(chart, range, { withDate: true })).toBe(
      `${date(chart, range[0])} ${clock(chart, range[0])} – ${date(chart, range[1])} ${clock(
        chart,
        range[1]
      )}`
    )
  })

  it("dates a moment when its window spans days", () => {
    expect(formatClock(chart, morning, [morning, morning + 60])).toBe(clock(chart, morning))
    expect(formatClock(chart, morning, [morning - day, morning])).toBe(
      `${date(chart, morning)} ${clock(chart, morning)}`
    )
    expect(formatClock(chart, morning)).toBe(clock(chart, morning))
  })
})

describe("plural", () => {
  it("counts in singular and plural", () => {
    expect(plural(1, "node")).toBe("1 node")
    expect(plural(2, "node")).toBe("2 nodes")
    expect(plural(0, "change")).toBe("0 changes")
  })

  it("names the plural without a count", () => {
    expect(pluralise("dimension")).toBe("dimensions")
    expect(pluralise("dimension", 1)).toBe("dimension")
  })
})
