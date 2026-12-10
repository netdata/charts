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

const toSeconds2 = { ns2: 1e-18, us2: 1e-12, ms2: 1e-6, s2: 1 }
const labelScale = { ns2: 1e-18, µs2: 1e-12, ms2: 1e-6, s2: 1, ks2: 1e6, Ms2: 1e12 }

const displayedSeconds2 = (chart, value) => {
  const shown = parseFloat(String(chart.getConvertedValue(value)).replace(/,/g, ""))
  return shown * labelScale[chart.getUnitSign({ key: "units" })]
}

describe("squared time units", () => {
  it.each(["ns2", "us2", "ms2", "s2"])("keeps value and label consistent for 5 %s", async unit => {
    const chart = await load(unit, 5)

    expect(displayedSeconds2(chart, 5) / (5 * toSeconds2[unit])).toBeCloseTo(1, 6)
  })

  it.each(["ns2", "us2", "ms2", "s2"])("keeps large %s values consistent", async unit => {
    const chart = await load(unit, 5e9)

    expect(displayedSeconds2(chart, 5e9) / (5e9 * toSeconds2[unit])).toBeCloseTo(1, 6)
  })

  it("leaves non-squared time units unchanged", async () => {
    const ms = await load("ms", 5)
    const us = await load("us", 5)

    expect(ms.getUnitSign({ key: "units" })).toBe("ms")
    expect(ms.getConvertedValue(5)).toBe("5")
    expect(us.getUnitSign({ key: "units" })).toBe("µs")
    expect(us.getConvertedValue(5)).toBe("5")
  })
})
