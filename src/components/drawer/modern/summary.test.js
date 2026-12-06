import { waitFor } from "@testing-library/react"
import { makeTestChart } from "@jest/testUtilities"
import systemLoadLine from "../../../../fixtures/systemLoadLine"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import { transformWeightsData } from "../drillDown/dataTransformer"
import {
  getAnomalyPeak,
  getPeakTarget,
  getChange,
  getChanges,
  getPeak,
  getRangeAround,
  getTopContributors,
  getTopRelated,
  contributorsMixUnits,
} from "./summary"

const [loadPayload] = systemLoadLine

const withAnomalyAt = (row, rate) =>
  makePayload({
    context: "anomaly.cpu",
    title: "CPU",
    unit: "percentage",
    dimensions: [
      {
        id: "user",
        values: makeWave({ center: 50, amplitude: 30 }),
        anomalyRates: Array.from({ length: 97 }, (_, index) => (index === row ? rate : 0)),
      },
    ],
  })

const makeLoadedChart = async (payload, attributes) => {
  const { chart } = makeTestChart({ attributes })
  chart.doneFetch(payload)
  await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))
  return chart
}

describe("Expanded view summary", () => {
  it("finds the highest value in the window with its series and time", async () => {
    const chart = await makeLoadedChart(loadPayload)
    const { all } = chart.getPayload()
    const ids = chart.getVisibleDimensionIds()

    let expected = { value: -Infinity }
    all.forEach((row, index) =>
      ids.forEach(id => {
        const value = chart.getDimensionValue(id, index)
        if (value > expected.value) expected = { value, id, row: index, timestamp: row[0] }
      })
    )

    expect(getPeak(chart)).toEqual(expected)
  })

  describe("peak on signed data", () => {
    const flat = value => Array.from({ length: 97 }, () => value)
    const signed = makePayload({
      context: "signed.flow",
      title: "Flow",
      unit: "requests",
      dimensions: [
        { id: "down", values: flat(-100) },
        { id: "up", values: flat(5) },
      ],
    })

    it("reports the highest signed value when the chart keeps signs", async () => {
      const chart = await makeLoadedChart(signed, { abs: false })

      expect(getPeak(chart)).toMatchObject({ id: "up", value: 5 })
    })

    it("reports magnitudes when the chart shows absolute values", async () => {
      const chart = await makeLoadedChart(signed, { abs: true })

      expect(getPeak(chart)).toMatchObject({ id: "down", value: 100 })
    })

    it("has no peak when every value is missing", async () => {
      const chart = await makeLoadedChart(
        makePayload({
          context: "empty.flow",
          title: "Flow",
          unit: "requests",
          dimensions: [{ id: "gap", values: flat(null) }],
        }),
        { abs: false }
      )

      expect(getPeak(chart)).toBeNull()
    })

    it("searches only the given range", async () => {
      const values = flat(1)
      values[10] = 50
      values[80] = 90
      const chart = await makeLoadedChart(
        makePayload({
          context: "range.flow",
          title: "Flow",
          unit: "requests",
          dimensions: [{ id: "one", values }],
        })
      )
      const { all } = chart.getPayload()
      const range = [all[0][0] / 1000, all[40][0] / 1000]

      expect(getPeak(chart)).toMatchObject({ value: 90, row: 80 })
      expect(getPeak(chart, range)).toMatchObject({ value: 50, row: 10 })
      expect(getPeak(chart, [all[90][0] / 1000, all[96][0] / 1000])).toMatchObject({ value: 1 })
    })

    it("takes the ordinary peak only when the range has no anomaly", async () => {
      const chart = await makeLoadedChart(withAnomalyAt(5, 60))
      const { all } = chart.getPayload()

      const withAnomaly = getPeakTarget(chart, [all[0][0] / 1000, all[10][0] / 1000])
      const without = getPeakTarget(chart, [all[20][0] / 1000, all[30][0] / 1000])

      expect(withAnomaly.anomaly).toMatchObject({ row: 5 })
      expect(withAnomaly.peak).toBeNull()
      expect(without.anomaly).toBeNull()
      expect(without.peak).toMatchObject({ id: "user" })
    })

    it("limits the anomaly peak to the given range", async () => {
      const chart = await makeLoadedChart(withAnomalyAt(5, 60))
      const { all } = chart.getPayload()

      expect(getAnomalyPeak(chart, [all[0][0] / 1000, all[10][0] / 1000])).toMatchObject({ row: 5 })
      expect(getAnomalyPeak(chart, [all[20][0] / 1000, all[30][0] / 1000])).toBeNull()
    })
  })

  it("has no peak before data arrives", () => {
    const { chart } = makeTestChart()

    expect(getPeak(chart)).toBeNull()
  })

  it("reports no anomaly peak for a calm window", async () => {
    const chart = await makeLoadedChart(withAnomalyAt(5, 0))

    expect(getAnomalyPeak(chart)).toBeNull()
  })

  it("reports the anomaly peak with its time and period count", async () => {
    const chart = await makeLoadedChart(withAnomalyAt(5, 60))

    expect(getAnomalyPeak(chart)).toEqual({
      rate: 60,
      periods: 1,
      row: 5,
      timestamp: chart.getPayload().all[5][0],
    })
  })

  it("pads a moment into a range inside the window", async () => {
    const chart = await makeLoadedChart(loadPayload)
    const { all } = chart.getPayload()
    const first = all[0][0] / 1000
    const last = all[all.length - 1][0] / 1000

    const [after, before] = getRangeAround(chart, all[10][0])
    expect(after).toBeLessThan(all[10][0] / 1000)
    expect(before).toBeGreaterThan(all[10][0] / 1000)
    expect(after).toBeGreaterThanOrEqual(Math.floor(first))
    expect(before).toBeLessThanOrEqual(Math.ceil(last))

    expect(getRangeAround(chart, all[0][0])[0]).toBe(Math.floor(first))
  })

  it("expresses the current window against each earlier period", () => {
    const periods = [
      { id: "selected", isBase: true, stats: { avg: 12 } },
      { id: "24h", label: "24 hours before", stats: { avg: 10 } },
      { id: "7d", label: "7 days before", stats: { avg: 16 } },
      { id: "30d", label: "30 days before", stats: null },
      { id: "zero", label: "Zero", stats: { avg: 0 } },
    ]

    expect(getChanges(periods)).toEqual([
      { id: "24h", label: "24 hours before", percent: 20, now: 12, then: 10 },
      { id: "7d", label: "7 days before", percent: -25, now: 12, then: 16 },
      { id: "zero", label: "Zero", percent: null, now: 12, then: 0 },
    ])
    expect(getChanges([])).toEqual([])
  })

  it("measures change as now against then, and has no percent without a then", () => {
    expect(getChange(12, 10)).toEqual({ percent: 20, now: 12, then: 10 })
    expect(getChange(8, 10)).toEqual({ percent: -20, now: 8, then: 10 })
    expect(getChange(8, -10)).toEqual({ percent: 180, now: 8, then: -10 })
    expect(getChange(5, 0)).toEqual({ percent: null, now: 5, then: 0 })
    expect(getChange(5, null)).toBeNull()
    expect(getChange(undefined, 5)).toBeNull()
  })

  it("ranks contributors at the first level that splits", () => {
    const leaf = (label, contribution, anomalyRate = 0) => ({
      id: label,
      label,
      contribution,
      anomalyRate,
      unit: "B",
      unitDimensionId: label,
      groupedBy: { dimension: label },
      children: [],
    })
    const tree = [
      {
        id: "node",
        label: "node",
        contribution: 100,
        children: [leaf("user", 30, 4), leaf("system", 60), leaf("iowait", 10), leaf("irq", 0)],
      },
    ]

    expect(getTopContributors(tree, 2, ["dimension"])).toEqual([
      {
        id: "system",
        label: "system",
        share: 60,
        anomalyRate: 0,
        groupedBy: { dimension: "system" },
        level: "dimension",
      },
      {
        id: "user",
        label: "user",
        share: 30,
        anomalyRate: 4,
        groupedBy: { dimension: "user" },
        level: "dimension",
      },
    ])
    expect(getTopContributors([])).toEqual([])
  })

  describe("contributors whose units differ", () => {
    const leaf = (id, contribution, unit) => ({
      id,
      label: id,
      contribution,
      unit,
      unitDimensionId: id,
      groupedBy: { dimension: id },
    })

    it("lists none, and says so, when the candidates mix units", () => {
      const tree = [leaf("pct", 30, "%"), leaf("rate", 10, "By/s")]

      expect(getTopContributors(tree, 3, ["dimension"])).toEqual([])
      expect(contributorsMixUnits(tree)).toBe(true)
    })

    describe("on a chart split by node", () => {
      const nodeRows = (units, groupBy = ["node"]) => {
        const ids = ["value,node-a", "value,node-b", "value,node-c"]
        const { chart: split } = makeTestChart({
          attributes: {
            units: [...new Set(units)],
            desiredUnits: units.map(() => "auto"),
            viewDimensions: { grouped: ["dimension", "node"], ids, names: ids, units },
            dimensionIds: ids,
          },
        })
        split.updateDimensions()
        const result = ["node-a", "node-b"].map((id, index) => ({
          id,
          nm: id,
          v: [
            [0, 0, 0, 30 - index * 20, 1],
            [1, 2, 3, 4, 100, 0],
          ],
        }))
        return transformWeightsData({ result }, groupBy, split)
      }

      it("lists nodes that share a unit, though another node's unit differs", () => {
        expect(
          getTopContributors(nodeRows(["MiB/s", "MiB/s", "ms"]), 3, ["node"]).map(
            ({ id, share }) => [id, share]
          )
        ).toEqual([
          ["node-a", 75],
          ["node-b", 25],
        ])
      })

      it("lists none when the nodes differ in unit", () => {
        const rows = nodeRows(["MiB/s", "ms", "ms"])

        expect(getTopContributors(rows, 3, ["node"])).toEqual([])
        expect(contributorsMixUnits(rows)).toBe(true)
      })

      it("lists none when the rows' units are unknown", () => {
        const rows = nodeRows(["MiB/s", "ms", "ms"], ["instance"])

        expect(getTopContributors(rows, 3, ["instance"])).toEqual([])
        expect(contributorsMixUnits(rows)).toBe(true)
      })
    })

    it("lists candidates that share a unit", () => {
      const tree = [leaf("rate", 30, "By/s"), leaf("rate2", 10, "By/s")]

      expect(
        getTopContributors(tree, 3, ["dimension"]).map(({ id, share }) => [id, share])
      ).toEqual([
        ["rate", 75],
        ["rate2", 25],
      ])
      expect(contributorsMixUnits(tree)).toBe(false)
    })
  })

  it("names the level of a row from the grouping order, not from its keys", () => {
    const flat = ["user", "system"].map((label, index) => ({
      id: label,
      label,
      contribution: 10 - index,
      unit: "B",
      level: 0,
      groupedBy: { dimension: label, node: "n1" },
    }))
    const tree = [
      {
        id: "n1",
        label: "n1",
        contribution: 20,
        level: 0,
        groupedBy: { node: "n1" },
        children: [
          {
            id: "n1|user",
            label: "user",
            contribution: 15,
            unit: "B",
            level: 1,
            groupedBy: { node: "n1", dimension: "user" },
          },
          {
            id: "n1|irq",
            label: "irq",
            contribution: 5,
            unit: "B",
            level: 1,
            groupedBy: { node: "n1", dimension: "irq" },
          },
        ],
      },
    ]

    const order = ["node", "dimension"]

    expect(getTopContributors(tree, 3, order).map(({ level }) => level)).toEqual([
      "dimension",
      "dimension",
    ])
    expect(getTopContributors(flat, 3, ["dimension", "node"]).map(({ level }) => level)).toEqual([
      "dimension",
      "dimension",
    ])
  })

  it("lists the strongest related metrics first", () => {
    const groups = [
      {
        context: "disk.io",
        contextName: "disk.io",
        minWeight: 0.02,
        count: 2,
        children: [
          {
            correlationWeight: 0.3,
            percentChange: 5,
            nodeId: "a",
            timeframeAvg: 21,
            baselineAvg: 20,
          },
          {
            correlationWeight: 0.02,
            percentChange: 80,
            nodeId: "b",
            timeframeAvg: 9,
            baselineAvg: 5,
          },
        ],
      },
      {
        context: "system.io",
        contextName: "system.io",
        minWeight: 0.1,
        count: 1,
        children: [
          {
            correlationWeight: -0.1,
            percentChange: -12,
            nodeId: "a",
            timeframeAvg: 88,
            baselineAvg: 100,
          },
        ],
      },
    ]

    expect(getTopRelated(groups, 1)).toEqual([
      {
        context: "disk.io",
        label: "disk.io",
        percentChange: 80,
        nodeId: "b",
        count: 2,
      },
    ])
    expect(getTopRelated(groups)).toHaveLength(2)
  })

  it("shows the dimension Correlate names as the strongest change, not the best ranked one", () => {
    const groups = [
      {
        context: "disk.io",
        contextName: "disk.io",
        count: 2,
        children: [
          {
            correlationWeight: 0.01,
            percentChange: 5,
            nodeId: "a",
            timeframeAvg: 21,
            baselineAvg: 20,
          },
          {
            correlationWeight: 0.3,
            percentChange: -60,
            nodeId: "b",
            timeframeAvg: 4,
            baselineAvg: 10,
          },
        ],
      },
    ]

    expect(getTopRelated(groups)).toEqual([
      { context: "disk.io", label: "disk.io", percentChange: -60, nodeId: "b", count: 2 },
    ])
  })

  it("keeps a metric that dropped to zero and leaves out ones with no baseline", () => {
    const group = (context, children) => ({
      context,
      contextName: context,
      minWeight: 0.001,
      count: children.length,
      children,
    })
    const groups = [
      group("net.drops", [
        { correlationWeight: 0.002, percentChange: 0, timeframeAvg: 4, baselineAvg: 0 },
      ]),
      group("app.cpu", [
        {
          correlationWeight: 0.001,
          percentChange: -100,
          nodeId: "a",
          timeframeAvg: 0,
          baselineAvg: 10,
        },
        {
          correlationWeight: 0.004,
          percentChange: 46,
          nodeId: "b",
          timeframeAvg: 3,
          baselineAvg: 2,
        },
      ]),
    ]

    expect(getTopRelated(groups)).toEqual([
      { context: "app.cpu", label: "app.cpu", percentChange: -100, nodeId: "a", count: 2 },
    ])
  })
})
