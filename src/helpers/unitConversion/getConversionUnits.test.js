import getConversionUnits, { getConversionAttributes } from "./getConversionUnits"
import { makeTestChart } from "@jest/testUtilities"

describe("getConversionUnits", () => {
  let chart

  beforeEach(() => {
    const testChart = makeTestChart({
      attributes: {
        units: ["By", "By"],
        desiredUnits: "auto",
        unitsConversion: "original",
        visibleDimensionIds: ["dim1", "dim2"],
      },
    })
    chart = testChart.chart
  })

  describe("getConversionAttributes", () => {
    it("returns conversion attributes for scalable units", () => {
      const result = getConversionAttributes(chart, "By", { min: 1000, max: 5000 })

      expect(result).toHaveProperty("method")
      expect(result).toHaveProperty("divider")
      expect(result).toHaveProperty("fractionDigits")
      expect(result).toHaveProperty("prefix")
      expect(result).toHaveProperty("base")
      expect(result).toHaveProperty("unit", "By")
    })

    it("handles non-scalable units", () => {
      const result = getConversionAttributes(chart, "%", { min: 0, max: 100 })

      expect(result.method).toBe("original")
      expect(result.unit).toBe("%")
      expect(result.divider).toBeUndefined()
    })

    it("uses proper scale for large values", () => {
      const result = getConversionAttributes(chart, "By", { min: 0, max: 10000000 })

      expect(result.method).toBe("adjust")
      expect(result.prefix).toBe("Mi")
      expect(typeof result.divider).toBe("function")
    })

    it("renders typical fiber wavelengths in micrometers", () => {
      chart.updateAttributes({ units: ["nm"], desiredUnits: ["auto"] })

      const result = getConversionAttributes(chart, "nm", { min: 1310, max: 1550 })

      expect(result.prefix).toBe("u")
      expect(result.base).toBe("m")
      expect(result.divider(1310)).toBeCloseTo(1.31, 10)
      expect(result.divider(1550)).toBeCloseTo(1.55, 10)
      expect(chart.getUnitSign({ unitAttributes: result })).toBe("\u00b5m")
      expect(chart.getConvertedValueWithUnit(1310, { unitAttributes: result })).toBe("1.3 \u00b5m")
    })

    it("uses the normalized base unit when a scaled value needs exponential notation", () => {
      chart.updateAttributes({ units: ["KiBy"], desiredUnits: ["auto"] })

      const result = getConversionAttributes(chart, "KiBy", { min: 6.999e99, max: 6.999e99 })

      expect(result).toMatchObject({ base: "By", prefix: "" })
      expect(chart.getConvertedValueWithUnit(6.999e99, { unitAttributes: result })).toBe(
        "7.167e+102 B"
      )
    })

    it("keeps the base unit when every value is zero", () => {
      chart.updateAttributes({ units: ["W"], desiredUnits: ["auto"] })

      const result = getConversionAttributes(chart, "W", { min: 0, max: 0 })

      expect(result.prefix).toBe("")
      expect(chart.getConvertedValueWithUnit(0, { unitAttributes: result })).toBe("0 W")
    })

    it("keeps a prefixed source unit when every value is zero", () => {
      chart.updateAttributes({ units: ["ms"], desiredUnits: ["auto"] })

      const result = getConversionAttributes(chart, "ms", { min: 0, max: 0 })

      expect(chart.getConvertedValueWithUnit(0, { unitAttributes: result })).toBe("0 ms")
    })

    it("handles zero range", () => {
      const result = getConversionAttributes(chart, "By", { min: 100, max: 100 })

      expect(result.method).toBe("adjust")
      expect(result.prefix).toBe("")
      expect(result.base).toBe("B")
      expect(result.unit).toBe("By")
    })

    it("uses print_symbol for base when base_unit is not defined", () => {
      const result = getConversionAttributes(chart, "{entropy}", { min: 0, max: 256 })

      expect(result.base).toBe("entropy")
    })

    it("scales the unknown sentinel as a generic item count", () => {
      chart.updateAttributes({ units: ["unknown"], desiredUnits: ["auto"] })

      const unscaled = getConversionAttributes(chart, "unknown", { min: 0, max: 999 })
      const scaled = getConversionAttributes(chart, "unknown", { min: 0, max: 12000 })

      expect(unscaled).toMatchObject({ base: "items", prefix: "" })
      expect(scaled).toMatchObject({ base: "items", prefix: "K" })
      expect(chart.getConvertedValueWithUnit(95, { unitAttributes: unscaled })).toBe("95")
      expect(chart.getConvertedValueWithUnit(12000, { unitAttributes: scaled })).toBe("12 K")
    })

    it("preserves empty print_symbol for base when base_unit is not defined", () => {
      const result = getConversionAttributes(chart, "{state}", { min: 0, max: 1 })

      expect(result.base).toBe("")
    })

    it("handles negative values", () => {
      const result = getConversionAttributes(chart, "By", { min: -1000, max: 1000 })

      expect(result.method).toBe("adjust")
      expect(result.prefix).toBe("")
      expect(typeof result.divider).toBe("function")
    })

    it("respects desired units setting", () => {
      chart.updateAttribute("desiredUnits", "KiB")

      const result = getConversionAttributes(chart, "By", { min: 0, max: 10000 })

      // Should use Ki prefix for binary units
      expect(result.prefix).toContain("Ki")
    })

    it.each([["unknown"], ["By"], ["m"]])(
      "keeps %s unscaled when the base scale is chosen",
      units => {
        chart.updateAttributes({ units: [units], desiredUnits: ["1"] })

        const result = getConversionAttributes(chart, units, { min: 0, max: 12000 })

        expect(result.prefix).toBe("")
        expect(chart.getConvertedValue(12000, { unitAttributes: result })).toBe("12,000")
      }
    )

    it("uses a smaller conversable scale before excessive fractional digits", () => {
      chart.updateAttributes({
        units: ["s"],
        desiredUnits: ["auto"],
        secondsAsTime: true,
      })

      const result = getConversionAttributes(chart, "s", {
        min: 0.00512000001,
        max: 0.00512000009,
      })

      expect(result.method).toBe("s-us")
      expect(result.fractionDigits).toBe(5)
    })

    it("converts source hours through duration-aware scales", () => {
      chart.updateAttributes({
        units: ["h"],
        desiredUnits: ["auto"],
        secondsAsTime: true,
      })

      const result = getConversionAttributes(chart, "h", {
        min: 0,
        max: 26,
      })

      expect(result.method).toBe("h-d:h:mm")
      expect(result.base).toBe("d:h:mm")
    })

    it("allows high precision when no smaller scale is available", () => {
      chart.updateAttributes({
        units: ["{operation}/s"],
        desiredUnits: ["auto"],
      })

      const result = getConversionAttributes(chart, "{operation}/s", {
        min: 5.12000001,
        max: 5.12000009,
      })

      expect(result.method).toBe("adjust")
      expect(result.prefix).toBe("")
      expect(result.fractionDigits).toBe(8)
    })
  })

  describe("getConversionUnits", () => {
    it("returns arrays of conversion parameters for dimensions", () => {
      chart.updateAttribute("visibleDimensionIds", ["dim1", "dim2"])

      const result = getConversionUnits(chart, "units", { min: 0, max: 2000 })

      expect(result).toHaveProperty("method")
      expect(result).toHaveProperty("fractionDigits")
      expect(result).toHaveProperty("prefix")
      expect(result).toHaveProperty("base")
      expect(result).toHaveProperty("divider")

      // Arrays should have length equal to number of dimensions
      expect(Array.isArray(result.method)).toBe(true)
      expect(result.method.length).toBe(2)
    })

    it("handles charts with single dimension", () => {
      chart.updateAttribute("visibleDimensionIds", ["single"])
      chart.updateAttribute("units", ["By"])

      const result = getConversionUnits(chart, "units", { min: 0, max: 100 })

      expect(result.method).toHaveLength(1)
      expect(result.prefix).toHaveLength(1)
    })

    it("normalizes unitsCurrent source-scaled units when available", () => {
      chart.updateAttribute("unitsCurrent", ["KiB", "KiB"])

      const result = getConversionUnits(chart, "unitsCurrent", { min: 0, max: 1000 })

      expect(result.base).toEqual(["By", "By"])
      expect(result.prefix).toEqual(["Ki", "Ki"])
    })

    it("falls back to units when unitsCurrent not set", () => {
      chart.updateAttribute("units", ["%"])
      chart.updateAttribute("unitsCurrent", null)
      chart.updateAttribute("visibleDimensionIds", ["percent"])

      const result = getConversionUnits(chart, "units", { min: 0, max: 100 })

      expect(result.method).toContain("original")
      expect(result.base[0]).toBe("")
    })

    it("handles unitsConversion method override", () => {
      chart.updateAttribute("unitsConversion", "absolute")

      const result = getConversionUnits(chart, "units", { min: 0, max: 100 })

      expect(result.method.length).toBeGreaterThan(0)
      expect(result.method[0]).toMatch(/adjust|original|divide/)
    })

    it("processes metric units correctly", () => {
      chart.updateAttribute("units", ["m"])
      chart.updateAttribute("desiredUnits", ["auto"])
      chart.updateAttribute("visibleDimensionIds", ["dist"])

      const result = getConversionUnits(chart, "units", { min: 0, max: 1500 })

      expect(result.prefix[0]).toBeTruthy()
    })

    it("handles empty visible dimensions", () => {
      chart.updateAttribute("visibleDimensionIds", [])
      chart.updateAttribute("units", [])

      const result = getConversionUnits(chart, "units", { min: 0, max: 100 })

      expect(result.method).toEqual([])
      expect(result.prefix).toEqual([])
    })

    it("processes dbUnits separately", () => {
      chart.updateAttribute("dbUnits", ["custom", "custom"])

      const result = getConversionUnits(chart, "dbUnits", { min: 0, max: 100 })

      expect(result).toHaveProperty("base")
      expect(result.base).toContain("custom")
    })
  })
})
