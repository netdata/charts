import { makeTestChart } from "@jest/testUtilities"
import {
  transformWeightsData,
  buildHierarchicalTree,
} from "@/components/drawer/drillDown/dataTransformer"
import withTotals from "./totals"

const mixedUnitsChart = () => {
  const { chart } = makeTestChart({
    attributes: {
      units: ["%", "By/s", "By/s"],
      desiredUnits: ["auto", "auto", "auto"],
      viewDimensions: {
        grouped: ["dimension"],
        ids: ["pct", "rate", "rate2"],
        names: ["pct", "rate", "rate2"],
        units: ["%", "By/s", "By/s"],
        contexts: ["a", "b", "b"],
      },
      dimensionIds: ["pct", "rate", "rate2"],
    },
  })
  chart.updateDimensions()
  return chart
}

const dimensionLeaf = (dimension, avg) => leaf(dimension, avg, { groupedBy: { dimension } })

const leaf = (id, avg, extra = {}) => ({
  id,
  timeframe: { min: 0, avg, max: avg * 2, sum: avg * 10, count: 10, anomaly_count: 1 },
  ...extra,
})

describe("withTotals", () => {
  it("leaves a row without members as it is", () => {
    const rows = [leaf("user", 0.3)]

    expect(withTotals(rows)).toEqual(rows)
  })

  it("sets a group average to the sum of its members' averages", () => {
    const [group] = withTotals([
      { id: "node", timeframe: { avg: 0.1 }, children: [leaf("a", 0.3), leaf("b", 0.6)] },
    ])

    expect(group.timeframe.avg).toBeCloseTo(0.9, 10)
  })

  it("sums through nested groups", () => {
    const [node] = withTotals([
      {
        id: "node",
        timeframe: { avg: 0 },
        children: [
          { id: "i1", timeframe: { avg: 0 }, children: [leaf("a", 1), leaf("b", 2)] },
          { id: "i2", timeframe: { avg: 0 }, children: [leaf("c", 4)] },
        ],
      },
    ])

    expect(node.children.map(child => child.timeframe.avg)).toEqual([3, 4])
    expect(node.timeframe.avg).toBe(7)
  })

  it("drops min and max of a group, which cannot be derived from its members", () => {
    const [group] = withTotals([
      { id: "node", timeframe: { min: 0, avg: 0, max: 9 }, children: [leaf("a", 1)] },
    ])

    expect(group.timeframe.min).toBeNull()
    expect(group.timeframe.max).toBeNull()
  })

  it("keeps the other statistics of a group, such as the anomaly figures", () => {
    const [group] = withTotals([
      {
        id: "node",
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
        timeframe: {},
        children: [leaf("a", 2), { id: "b", timeframe: { avg: null } }],
      },
    ])

    expect(group.timeframe.avg).toBeNull()
  })

  it("has no total when no member has an average", () => {
    const [group] = withTotals([
      { id: "node", timeframe: { avg: 5 }, children: [{ id: "b", timeframe: { avg: null } }] },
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
    const groupNode = chart =>
      withTotals(
        buildHierarchicalTree(transformWeightsData(ioResponse, ["dimension", "node"], chart), [
          "node",
          "dimension",
        ])
      )[0]

    it("totals the absolute averages when abs is on, matching the share basis", () => {
      const { chart } = makeTestChart({ attributes: { abs: true } })
      const node = groupNode(chart)

      expect(node.timeframe.avg).toBeCloseTo(3.39, 10)
      expect(node.timeframe.avg).toBeCloseTo(node.contribution, 10)
    })

    it("has no total when abs is on and a member's values cross zero", () => {
      const { chart } = makeTestChart({ attributes: { abs: true } })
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
      const { chart } = makeTestChart({ attributes: { abs: false } })

      expect(groupNode(chart).timeframe.avg).toBeCloseTo(-2.49, 10)
    })
  })

  it("keeps a member's own figures untouched", () => {
    const [group] = withTotals([{ id: "node", timeframe: {}, children: [leaf("a", 2)] }])

    expect(group.children[0].timeframe).toEqual(leaf("a", 2).timeframe)
  })

  describe("on a chart grouped by more than the dimension", () => {
    const groupedChart = ({ grouped, ids, units }) => {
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
    const group = children => [{ id: "node-a", timeframe: {}, children }]

    it("has no total for members in different units", () => {
      const chart = groupedChart({
        grouped: ["dimension", "node"],
        ids: ["reads,node-a", "latency,node-a"],
        units: ["MiB/s", "ms"],
      })
      const [node] = withTotals(
        group([dimensionLeaf("reads", 10), dimensionLeaf("latency", 200)]),
        chart
      )

      expect(node.timeframe.avg).toBeNull()
      expect(node.mixedUnits).toBe(true)
    })

    it("totals members that share a unit and names a series that carries it", () => {
      const chart = groupedChart({
        grouped: ["dimension", "node"],
        ids: ["reads,node-a", "writes,node-a", "latency,node-a"],
        units: ["MiB/s", "MiB/s", "ms"],
      })
      const [node] = withTotals(
        group([dimensionLeaf("reads", 10), dimensionLeaf("writes", 5)]),
        chart
      )

      expect(node.timeframe.avg).toBe(15)
      expect(node.mixedUnits).toBeFalsy()
      expect(chart.getDimensionUnit(node.unitDimensionId)).toBe("MiB/s")
    })

    it("has no total when the chart's grouping cannot tell the members' units", () => {
      const chart = groupedChart({
        grouped: ["node"],
        ids: ["node-a", "node-b"],
        units: ["MiB/s", "ms"],
      })
      const [node] = withTotals(
        group([dimensionLeaf("reads", 10), dimensionLeaf("latency", 200)]),
        chart
      )

      expect(node.timeframe.avg).toBeNull()
      expect(node.mixedUnits).toBe(true)
    })

    it("totals members of a chart whose series all share one unit", () => {
      const chart = groupedChart({
        grouped: ["node"],
        ids: ["node-a", "node-b"],
        units: ["MiB/s", "MiB/s"],
      })
      const [node] = withTotals(group([leaf("a", 10), leaf("b", 5)]), chart)

      expect(node.timeframe.avg).toBe(15)
      expect(node.mixedUnits).toBeFalsy()
    })
  })

  describe("with members in different units", () => {
    it("has no total and says the units are mixed", () => {
      const [group] = withTotals(
        [
          {
            id: "node",
            timeframe: {},
            children: [dimensionLeaf("pct", 50), dimensionLeaf("rate", 1000)],
          },
        ],
        mixedUnitsChart()
      )

      expect(group.timeframe.avg).toBeNull()
      expect(group.mixedUnits).toBe(true)
    })

    it("has no total when a nested member differs in unit", () => {
      const [node] = withTotals(
        [
          {
            id: "node",
            timeframe: {},
            children: [
              { id: "i1", timeframe: {}, children: [dimensionLeaf("rate", 1)] },
              { id: "i2", timeframe: {}, children: [dimensionLeaf("pct", 1)] },
            ],
          },
        ],
        mixedUnitsChart()
      )

      expect(node.children[0].mixedUnits).toBeFalsy()
      expect(node.children[0].timeframe.avg).toBe(1)
      expect(node.mixedUnits).toBe(true)
      expect(node.timeframe.avg).toBeNull()
    })

    it("still sums members that share a unit and names a dimension that carries it", () => {
      const [group] = withTotals(
        [
          {
            id: "node",
            timeframe: {},
            children: [dimensionLeaf("rate", 1000), dimensionLeaf("rate2", 24)],
          },
        ],
        mixedUnitsChart()
      )

      expect(group.timeframe.avg).toBe(1024)
      expect(group.mixedUnits).toBeFalsy()
      expect(group.unitDimensionId).toBe("rate")
    })
  })
})
