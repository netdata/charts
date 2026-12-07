import { waitFor } from "@testing-library/react"
import { makeTestChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../fixtures/makeWavePayload"
import {
  calculateStdDev,
  calculateMedian,
  calculatePercentile,
  calculateAdvancedStats,
  calculateAllStats,
  calculateVolume,
  hasVolume,
  hasSharedVolume,
  getComparedUnits,
  getSharedUnit,
} from "./statistics"

describe("Statistics helpers", () => {
  const testData = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

  it("calculates standard deviation correctly", () => {
    const result = calculateStdDev(testData)
    expect(result).toBeCloseTo(2.87, 1)
  })

  it("calculates median correctly", () => {
    expect(calculateMedian(testData)).toBe(5.5)
    expect(calculateMedian([1, 2, 3])).toBe(2)
  })

  it("calculates percentiles correctly", () => {
    expect(calculatePercentile(testData, 50)).toBe(5.5)
    expect(calculatePercentile(testData, 95)).toBeCloseTo(9.55, 1)
  })

  it("calculates advanced stats", () => {
    const basicStats = { avg: 5.5 }
    const result = calculateAdvancedStats(testData, basicStats)

    expect(result.median).toBe(5.5)
    expect(result.stddev).toBeCloseTo(2.87, 1)
    expect(result.p95).toBeCloseTo(9.55, 1)
    expect(result.range).toBe(9)
    expect(result.count).toBe(10)
    expect(result.volume).toBe(55)
  })

  it("calculates all stats", () => {
    const result = calculateAllStats(testData)

    expect(result.min).toBe(1)
    expect(result.max).toBe(10)
    expect(result.avg).toBe(5.5)
    expect(result.median).toBe(5.5)
    expect(result.count).toBe(10)
    expect(result.volume).toBe(55)
  })

  it("integrates absolute rates over the seconds each point covers", () => {
    expect(calculateVolume([-2, 3, 5], 5)).toBe(50)
    expect(calculateAllStats([-2, 3, 5], 5).volume).toBe(50)
  })

  it("has a volume only for per-second units", () => {
    expect(hasVolume("KiB/s")).toBe(true)
    expect(hasVolume(["requests/s"])).toBe(true)
    expect(hasVolume(["percentage"])).toBe(false)
    expect(hasVolume(undefined)).toBe(false)
  })

  it("has a volume when any unit is per second, whatever the order", () => {
    expect(hasVolume(["bytes/s", "percentage"])).toBe(true)
    expect(hasVolume(["percentage", "bytes/s"])).toBe(true)
    expect(hasVolume(["percentage", "percentage"])).toBe(false)
  })

  it("has a shared volume only when every unit is the same per-second unit", () => {
    expect(hasSharedVolume(["bytes/s", "bytes/s"])).toBe(true)
    expect(hasSharedVolume(["bytes/s", "percentage"])).toBe(false)
    expect(hasSharedVolume(["percentage", "bytes/s"])).toBe(false)
    expect(hasSharedVolume(["bytes/s", "packets/s"])).toBe(false)
    expect(hasSharedVolume(["percentage"])).toBe(false)
    expect(hasSharedVolume([])).toBe(false)
  })

  it("shares a unit only when every unit is the same", () => {
    expect(getSharedUnit(["bytes/s", "bytes/s"])).toBe("bytes/s")
    expect(getSharedUnit(["percentage"])).toBe("percentage")
    expect(getSharedUnit(["bytes/s", "percentage"])).toBeNull()
  })

  it("compares the units of the visible dimensions", async () => {
    const { chart } = makeTestChart()
    chart.doneFetch(
      makePayload({
        context: "net.mixed",
        title: "Mixed",
        dimensions: [
          { id: "traffic", unit: "bytes/s", values: makeWave({ center: 400, amplitude: 100 }) },
          { id: "usage", unit: "percentage", values: makeWave({ center: 40, amplitude: 10 }) },
        ],
      })
    )

    await waitFor(() =>
      expect(getComparedUnits(chart, ["usage", "traffic"])).toEqual(["%", "By/s"])
    )
  })

  it("compares the chart units when no dimension is visible", () => {
    const { chart } = makeTestChart({ attributes: { units: ["By/s"] } })

    expect(getComparedUnits(chart, [])).toEqual(["By/s"])
  })

  it("handles empty arrays", () => {
    expect(calculateStdDev([])).toBeNull()
    expect(calculateMedian([])).toBeNull()
    expect(calculatePercentile([], 50)).toBeNull()
    expect(calculateAdvancedStats([])).toEqual({})
    expect(calculateAllStats([])).toEqual({})
  })
})
