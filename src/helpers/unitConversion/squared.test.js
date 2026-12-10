import unitConversion from "./index"
import { makeTestChart } from "@jest/testUtilities"

const payloadFor = (unit, value) => ({
  view: {
    units: [unit],
    dimensions: { ids: ["d"], names: ["d"], units: [unit] },
  },
  result: {
    labels: ["time", "d"],
    point: { value: 0, arp: 1, pa: 2 },
    data: [
      [1, value],
      [2, value],
    ],
  },
})

const load = async (unit, value) => {
  const { chart } = makeTestChart({ attributes: { units: [unit] } })
  unitConversion(chart)
  await new Promise(resolve => {
    chart.on("successFetch", () => resolve())
    chart.doneFetch(payloadFor(unit, value))
  })
  chart.trigger("yAxisChange")
  return chart
}

const toSeconds2 = {
  ns2: 1e-18,
  us2: 1e-12,
  ms2: 1e-6,
  s2: 1,
  h2: 3600 ** 2,
  d2: 86400 ** 2,
  mo2: 2629746 ** 2,
  a2: 31556952 ** 2,
}
const labelScale = {
  ns2: 1e-18,
  µs2: 1e-12,
  ms2: 1e-6,
  s2: 1,
  ks2: 1e6,
  Ms2: 1e12,
  Gs2: 1e18,
  Ts2: 1e24,
}

const displayedSeconds2 = (chart, value) => {
  const shown = parseFloat(String(chart.getConvertedValue(value)).replace(/,/g, ""))
  return shown * labelScale[chart.getUnitSign({ key: "units" })]
}

describe("squared time units", () => {
  it.each(["ns2", "us2", "ms2", "s2", "h2", "d2", "mo2", "a2"])(
    "keeps value and label consistent for 5 %s",
    async unit => {
      const chart = await load(unit, 5)

      expect(displayedSeconds2(chart, 5) / (5 * toSeconds2[unit])).toBeCloseTo(1, 3)
    }
  )

  it.each(["ns2", "us2", "ms2", "s2", "h2", "d2", "mo2", "a2"])(
    "keeps large %s values consistent",
    async unit => {
      const chart = await load(unit, 5e9)

      expect(displayedSeconds2(chart, 5e9) / (5e9 * toSeconds2[unit])).toBeCloseTo(1, 3)
    }
  )

  it("leaves non-squared time units unchanged", async () => {
    const ms = await load("ms", 5)
    const us = await load("us", 5)

    expect(ms.getUnitSign({ key: "units" })).toBe("ms")
    expect(ms.getConvertedValue(5)).toBe("5")
    expect(us.getUnitSign({ key: "units" })).toBe("µs")
    expect(us.getConvertedValue(5)).toBe("5")
  })

  it("leaves non-squared hours and days unchanged", async () => {
    const hours = await load("h", 5)
    const days = await load("d", 5)

    expect(hours.getConvertedValue(5)).toBe("5h")
    expect(days.getConvertedValue(5)).toBe("5d")
  })
})
