import formatNumber, { formatRegularNumber, shouldUseExponential } from "./index"
import { makeTestChart } from "@jest/testUtilities"

describe("formatNumber", () => {
  let chart

  beforeEach(() => {
    chart = makeTestChart({
      attributes: {
        locale: "en-US",
      },
    }).chart
  })

  it("resolves fraction digits from explicit and unit-conversion settings", () => {
    const cases = [
      {
        value: 1.23456,
        fractionDigits: undefined,
        unitsConversionFractionDigits: undefined,
        expected: "1.235",
      },
      {
        value: 1.23456,
        fractionDigits: undefined,
        unitsConversionFractionDigits: 2,
        expected: "1.23",
      },
      {
        value: 1.23456,
        fractionDigits: null,
        unitsConversionFractionDigits: -1,
        expected: "1.2346",
      },
      {
        value: 1.2,
        fractionDigits: 3,
        unitsConversionFractionDigits: 0,
        expected: "1.200",
      },
      {
        value: 1.23456,
        fractionDigits: -1,
        unitsConversionFractionDigits: 2,
        expected: "1.23",
      },
    ]

    cases.forEach(({ value, fractionDigits, unitsConversionFractionDigits, expected }) => {
      expect(formatRegularNumber(chart, value, fractionDigits, unitsConversionFractionDigits)).toBe(
        expected
      )
    })
  })

  it("keeps 18-character regular numbers and switches longer values to exponential notation", () => {
    const regularValue = 12345678901234
    const exponentialValue = 123456789012345

    expect(formatRegularNumber(chart, regularValue)).toBe("12,345,678,901,234")
    expect(formatRegularNumber(chart, regularValue)).toHaveLength(18)
    expect(shouldUseExponential(chart, regularValue)).toBe(false)
    expect(formatNumber(chart, regularValue)).toBe("12,345,678,901,234")

    expect(formatRegularNumber(chart, exponentialValue)).toBe("123,456,789,012,345")
    expect(formatRegularNumber(chart, exponentialValue)).toHaveLength(19)
    expect(shouldUseExponential(chart, exponentialValue)).toBe(true)
    expect(formatNumber(chart, exponentialValue)).toBe("1.235e+14")
  })

  it("trims insignificant trailing zeroes from exponential mantissas", () => {
    expect(formatNumber(chart, 1000000000000000000)).toBe("1e+18")
    expect(formatNumber(chart, 1200000000000000000)).toBe("1.2e+18")
  })

  it("does not carry a minus sign for values that round to zero", () => {
    expect(formatNumber(chart, -0.0001, 2)).toBe("0.00")
    expect(formatNumber(chart, -0.4, 0)).toBe("0")
    expect(formatNumber(chart, -1.5, 1)).toBe("-1.5")
  })

  it("does not throw on out of range fraction digit counts", () => {
    expect(() => formatNumber(chart, 1.5, 101)).not.toThrow()
  })

  describe("on an engine that rejects signDisplay negative", () => {
    let formatOnOldEngine

    beforeEach(() => {
      const NativeNumberFormat = Intl.NumberFormat

      jest.spyOn(Intl, "NumberFormat").mockImplementation((locale, options) => {
        if (options?.signDisplay === "negative")
          throw new RangeError('invalid value "negative" for option signDisplay')

        return new NativeNumberFormat(locale, options)
      })

      jest.isolateModules(() => {
        formatOnOldEngine = require("./index").default
      })
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    it("formats numbers", () => {
      expect(formatOnOldEngine(chart, 1234.5, 1)).toBe("1,234.5")
      expect(formatOnOldEngine(chart, -1.5, 1)).toBe("-1.5")
    })

    it("does not carry a minus sign for values that round to zero", () => {
      expect(formatOnOldEngine(chart, -0.0001, 2)).toBe("0.00")
      expect(formatOnOldEngine(chart, -0.4, 0)).toBe("0")
    })
  })
})
