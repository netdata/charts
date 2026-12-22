import unitConverter, {
  unitsMissing,
  getUnitConfig,
  getNormalizedUnit,
  getNormalizedUnitConfig,
  getAlias,
  isScalable,
  isMetric,
  isBinary,
  isBit,
  isDecimalByte,
  getScales,
  getUnitsString,
  isRateUnit,
  stripRateUnit,
  isStateUnits,
  stateUnits,
} from "."
import scalableUnits from "./scalableUnits"

describe("units helpers", () => {
  describe("unitsMissing", () => {
    it("returns true for undefined units", () => {
      expect(unitsMissing("nonexistent_unit")).toBe(true)
    })

    it("returns false for existing units", () => {
      expect(unitsMissing("By")).toBe(false)
      expect(unitsMissing("s")).toBe(false)
      expect(unitsMissing("%")).toBe(false)
      expect(unitsMissing("requests/s")).toBe(false)
      expect(unitsMissing("unknown")).toBe(false)
      expect(unitsMissing("m3/min")).toBe(false)
    })

    it.each(["nm", "dB{mW}", "{resync}", "{resync}/s", "{channel}"])(
      "recognizes the emitted UCUM unit %s",
      unit => expect(unitsMissing(unit)).toBe(false)
    )

    it("returns boolean for any input", () => {
      expect(typeof unitsMissing("any_unit")).toBe("boolean")
      expect(typeof unitsMissing("")).toBe("boolean")
      expect(typeof unitsMissing(null)).toBe("boolean")
      expect(typeof unitsMissing(undefined)).toBe("boolean")
    })
  })

  describe("getUnitConfig", () => {
    it("returns config object with required properties", () => {
      const config = getUnitConfig("By")
      expect(config).toHaveProperty("is_scalable", true)
      expect(config).toHaveProperty("is_metric", true)
      expect(config).toHaveProperty("is_binary", true)
      expect(config).toHaveProperty("print_symbol", "B")
      expect(config).toHaveProperty("name", "bytes")
      // is_bit is added by getUnitConfig for unknown units, but By doesn't have it
      expect(config.is_bit).toBeUndefined()
    })

    it("returns actual unit config for known units", () => {
      const config = getUnitConfig("s")
      expect(config.is_metric).toBe(true)
      expect(config.is_scalable).toBe(true)
      expect(config.print_symbol).toBe("s")
      expect(config.name).toBe("seconds")
    })

    it("resolves Windows sensor units to metric specifications with scalable labels", () => {
      const cases = [
        ["lx", "lx", "lux", "lx", "klx"],
        ["Pa", "Pa", "pascals", "Pa", "kPa"],
        ["Ohm", "Ohm", "ohms", "\u03a9", "k\u03a9"],
        ["Ohms", "Ohm", "ohms", "\u03a9", "k\u03a9"],
      ]

      cases.forEach(([alias, unit, name, symbol, scaledSymbol]) => {
        expect(getAlias(alias)).toBe(unit)
        expect(unitsMissing(alias)).toBe(false)
        expect(getUnitConfig(alias)).toMatchObject({
          symbol: unit,
          name,
          print_symbol: symbol,
          is_metric: true,
          is_scalable: true,
          is_binary: false,
        })
        expect(getUnitsString(alias, "", unit)).toBe(symbol)
        expect(getUnitsString(alias, "k", unit)).toBe(scaledSymbol)
      })
    })

    it("uses the micro sign for microsecond display labels", () => {
      const config = getUnitConfig("us")
      expect(config.print_symbol).toBe("\u00b5s")
      expect(config.print_symbol).not.toBe("\u03bcs")
    })

    it("returns default config for unknown units", () => {
      const config = getUnitConfig("unknown_unit")
      expect(config).toEqual({
        is_scalable: true,
        is_metric: false,
        is_binary: false,
        is_bit: false,
        print_symbol: "unknown_unit",
        name: "unknown_unit",
      })
    })

    it("keeps resync count and rate metadata distinct", () => {
      expect(getUnitConfig("{resync}")).toMatchObject({
        name: "resyncs",
        print_symbol: "resyncs",
      })
      expect(getUnitConfig("{resync}/s")).toMatchObject({
        name: "resyncs per second",
        print_symbol: "resyncs/s",
      })
    })

    it("provides the channel count label", () => {
      expect(getUnitConfig("{channel}")).toMatchObject({
        name: "channels",
        print_symbol: "channels",
      })
    })

    it("handles null units", () => {
      const config = getUnitConfig(null)
      expect(config.print_symbol).toBe("")
      expect(config.name).toBe("")
    })

    it("handles undefined units", () => {
      const config = getUnitConfig(undefined)
      expect(config.print_symbol).toBe("")
      expect(config.name).toBe("")
    })

    it("preserves unit string for unknown units", () => {
      const config = getUnitConfig("custom/second")
      expect(config.print_symbol).toBe("custom/second")
      expect(config.name).toBe("custom/second")
    })
  })

  describe("getAlias", () => {
    it("returns alias for known aliases", () => {
      expect(getAlias("% of time working")).toBe("%")
      expect(getAlias("seconds")).toBe("s")
      expect(getAlias("bytes")).toBe("By")
    })

    it("accepts both microsecond characters as aliases", () => {
      expect(getAlias("\u00b5s")).toBe("us")
      expect(getAlias("\u03bcs")).toBe("us")
    })

    it("aliases the receiver's dBm annotation to the Netdata unit", () => {
      expect(getAlias("dB{mW}")).toBe("dB[mW]")
    })

    it("keeps the legacy pluralized unit string resolving", () => {
      expect(getAlias("concurrent file accesseses")).toBe("{concurrent file accesses}")
    })

    it("aliases source-scaled Agent units without losing their denominator", () => {
      expect(getAlias("KB")).toBe("KBy")
      expect(getAlias("MiB")).toBe("MiBy")
      expect(getAlias("MB")).toBe("MBy")
      expect(getAlias("GB")).toBe("GBy")
      expect(getAlias("TB")).toBe("TBy")
      expect(getAlias("PB")).toBe("PBy")
      expect(getAlias("GBy")).toBe("GBy")
      expect(getAlias("TiB")).toBe("TiBy")
      expect(getAlias("PiB")).toBe("PiBy")
      expect(getAlias("MB/s")).toBe("MBy/s")
      expect(getAlias("GB/s")).toBe("GBy/s")
      expect(getAlias("kilobytes/s")).toBe("KBy/s")
      expect(getAlias("kilobytes per operation")).toBe("KBy/{operation}")
      expect(getAlias("bits")).toBe("bit")
      expect(getAlias("bits/s")).toBe("bit/s")
      expect(getAlias("kilobits")).toBe("Kibit")
      expect(getAlias("kbit/s")).toBe("Kibit/s")
      expect(getAlias("megabits")).toBe("Mibit")
      expect(getAlias("Mbps")).toBe("Mibit/s")
      expect(getAlias("MHz")).toBe("MHz")
      expect(getAlias("microsecond")).toBe("us")
      expect(getAlias("millisecond")).toBe("ms")
      expect(getAlias("nanosecond")).toBe("ns")
      expect(getAlias("nanoseconds")).toBe("ns")
      expect(getAlias("second")).toBe("s")
      expect(getAlias("sec")).toBe("s")
      expect(getAlias("secs")).toBe("s")
      expect(getAlias("hr")).toBe("h")
      expect(getAlias("hrs")).toBe("h")
      expect(getAlias("Celcius")).toBe("Cel")
      expect(getAlias("Joules")).toBe("J")
      expect(getAlias("pcent")).toBe("%")
      expect(getAlias("minutes")).toBe("min")
      expect(getAlias("hours")).toBe("h")
      expect(getAlias("weeks")).toBe("wk")
      expect(getAlias("months")).toBe("mo")
      expect(getAlias("years")).toBe("a")
      expect(getAlias("KiB/operation")).toBe("KiBy/{operation}")
      expect(getAlias("milliseconds/request")).toBe("ms/{request}")
      expect(getAlias("milliseconds/run")).toBe("ms/{run}")
      expect(getAlias("milliseconds/operation")).toBe("ms/{operation}")
      expect(getAlias("usec/s")).toBe("us/s")
      expect(getAlias("gigabytes")).toBe("GBy")
      expect(getAlias("GiB/s")).toBe("GiBy/s")
      expect(getAlias("millicpu")).toBe("m[CPU]")
      expect(getAlias("milliamps")).toBe("mA")
      expect(getAlias("millivolts")).toBe("mV")
      expect(getAlias("mJ/s")).toBe("mW")
      expect(getAlias("dBm")).toBe("dB[mW]")
    })

    it("aliases the additional verified Netdata unit strings", () => {
      expect(getAlias("scopes")).toBe("{scope}")
      expect(getAlias("values")).toBe("{value}")
      expect(getAlias("fields")).toBe("{field}")
      expect(getAlias("buckets")).toBe("{bucket}")
      expect(getAlias("buckets/s")).toBe("{bucket}/s")
      expect(getAlias("count/s")).toBe("{count}/s")
      expect(getAlias("unknown")).toBe("{item}")
      expect(getAlias("m3/min")).toBe("m3/min")
      expect(getAlias("dimensions")).toBe("{dimension}")
      expect(getAlias("models")).toBe("{model}")
      expect(getAlias("profile_units")).toBe("{profile unit}")
      expect(getAlias("vus")).toBe("{virtual user}")
      expect(getAlias("iterations")).toBe("{iteration}")
      expect(getAlias("kb/s")).toBe("Kibit/s")
      expect(getAlias("tests/s")).toBe("{test}/s")
      expect(getAlias("worker processes")).toBe("{worker process}")
      expect(getAlias("app pool status")).toBe("{status}")
      expect(getAlias("app pool worker processes")).toBe("{worker process}")
      expect(getAlias("app pool failures")).toBe("{app pool failure}")
      expect(getAlias("app pool recycles")).toBe("{app pool recycle}")
      expect(getAlias("app pool uptime")).toBe("app pool uptime")
      expect(getAlias("w3svc w3wp")).toBe("w3svc w3wp")
      expect(getAlias("failed servers")).toBe("{failed server}")
      expect(getAlias("health servers")).toBe("{health server}")
      expect(getAlias("maintenance servers")).toBe("{maintenance server}")
      expect(getAlias("responses")).toBe("{response}")
    })

    it("returns original unit if no alias exists but unit is known", () => {
      expect(getAlias("By")).toBe("By")
      expect(getAlias("s")).toBe("s")
      expect(getAlias("%")).toBe("%")
    })

    it("finds curly brace variants", () => {
      // Test with actual curly brace units from all.js
      const result = getAlias("custom")
      // If {custom} doesn't exist, it should return "custom"
      expect(typeof result).toBe("string")
    })

    it("handles units with slashes", () => {
      // Mock the all.js structure to test slash handling
      // Test with existing slash patterns from all.js
      // actions/s is aliased to {action}/s
      expect(getAlias("actions/s")).toBe("{action}/s")
    })

    it("returns original unit if no match found", () => {
      expect(getAlias("completely_unknown")).toBe("completely_unknown")
    })
  })

  describe("getNormalizedUnit", () => {
    it("returns the base unit for pre-scaled binary and metric units", () => {
      expect(getNormalizedUnit("KiBy")).toBe("By")
      expect(getNormalizedUnit("KiBy/s")).toBe("By/s")
      expect(getNormalizedUnit("KiBy/{operation}")).toBe("By/{operation}")
      expect(getNormalizedUnit("GiBy")).toBe("By")
      expect(getNormalizedUnit("GiBy/s")).toBe("By/s")
      expect(getNormalizedUnit("TiBy")).toBe("By")
      expect(getNormalizedUnit("PiBy")).toBe("By")
      expect(getNormalizedUnit("KBy")).toBe("By")
      expect(getNormalizedUnit("MBy")).toBe("By")
      expect(getNormalizedUnit("GBy")).toBe("By")
      expect(getNormalizedUnit("TBy")).toBe("By")
      expect(getNormalizedUnit("PBy")).toBe("By")
      expect(getNormalizedUnit("GBy/s")).toBe("By/s")
      expect(getNormalizedUnit("KBy/{operation}")).toBe("By/{operation}")
      expect(getNormalizedUnit("ms")).toBe("s")
      expect(getNormalizedUnit("ms/{request}")).toBe("s/{request}")
      expect(getNormalizedUnit("Mibit/s")).toBe("bit/s")
      expect(getNormalizedUnit("kb/s")).toBe("bit/s")
      expect(getNormalizedUnit("MHz")).toBe("Hz")
      expect(getNormalizedUnit("m[CPU]")).toBe("[CPU]")
      expect(getNormalizedUnit("min")).toBe("s")
      expect(getNormalizedUnit("h")).toBe("s")
      expect(getNormalizedUnit("d")).toBe("s")
      expect(getNormalizedUnit("wk")).toBe("s")
      expect(getNormalizedUnit("mo")).toBe("s")
      expect(getNormalizedUnit("a")).toBe("s")
      expect(getNormalizedUnit("mA")).toBe("Ampere")
      expect(getNormalizedUnit("mW")).toBe("W")
      expect(getNormalizedUnit("unknown")).toBe("{item}")
    })

    it("keeps non-scalable special units in their source unit", () => {
      expect(getNormalizedUnit("dB[mW]")).toBe("dB[mW]")
      expect(getNormalizedUnit("dB{mW}")).toBe("dB[mW]")
    })

    it("normalizes nanometers through the meter base unit", () => {
      expect(getNormalizedUnit("nm")).toBe("m")
      expect(getNormalizedUnitConfig("nm").name).toBe("meters")
    })

    it("returns normalized unit config labels", () => {
      expect(getNormalizedUnitConfig("KiBy").name).toBe("bytes")
      expect(getNormalizedUnitConfig("ms/{request}").name).toBe("seconds per request")
      expect(getNormalizedUnitConfig("m[CPU]").name).toBe("cores")
      expect(getNormalizedUnitConfig("B[mW]").name).toBe("bels milliwatt")
      expect(getNormalizedUnitConfig("dB[mW]").name).toBe("decibels milliwatt")
      expect(getNormalizedUnitConfig("{concurrent file accesses}").name).toBe("concurrent file accesses")
      expect(getNormalizedUnitConfig("unknown").name).toBe("items")
    })
  })

  describe("isScalable", () => {
    it("returns true for scalable units", () => {
      expect(isScalable("By")).toBe(true)
      expect(isScalable("s")).toBe(true)
      expect(isScalable("bit")).toBe(true)
      expect(isScalable("unknown")).toBe(true)
    })

    it("returns false for non-scalable units", () => {
      expect(isScalable("%")).toBe(false)
      expect(isScalable("m3/min")).toBe(false)
      // Most units default to scalable, find actual non-scalable ones
      const config = getUnitConfig("%")
      expect(config.is_scalable).toBe(false)
    })

    it("handles string input", () => {
      expect(isScalable("unknown_unit")).toBe(true) // defaults to scalable
    })

    it("handles unit config object input", () => {
      const scalableConfig = { is_scalable: true }
      const nonScalableConfig = { is_scalable: false }

      expect(isScalable(scalableConfig)).toBe(true)
      expect(isScalable(nonScalableConfig)).toBe(false)
    })

    it("handles empty or undefined input", () => {
      expect(isScalable("")).toBe(true)
      expect(isScalable()).toBe(true)
      expect(isScalable(null)).toBeUndefined()
    })
  })

  describe("isMetric", () => {
    it("returns true for metric units", () => {
      expect(isMetric("s")).toBe(true)
      expect(isMetric("By")).toBe(true) // bytes is metric in all.js
    })

    it("returns false for non-metric units", () => {
      expect(isMetric("%")).toBe(false)
      // Note: By (bytes) is actually metric:true in all.js
    })

    it("handles unit config object input", () => {
      const metricConfig = { is_metric: true }
      const nonMetricConfig = { is_metric: false }

      expect(isMetric(metricConfig)).toBe(true)
      expect(isMetric(nonMetricConfig)).toBe(false)
    })

    it("handles empty or undefined input", () => {
      expect(isMetric("")).toBe(false)
      expect(isMetric()).toBe(false)
    })
  })

  describe("isBinary", () => {
    it("returns true for binary units", () => {
      expect(isBinary("By")).toBe(true)
    })

    it("returns false for non-binary units", () => {
      expect(isBinary("s")).toBe(false)
      expect(isBinary("bit")).toBe(false)
      expect(isBinary("%")).toBe(false)
    })

    it("handles unit config object input", () => {
      const binaryConfig = { is_binary: true }
      const nonBinaryConfig = { is_binary: false }

      expect(isBinary(binaryConfig)).toBe(true)
      expect(isBinary(nonBinaryConfig)).toBe(false)
    })

    it("handles empty or undefined input", () => {
      expect(isBinary("")).toBe(false)
      expect(isBinary()).toBe(false)
    })
  })

  describe("isBit", () => {
    it("returns true for bit units", () => {
      expect(isBit("bit")).toBe(true)
    })

    it("returns false for non-bit units", () => {
      // Units without is_bit property return undefined
      expect(isBit("By")).toBeUndefined()
      expect(isBit("s")).toBeUndefined()
      expect(isBit("%")).toBeUndefined()
    })

    it("handles unit config object input", () => {
      const bitConfig = { is_bit: true }
      const nonBitConfig = { is_bit: false }

      expect(isBit(bitConfig)).toBe(true)
      expect(isBit(nonBitConfig)).toBe(false)
    })

    it("handles empty or undefined input", () => {
      expect(isBit("")).toBe(false)
      expect(isBit()).toBe(false)
    })
  })

  describe("isDecimalByte", () => {
    it("returns true for decimal byte units", () => {
      expect(isDecimalByte("KBy")).toBe(true)
      expect(isDecimalByte("MBy")).toBe(true)
      expect(isDecimalByte("GBy")).toBe(true)
      expect(isDecimalByte("TBy")).toBe(true)
      expect(isDecimalByte("PBy")).toBe(true)
      expect(isDecimalByte("MBy/s")).toBe(true)
      expect(isDecimalByte("KBy/{operation}")).toBe(true)
    })

    it("returns false for binary byte units", () => {
      expect(isDecimalByte("KiBy")).toBe(false)
      expect(isDecimalByte("MiBy")).toBe(false)
      expect(isDecimalByte("GiBy")).toBe(false)
      expect(isDecimalByte("TiBy")).toBe(false)
      expect(isDecimalByte("PiBy")).toBe(false)
    })
  })

  describe("getScales", () => {
    it("returns empty arrays for non-scalable units", () => {
      const [keys, values] = getScales("%")
      expect(keys).toEqual([])
      expect(values).toEqual({})
    })

    it("returns binary scales for binary units", () => {
      const [keys, values] = getScales("By")
      expect(keys).toContain("1")
      expect(keys).toContain("Ki")
      expect(keys).toContain("Mi")
      expect(values).toBe(scalableUnits.binary)
    })

    it("returns decimal byte scales for decimal byte units", () => {
      const [keys, values] = getScales("MBy")
      expect(keys).toContain("K")
      expect(keys).toContain("G")
      expect(values).toBe(scalableUnits.decimalBytes)
    })

    it("returns num scales for bit units", () => {
      const [keys, values] = getScales("bit")
      expect(keys).toContain("1")
      expect(keys).toContain("k")
      expect(keys).toContain("M")
      expect(values).toBe(scalableUnits.num)
    })

    it("returns num scales for metric units", () => {
      const [keys, values] = getScales("s")
      expect(keys).toContain("1")
      expect(keys).toContain("k")
      expect(keys).toContain("m")
      expect(keys).toContain("u")
      expect(values).toBe(scalableUnits.num)
    })

    it("returns decimal scales for other scalable units", () => {
      const [keys, values] = getScales("unknown_scalable")
      expect(keys).toEqual(["1", "K", "M", "B", "T"])
      expect(values).toBe(scalableUnits.decimal)
    })
  })

  describe("getUnitsString", () => {
    it("returns base label for non-scalable units", () => {
      const result = getUnitsString("%", "", "%")
      expect(result).toBe("%")
    })

    it("returns base label with config for non-scalable units", () => {
      const config = { print_symbol: "%", name: "percentage" }
      const result = getUnitsString(config, "", "percent")
      expect(result).toBe("%")
    })

    it("returns long name when requested for non-scalable units", () => {
      const config = { print_symbol: "%", name: "percentage" }
      const result = getUnitsString(config, "", "percent", true)
      expect(result).toBe("percentage")
    })

    it("combines prefix and base for metric units", () => {
      const result = getUnitsString("s", "k", "s")
      expect(result).toBe("ks")
    })

    it("combines prefix and base for binary units", () => {
      const result = getUnitsString("By", "Ki", "B")
      expect(result).toBe("KiB")
    })

    it("combines prefix and base for bit units", () => {
      const result = getUnitsString("bit", "k", "bit")
      expect(result).toBe("kbit")
    })

    it("uses scale-only format for counted scalable units", () => {
      const result = getUnitsString("unknown_scalable", "K", "items")
      expect(result).toBe("K")
    })

    it("uses scale-only format for request rate units", () => {
      const result = getUnitsString("{request}/s", "M", "requests/s")
      expect(result).toBe("M")
    })

    it("uses scale-only format for raw alias request rate units", () => {
      const result = getUnitsString("requests/s", "M", "requests/s")
      expect(result).toBe("M")
    })

    it("uses scale-only format for verified count rate aliases", () => {
      expect(getUnitsString("buckets/s", "M", "buckets/s")).toBe("M")
      expect(getUnitsString("count/s", "M", "count/s")).toBe("M")
    })

    it("treats the unknown sentinel as a generic scalable item count", () => {
      expect(getUnitsString("unknown", "", "items")).toBe("")
      expect(getUnitsString("unknown", "M", "items")).toBe("M")
    })

    it("keeps verified literal units non-scaled", () => {
      expect(getUnitsString("m3/min", "K", "m3/min")).toBe("m3/min")
    })

    it("can force full decimal prefix format for counted scalable units", () => {
      const result = getUnitsString("unknown_scalable", "K", "items", false, { mode: "full" })
      expect(result).toBe("K items")
    })

    it("handles empty prefix", () => {
      const result = getUnitsString("s", "", "s")
      expect(result).toBe("s")
    })

    it("hides unit labels for compact duration values", () => {
      const result = getUnitsString("s", "", "h:mm:ss")
      expect(result).toBe("")
    })

    it("handles long format for prefixes", () => {
      const result = getUnitsString("s", "k", "seconds", true)
      expect(result).toBe("kiloseconds")
    })

    it("uses the generic item label when full units are requested", () => {
      const result = getUnitsString("unknown", "", "", false, { mode: "full" })
      expect(result).toBe("items")
    })

    it("hides units with empty print_symbol like {boolean}", () => {
      const result = getUnitsString("{boolean}", "", "{boolean}")
      expect(result).toBe("")
    })

    it("shows non-scalable units like percentage when base is empty", () => {
      const result = getUnitsString("%", "", "")
      expect(result).toBe("%")
    })

    it("uses base over print_symbol for scaled units", () => {
      const result = getUnitsString("By", "Mi", "B")
      expect(result).toBe("MiB")
    })

    it("shows the prefix once for pre-scaled units with normalized base units", () => {
      expect(getUnitsString("KiBy/{operation}", "Mi", "By/{operation}")).toBe("MiB/op")
      expect(getUnitsString("MBy", "G", "By")).toBe("GB")
      expect(getUnitsString("MBy/s", "K", "By/s")).toBe("KB/s")
      expect(getUnitsString("kb/s", "M", "bit/s")).toBe("Mbit/s")
      expect(getUnitsString("KBy/{operation}", "M", "By/{operation}")).toBe("MB/op")
      expect(getUnitsString("ms/{request}", "u", "s/{request}")).toBe("\u00b5s/req")
      expect(getUnitsString("ms/{operation}", "", "s/{operation}")).toBe("s/op")
      expect(getUnitsString("mA", "k", "Ampere")).toBe("kA")
    })

    it("keeps full compound units when explicitly requested", () => {
      expect(getUnitsString("KiBy/{operation}", "Mi", "By/{operation}", false, { mode: "full" }))
        .toBe("MiB/operation")
      expect(getUnitsString("ms/{request}", "u", "s/{request}", true)).toBe(
        "microseconds per request"
      )
    })

    it("does not compact per-second duration rate units", () => {
      expect(getUnitsString("ms/s", "m", "s/s")).toBe("ms/s")
      expect(getUnitsString("ms/s", "", "s/s")).toBe("s/s")
    })

    it("labels CPU cores without using CPU for whole-core scale", () => {
      expect(getUnitsString("m[CPU]", "m", "[CPU]")).toBe("mCPU")
      expect(getUnitsString("c[CPU]", "c", "[CPU]")).toBe("cCPU")
      expect(getUnitsString("m[CPU]", "", "[CPU]")).toBe("core")
      expect(getUnitsString("m[CPU]", "", "[CPU]", true)).toBe("cores")
    })
  })

  describe("default export (unitConverter)", () => {
    let mockChart

    beforeEach(() => {
      mockChart = {
        getAttribute: jest.fn(),
        updateAttribute: jest.fn(),
      }
    })

    it("returns original value for original method", () => {
      const result = unitConverter(mockChart, "original", 100)
      expect(result).toBe(100)
    })

    it("divides value for divide method", () => {
      const result = unitConverter(mockChart, "divide", 1000, 10)
      expect(result).toBe(100)
    })

    it("applies make function for adjust method", () => {
      const makeFn = jest.fn(value => value * 2)
      const result = unitConverter(mockChart, "adjust", 50, makeFn)
      expect(result).toBe(100)
      expect(makeFn).toHaveBeenCalledWith(50)
    })

    it("falls back to original for unknown methods", () => {
      const result = unitConverter(mockChart, "unknown_method", 42)
      expect(result).toBe(42)
    })

    it("handles conversable unit methods", () => {
      // This would be tested more thoroughly with actual conversableUnits data
      const result = unitConverter(mockChart, "seconds-ms", 1000)
      expect(typeof result).toBe("number")
    })

    it("handles null/undefined values gracefully", () => {
      expect(unitConverter(mockChart, "original", null)).toBeNull()
      expect(unitConverter(mockChart, "original", undefined)).toBeUndefined()
      expect(unitConverter(mockChart, "original", 0)).toBe(0)
    })
  })

  describe("edge cases and error handling", () => {
    it("handles malformed unit strings", () => {
      expect(() => getUnitConfig("")).not.toThrow()
      expect(() => getAlias("")).not.toThrow()
      expect(() => isScalable("")).not.toThrow()
    })

    it("handles numeric inputs where strings expected", () => {
      expect(() => getUnitConfig(123)).not.toThrow()
      expect(() => getAlias(123)).not.toThrow()
    })

    it("handles complex slash patterns in getAlias", () => {
      // Test deep slash patterns
      const complexUnit = "requests/per/second/avg"
      const result = getAlias(complexUnit)
      expect(typeof result).toBe("string")
    })

    it("preserves object references for scale data", () => {
      const [, binaryScales] = getScales("By")
      const [, metricScales] = getScales("s")

      expect(binaryScales).toBe(scalableUnits.binary)
      expect(metricScales).toBe(scalableUnits.num)
    })
  })

  describe("rate units", () => {
    it("detects only string units ending with a rate suffix", () => {
      expect(isRateUnit("bytes/s")).toBe(true)
      expect(isRateUnit("bytes")).toBe(false)
      expect(isRateUnit("/s")).toBe(true)
      expect(isRateUnit(undefined)).toBe(false)
      expect(isRateUnit(123)).toBe(false)
    })

    it("strips the rate suffix only from rate units and leaves others untouched", () => {
      expect(stripRateUnit("bytes/s")).toBe("bytes")
      expect(stripRateUnit("requests")).toBe("requests")
      expect(stripRateUnit("/s")).toBe("")
      expect(stripRateUnit(undefined)).toBe(undefined)
    })
  })
  describe("state units", () => {
    it("detects the canonical state unit names", () => {
      expect(isStateUnits("state")).toBe(true)
      expect(isStateUnits("status")).toBe(true)
      expect(isStateUnits("boolean")).toBe(true)
    })

    it("detects the curly forms", () => {
      expect(isStateUnits("{state}")).toBe(true)
      expect(isStateUnits("{status}")).toBe(true)
      expect(isStateUnits("{boolean}")).toBe(true)
    })

    it("resolves collector-specific spellings through the alias table", () => {
      expect(isStateUnits("app pool status")).toBe(true)
      expect(isStateUnits("exit status")).toBe(true)
    })

    it("is case-insensitive and tolerates padding", () => {
      expect(isStateUnits("Status")).toBe(true)
      expect(isStateUnits(" STATE ")).toBe(true)
    })

    it("rejects counter, rate, duration and percentage units", () => {
      expect(isStateUnits("containers")).toBe(false)
      expect(isStateUnits("queries/s")).toBe(false)
      expect(isStateUnits("sessions")).toBe(false)
      expect(isStateUnits("connections")).toBe(false)
      expect(isStateUnits("seconds")).toBe(false)
      expect(isStateUnits("%")).toBe(false)
      expect(isStateUnits("bytes/s")).toBe(false)
    })

    it("requires every unit in an array to be a state unit", () => {
      expect(isStateUnits(["state"])).toBe(true)
      expect(isStateUnits(["status", "boolean"])).toBe(true)
      expect(isStateUnits(["state", "bytes/s"])).toBe(false)
    })

    it("rejects empty, missing and non-string units", () => {
      expect(isStateUnits([])).toBe(false)
      expect(isStateUnits([""])).toBe(false)
      expect(isStateUnits(undefined)).toBe(false)
      expect(isStateUnits(null)).toBe(false)
      expect(isStateUnits(42)).toBe(false)
    })

    it("exposes the canonical alias set", () => {
      expect(stateUnits.has("{state}")).toBe(true)
      expect(stateUnits.has("{status}")).toBe(true)
      expect(stateUnits.has("{boolean}")).toBe(true)
    })
  })

  describe("lookup keys", () => {
    it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
      "treats %s as an unknown unit",
      key => {
        expect(unitsMissing(key)).toBe(true)
        expect(getAlias(key)).toBe(key)
        expect(getUnitConfig(key).print_symbol).toBe(key)
      }
    )

    it("stays case sensitive", () => {
      expect(unitsMissing("Bytes")).toBe(true)
      expect(getUnitConfig("Bytes").print_symbol).toBe("Bytes")
      expect(getAlias("Bytes")).toBe("Bytes")
    })
  })
})
