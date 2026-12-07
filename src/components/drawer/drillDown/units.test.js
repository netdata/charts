import { makeTestChart } from "@jest/testUtilities"
import { transformWeightsData, buildHierarchicalTree } from "./dataTransformer"

const unitsChart = ({ grouped, ids, units, contexts = ids.map(() => "disk.io") }) => {
  const { chart } = makeTestChart({
    attributes: {
      locale: "en-US",
      units: [...new Set(units)],
      desiredUnits: units.map(() => "auto"),
      viewDimensions: { grouped, ids, names: ids, units, contexts },
      dimensionIds: ids,
    },
  })
  chart.updateDimensions()
  return chart
}

const leaf = id => ({
  id,
  nm: id,
  v: [
    [1, 1, 1, 1, 1],
    [1, 2, 3, 4, 100, 0],
  ],
})

const leaves = (chart, groupBy, ids) =>
  transformWeightsData({ result: ids.map(leaf) }, groupBy, chart)

const unitOf = ({ unit, unitDimensionId }) => ({ unit, unitDimensionId })

const nodeSplitChart = () =>
  unitsChart({
    grouped: ["dimension", "node"],
    ids: ["value,node-a", "value,node-b"],
    units: ["MiB/s", "ms"],
  })

describe("drill down units", () => {
  it("resolves a leaf's unit from its node when only the node tells the series apart", () => {
    const [a, b] = leaves(nodeSplitChart(), ["node"], ["node-a", "node-b"])

    expect(unitOf(a)).toEqual({ unit: "MiB/s", unitDimensionId: "value,node-a" })
    expect(unitOf(b)).toEqual({ unit: "ms", unitDimensionId: "value,node-b" })
  })

  it("matches every grouping field the leaf and the series share", () => {
    const chart = unitsChart({
      grouped: ["dimension", "node"],
      ids: ["reads,node-a", "latency,node-a", "reads,node-b", "latency,node-b"],
      units: ["MiB/s", "ms", "MiB/s", "ms"],
    })
    const [reads, latency] = leaves(
      chart,
      ["dimension", "node"],
      ["reads,node-b", "latency,node-b"]
    )

    expect(unitOf(reads)).toEqual({ unit: "MiB/s", unitDimensionId: "reads,node-b" })
    expect(unitOf(latency)).toEqual({ unit: "ms", unitDimensionId: "latency,node-b" })
  })

  it("matches the context when the grouping names it", () => {
    const chart = unitsChart({
      grouped: ["dimension"],
      ids: ["reads", "latency"],
      units: ["MiB/s", "ms"],
      contexts: ["disk.io", "disk.await"],
    })
    const [io, wait] = leaves(chart, ["context"], ["disk.io", "disk.await"])

    expect(io.unit).toBe("MiB/s")
    expect(wait.unit).toBe("ms")
  })

  it("leaves the unit unknown when the leaf's fields match series in different units", () => {
    const [leafRow] = leaves(nodeSplitChart(), ["dimension"], ["value"])

    expect(unitOf(leafRow)).toEqual({ unit: null, unitDimensionId: null })
  })

  it("leaves the unit unknown when no grouping field is shared with the series", () => {
    const [leafRow] = leaves(nodeSplitChart(), ["instance"], ["sda"])

    expect(unitOf(leafRow)).toEqual({ unit: null, unitDimensionId: null })
  })

  it("leaves the unit unknown when no series matches the leaf", () => {
    const [leafRow] = leaves(nodeSplitChart(), ["node"], ["node-c"])

    expect(unitOf(leafRow)).toEqual({ unit: null, unitDimensionId: null })
  })

  it("gives every leaf the chart's unit when all series share it", () => {
    const chart = unitsChart({ grouped: ["node"], ids: ["node-a", "node-b"], units: ["ms", "ms"] })
    const [leafRow] = leaves(chart, ["instance"], ["sda"])

    expect(unitOf(leafRow)).toEqual({ unit: "ms", unitDimensionId: "node-a" })
  })

  it("leaves the unit unknown when the chart has no series", () => {
    const { chart } = makeTestChart({ attributes: { units: ["ms"] } })
    const [leafRow] = leaves(chart, ["dimension"], ["reads"])

    expect(unitOf(leafRow)).toEqual({ unit: null, unitDimensionId: null })
  })

  describe("a group", () => {
    const tree = (chart, ids) =>
      buildHierarchicalTree(leaves(chart, ["dimension", "node"], ids), ["node", "dimension"])

    const twoNodeChart = () =>
      unitsChart({
        grouped: ["dimension", "node"],
        ids: ["reads,node-a", "writes,node-a", "latency,node-a"],
        units: ["MiB/s", "MiB/s", "ms"],
      })

    it("takes the unit its members share", () => {
      const [group] = tree(twoNodeChart(), ["reads,node-a", "writes,node-a"])

      expect(unitOf(group)).toEqual({ unit: "MiB/s", unitDimensionId: "reads,node-a" })
    })

    it("has no unit when its members differ", () => {
      const [group] = tree(twoNodeChart(), ["reads,node-a", "latency,node-a"])

      expect(unitOf(group)).toEqual({ unit: null, unitDimensionId: null })
    })

    it("has no unit when a member's unit is unknown", () => {
      const [group] = tree(twoNodeChart(), ["reads,node-a", "unseen,node-a"])

      expect(unitOf(group)).toEqual({ unit: null, unitDimensionId: null })
    })
  })

  it("resolves thousands of leaves against thousands of series", () => {
    const count = 3000
    const ids = Array.from({ length: count }, (_, index) => `value,node-${index}`)
    const chart = unitsChart({
      grouped: ["dimension", "node"],
      ids,
      units: ids.map((_, index) => (index % 2 ? "ms" : "MiB/s")),
    })
    const rows = leaves(
      chart,
      ["node"],
      ids.map((_, index) => `node-${index}`)
    )

    expect(rows).toHaveLength(count)
    rows.forEach((row, index) => expect(row.unit).toBe(index % 2 ? "ms" : "MiB/s"))
  })
})
