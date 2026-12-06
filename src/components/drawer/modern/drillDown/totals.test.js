import { makeTestChart } from "@jest/testUtilities"
import {
  transformWeightsData,
  buildHierarchicalTree,
} from "@/components/drawer/drillDown/dataTransformer"
import withTotals from "./totals"

const unitsChart = ({ grouped, ids, units }) => {
  const { chart } = makeTestChart({
    attributes: {
      units: [...new Set(units)],
      desiredUnits: units.map(() => "auto"),
      viewDimensions: { grouped, ids, names: ids, units, contexts: ids.map(() => "disk") },
      dimensionIds: ids,
    },
  })
  chart.updateDimensions()
  return chart
}

const inUnit = { unit: "B", unitDimensionId: "a" }

const leaf = (id, avg, extra = {}) => ({
  id,
  ...inUnit,
  timeframe: { min: 0, avg, max: avg * 2, sum: avg * 10, count: 10, anomaly_count: 1 },
  ...extra,
})

const group = (id, timeframe, children, extra = {}) => ({
  id,
  ...inUnit,
  timeframe,
  children,
  ...extra,
})

describe("withTotals", () => {
  it("leaves a row without members as it is", () => {
    const rows = [leaf("user", 0.3)]

    expect(withTotals(rows)).toEqual(rows)
  })

  it("sets a group average to the sum of its members' averages", () => {
    const [group] = withTotals([
      {
        id: "node",
        ...inUnit,
        timeframe: { avg: 0.1 },
        children: [leaf("a", 0.3), leaf("b", 0.6)],
      },
    ])

    expect(group.timeframe.avg).toBeCloseTo(0.9, 10)
  })

  it("sums through nested groups", () => {
    const [node] = withTotals([
      {
        id: "node",
        ...inUnit,
        timeframe: { avg: 0 },
        children: [
          { id: "i1", ...inUnit, timeframe: { avg: 0 }, children: [leaf("a", 1), leaf("b", 2)] },
          { id: "i2", ...inUnit, timeframe: { avg: 0 }, children: [leaf("c", 4)] },
        ],
      },
    ])

    expect(node.children.map(child => child.timeframe.avg)).toEqual([3, 4])
    expect(node.timeframe.avg).toBe(7)
  })

  it("drops min and max of a group, which cannot be derived from its members", () => {
    const [group] = withTotals([
      { id: "node", ...inUnit, timeframe: { min: 0, avg: 0, max: 9 }, children: [leaf("a", 1)] },
    ])

    expect(group.timeframe.min).toBeNull()
    expect(group.timeframe.max).toBeNull()
  })

  it("keeps the other statistics of a group, such as the anomaly figures", () => {
    const [group] = withTotals([
      {
        id: "node",
        ...inUnit,
        timeframe: { avg: 0, count: 40, anomaly_count: 4 },
        anomalyRate: 10,
        children: [leaf("a", 1)],
      },
    ])

    expect(group.timeframe.count).toBe(40)
    expect(group.timeframe.anomaly_count).toBe(4)
    expect(group.anomalyRate).toBe(10)
  })

  it("has no total when any member has no average, rather than a partial one", () => {
    const [group] = withTotals([
      {
        id: "node",
        ...inUnit,
        timeframe: {},
        children: [leaf("a", 2), { id: "b", ...inUnit, timeframe: { avg: null } }],
      },
    ])

    expect(group.timeframe.avg).toBeNull()
  })

  it("has no total when no member has an average", () => {
    const [group] = withTotals([
      {
        id: "node",
        ...inUnit,
        timeframe: { avg: 5 },
        children: [{ id: "b", ...inUnit, timeframe: { avg: null } }],
      },
    ])

    expect(group.timeframe.avg).toBeNull()
  })

  describe("with in and out members of opposite sign", () => {
    const ioResponse = {
      result: [
        {
          id: "reads,node-1",
          nm: "reads,node-1",
          v: [
            [0.45, 0.45, 0.45, 0.45, 1],
            [0, 0.45, 47.24, 380, 840, 0],
          ],
        },
        {
          id: "writes,node-1",
          nm: "writes,node-1",
          v: [
            [2.94, 2.94, 2.94, 2.94, 1],
            [-44.29, -2.94, 0, -2472, 840, 0],
          ],
        },
      ],
    }
    const ioChart = attributes =>
      makeTestChart({
        attributes: {
          ...attributes,
          viewDimensions: { ids: ["reads"], names: ["reads"], units: ["KiB/s"] },
        },
      })
    const groupNode = chart =>
      withTotals(
        buildHierarchicalTree(transformWeightsData(ioResponse, ["dimension", "node"], chart), [
          "node",
          "dimension",
        ])
      )[0]

    it("totals the absolute averages when abs is on, matching the share basis", () => {
      const { chart } = ioChart({ abs: true })
      const node = groupNode(chart)

      expect(node.timeframe.avg).toBeCloseTo(3.39, 10)
      expect(node.timeframe.avg).toBeCloseTo(node.contribution, 10)
    })

    it("has no total when abs is on and a member's values cross zero", () => {
      const { chart } = ioChart({ abs: true })
      const swing = {
        id: "swing,node-1",
        nm: "swing,node-1",
        v: [
          [7, 7, 7, 7, 1],
          [-8, -1, 6, -4, 4, 0],
        ],
      }
      const [node] = withTotals(
        buildHierarchicalTree(
          transformWeightsData(
            { result: [...ioResponse.result, swing] },
            ["dimension", "node"],
            chart
          ),
          ["node", "dimension"]
        )
      )

      expect(node.timeframe.avg).toBeNull()
      expect(node.timeframe.crossesZero).toBe(true)
    })

    it("keeps the signed total when abs is off", () => {
      const { chart } = ioChart({ abs: false })

      expect(groupNode(chart).timeframe.avg).toBeCloseTo(-2.49, 10)
    })
  })

  it("keeps a member's own figures untouched", () => {
    const [group] = withTotals([{ id: "node", ...inUnit, timeframe: {}, children: [leaf("a", 2)] }])

    expect(group.children[0].timeframe).toEqual(leaf("a", 2).timeframe)
  })

  describe("on a chart whose series differ in unit", () => {
    const totalsOf = (chart, ids) =>
      withTotals(
        buildHierarchicalTree(
          transformWeightsData(
            {
              result: ids.map(id => ({
                id,
                nm: id,
                v: [
                  [1, 1, 1, 1, 1],
                  [1, 2, 3, 4, 10, 0],
                ],
              })),
            },
            ["dimension", "node"],
            chart
          ),
          ["node", "dimension"]
        )
      )

    const diskChart = () =>
      unitsChart({
        grouped: ["dimension", "node"],
        ids: ["reads,node-a", "writes,node-a", "latency,node-a"],
        units: ["MiB/s", "MiB/s", "ms"],
      })

    it("has no total for members in different units", () => {
      const [node] = totalsOf(diskChart(), ["reads,node-a", "latency,node-a"])

      expect(node.timeframe.avg).toBeNull()
      expect(node.mixedUnits).toBe(true)
    })

    it("totals members that share a unit and names a series that carries it", () => {
      const chart = diskChart()
      const [node] = totalsOf(chart, ["reads,node-a", "writes,node-a"])

      expect(node.timeframe.avg).toBe(4)
      expect(node.mixedUnits).toBe(false)
      expect(chart.getDimensionUnit(node.unitDimensionId)).toBe("MiB/s")
    })

    it("takes the unit of the node's series on a chart split only by node", () => {
      const chart = unitsChart({
        grouped: ["node"],
        ids: ["node-a", "node-b"],
        units: ["MiB/s", "ms"],
      })
      const [node] = totalsOf(chart, ["reads,node-b", "latency,node-b"])

      expect(node.timeframe.avg).toBe(4)
      expect(chart.getDimensionUnit(node.unitDimensionId)).toBe("ms")
    })

    it("totals members of a chart whose series all share one unit", () => {
      const chart = unitsChart({
        grouped: ["node"],
        ids: ["node-a", "node-b"],
        units: ["MiB/s", "MiB/s"],
      })
      const [node] = totalsOf(chart, ["reads,node-a", "latency,node-a"])

      expect(node.timeframe.avg).toBe(4)
      expect(node.mixedUnits).toBe(false)
    })

    it("has no total when a nested member differs in unit", () => {
      const chart = diskChart()
      const [node] = withTotals(
        buildHierarchicalTree(
          transformWeightsData(
            {
              result: ["reads,i1,node-a", "latency,i2,node-a"].map(id => ({
                id,
                nm: id,
                v: [
                  [1, 1, 1, 1, 1],
                  [1, 2, 3, 4, 10, 0],
                ],
              })),
            },
            ["dimension", "instance", "node"],
            chart
          ),
          ["node", "instance", "dimension"]
        )
      )

      expect(node.children[0].mixedUnits).toBe(false)
      expect(node.children[0].timeframe.avg).toBe(2)
      expect(node.mixedUnits).toBe(true)
      expect(node.timeframe.avg).toBeNull()
    })
  })

  it("has no total for a group whose unit is unknown", () => {
    const [node] = withTotals([group("node", {}, [leaf("a", 1)], { unit: null })])

    expect(node.timeframe.avg).toBeNull()
    expect(node.mixedUnits).toBe(true)
  })
})
