import { makeTestChart } from "@jest/testUtilities"
import { getTopContributors } from "../summary"
import withShares, { getShares } from "./shares"

const item = (id, contribution, children) => ({ id, contribution, ...(children && { children }) })

const dimension = (id, contribution) => ({ id, contribution, groupedBy: { dimension: id } })

const unitsChart = units => {
  const ids = units.map((_, index) => `d${index}`)
  const { chart } = makeTestChart({
    attributes: {
      units,
      desiredUnits: units.map(() => "auto"),
      viewDimensions: { grouped: ["dimension"], ids, names: ids, units, contexts: ids },
      dimensionIds: ids,
    },
  })
  chart.updateDimensions()
  return chart
}

describe("withShares", () => {
  it("makes the shares of siblings add up to 100 at every level", () => {
    const [first, second] = withShares([
      item("n1", 20, [item("a", 7), item("b", -11), item("c", 2)]),
      item("n2", 5, [item("d", 5)]),
    ])
    const sum = rows => rows.reduce((total, row) => total + row.share, 0)

    expect(sum([first, second])).toBeCloseTo(100, 5)
    expect(sum(first.children)).toBeCloseTo(100, 5)
    expect(sum(second.children)).toBeCloseTo(100, 5)
  })

  it("matches what the overview reports for the same rows", () => {
    const rows = [item("a", 7), item("b", -11), item("c", 2)]
    const expected = getTopContributors(rows, rows.length)

    withShares(rows).forEach(({ id, share }) =>
      expect(share).toBeCloseTo(expected.find(top => top.id === id).share, 5)
    )
  })

  it("gives a share of 0 when nothing contributes", () => {
    expect(withShares([item("a", 0), item("b", 0)]).map(row => row.share)).toEqual([0, 0])
  })

  it("computes sibling shares in input order without ranking them", () => {
    const rows = [
      { id: "a", contribution: 10 },
      { id: "b", contribution: -30 },
      { id: "c" },
      { id: "d", contribution: 60 },
    ]

    expect(getShares(rows)).toEqual([10, 30, 0, 60])
    expect(getShares([{ id: "only", contribution: 4 }])).toEqual([100])
    expect(getShares([{ id: "zero", contribution: 0 }])).toEqual([0])
    expect(getShares([])).toEqual([])
  })

  describe("siblings whose units differ", () => {
    const chart = () => unitsChart(["%", "By/s", "By/s"])

    it("gives them no share, since their weights can't be added", () => {
      const rows = withShares([dimension("d0", 30), dimension("d1", 10)], chart())

      expect(rows.map(({ share, mixedUnitSiblings }) => [share, mixedUnitSiblings])).toEqual([
        [null, true],
        [null, true],
      ])
    })

    it("still shares out siblings that agree, even under a parent that mixes", () => {
      const [node] = withShares(
        [
          item("n1", 40, [dimension("d1", 30), dimension("d2", 10)]),
          item("n2", 5, [dimension("d0", 5)]),
        ],
        chart()
      )

      expect(node.share).toBeNull()
      expect(node.children.map(({ share }) => share)).toEqual([75, 25])
      expect(node.children[0].mixedUnitSiblings).toBeFalsy()
    })

    it("gives no share to siblings of a chart grouped by dimension and node", () => {
      const ids = ["reads,node-a", "latency,node-a"]
      const units = ["MiB/s", "ms"]
      const { chart: grouped } = makeTestChart({
        attributes: {
          units,
          desiredUnits: units.map(() => "auto"),
          viewDimensions: { grouped: ["dimension", "node"], ids, names: ids, units, contexts: ids },
          dimensionIds: ids,
        },
      })
      grouped.updateDimensions()

      const rows = withShares([dimension("reads", 10), dimension("latency", 200)], grouped)

      expect(rows.map(({ share }) => share)).toEqual([null, null])
    })

    it("gives a lone row its whole share", () => {
      const [only] = withShares(
        [item("n1", 40, [dimension("d0", 30), dimension("d1", 10)])],
        chart()
      )

      expect(only.share).toBe(100)
    })
  })
})
