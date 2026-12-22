import { makeTestChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../fixtures/makeWavePayload"
import {
  formatAnomalyPercent,
  formatAnomalyRate,
  getAnomalySummary,
  getAnomalyWindow,
} from "./anomaly"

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

describe("anomaly window", () => {
  const makeChartWithRates = async rate => {
    const { chart } = makeTestChart({ attributes: { designFlavour: "modern" } })
    chart.doneFetch(
      makePayload({
        context: "anomaly.cpu",
        title: "CPU",
        unit: "percentage",
        dimensions: [
          {
            id: "user",
            values: makeWave({ center: 50, amplitude: 30 }),
            anomalyRates: Array.from({ length: 97 }, (_, index) => rate(index)),
          },
        ],
      })
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    return chart
  }

  it("spans from the first to the last anomalous row in seconds", async () => {
    const chart = await makeChartWithRates(index => (index === 40 || index === 80 ? 30 : 0))
    const { all } = chart.getPayload()

    expect(getAnomalyWindow(chart, getAnomalySummary(chart))).toEqual({
      after: all[40][0] / 1000,
      before: all[80][0] / 1000,
    })
  })

  it("is null when no row is anomalous", async () => {
    const chart = await makeChartWithRates(() => 0)

    expect(getAnomalyWindow(chart, getAnomalySummary(chart))).toBeNull()
  })
})
