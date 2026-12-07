import { makeTestChart } from "@jest/testUtilities"
import { formatAnomalyPercent, formatAnomalyRate } from "./anomaly"

describe("anomaly rate formats", () => {
  const { chart } = makeTestChart({ attributes: { locale: "en-US" } })
  const { chart: german } = makeTestChart({ attributes: { locale: "de-DE" } })

  it("shows the header rate with one decimal below 1 and whole above", () => {
    expect(formatAnomalyRate(chart, 0.954)).toBe("1.0")
    expect(formatAnomalyRate(chart, 0.04)).toBe("0.0")
    expect(formatAnomalyRate(chart, 12.3456)).toBe("12")
    expect(formatAnomalyRate(chart, 99.6)).toBe("100")
  })

  it("applies the caller precision", () => {
    expect(formatAnomalyPercent(chart, 12.3456, 1)).toBe("12.3")
    expect(formatAnomalyPercent(chart, 12.3456, 0)).toBe("12")
    expect(formatAnomalyPercent(chart, undefined, 1)).toBe("0.0")
  })

  it("follows the chart locale", () => {
    expect(formatAnomalyRate(german, 0.5)).toBe("0,5")
    expect(formatAnomalyPercent(german, 12.3456, 1)).toBe("12,3")
  })
})
