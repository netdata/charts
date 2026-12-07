import { makeTestChart } from "@jest/testUtilities"
import {
  formatScore,
  minimumCorrelationRange,
  minimumCorrelationToWeight,
  weightToMinimumCorrelation,
} from "./format"

describe("formatScore", () => {
  it("shows the score as 100 minus the weight, with one decimal", () => {
    const { chart } = makeTestChart({ attributes: { locale: "en-US" } })

    expect(formatScore(chart, 0.012)).toBe("98.8")
    expect(formatScore(chart, 0.005)).toBe("99.5")
    expect(formatScore(chart, 0.01)).toBe("99.0")
  })

  it("follows the chart locale", () => {
    const { chart } = makeTestChart({ attributes: { locale: "de-DE" } })

    expect(formatScore(chart, 0.005)).toBe("99,5")
  })
})

describe("minimum correlation domain", () => {
  it("spans 0 to 99.9 in 0.1 steps", () => {
    expect(minimumCorrelationRange).toEqual({ min: 0, max: 99.9, step: 0.1 })
  })

  it("round-trips every displayed tenth of a percent without drift", () => {
    for (let tenths = 0; tenths <= 999; tenths++) {
      const percent = tenths / 10
      const weight = minimumCorrelationToWeight(percent)

      expect(weight).toBe(Math.round(1000 - tenths) / 1000)
      expect(weightToMinimumCorrelation(weight)).toBe(percent)
    }
  })

  it("keeps a saved 99.5% minimum", () => {
    expect(minimumCorrelationToWeight(99.5)).toBe(0.005)
    expect(weightToMinimumCorrelation(0.005)).toBe(99.5)
  })
})
