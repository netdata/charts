import { makeTestChart } from "@jest/testUtilities"
import { valueString, convertLatest, formatLatest } from "./valueFormat"

describe("valueFormat", () => {
  const { chart } = makeTestChart({ attributes: { units: ["percentage"], locale: "en-US" } })

  it("writes a dash alone when there is no value", () => {
    expect(valueString(chart, null)).toBe("-")
    expect(valueString(chart, undefined)).toBe("-")
    expect(valueString(chart, "-")).toBe("-")
  })

  it("writes the given unit instead of the chart's", () => {
    expect(valueString(chart, 12.345, { unit: "pts", fractionDigits: 1 })).toBe("12.3 pts")
  })

  it("converts the latest value of a series into a value and a unit", () => {
    expect(convertLatest(chart, { latest: 12.5, unit: "KiB/s" })).toEqual({
      value: "12.5",
      unit: "KiB/s",
    })
  })

  it("converts a missing latest value into a dash without a unit", () => {
    expect(convertLatest(chart, undefined)).toEqual({ value: "-", unit: "" })
    expect(convertLatest(chart, { latest: null, unit: "KiB/s" })).toEqual({ value: "-", unit: "" })
  })

  it("joins the latest value with its unit", () => {
    expect(formatLatest(chart, { latest: 12.5, unit: "KiB/s" })).toBe("12.5 KiB/s")
    expect(formatLatest(chart, { latest: null, unit: "KiB/s" })).toBe("-")
  })
})
