import { makeTestChart } from "@jest/testUtilities"
import { getTopContributors } from "../summary"
import { transformWeightsData } from "@/components/drawer/drillDown/dataTransformer"
import withShares, { getShares } from "./shares"

const item = (id, contribution, children, unit = "B") => ({
  id,
  contribution,
  unit,
  unitDimensionId: unit === null ? null : id,
  ...(children && { children }),
})

const inUnit = (unit, id, contribution) => item(id, contribution, undefined, unit)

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
    it("gives them no share, since their weights can't be added", () => {
      const rows = withShares([inUnit("%", "d0", 30), inUnit("By/s", "d1", 10)])

      expect(rows.map(({ share, mixedUnitSiblings }) => [share, mixedUnitSiblings])).toEqual([
        [null, true],
        [null, true],
      ])
    })

    it("gives no share to siblings whose unit is unknown", () => {
      const rows = withShares([inUnit(null, "d0", 30), inUnit(null, "d1", 10)])

      expect(rows.map(({ share }) => share)).toEqual([null, null])
    })

    it("still shares out siblings that agree, even under a parent that mixes", () => {
      const [node] = withShares([
        item("n1", 40, [inUnit("By/s", "d1", 30), inUnit("By/s", "d2", 10)], "By/s"),
        item("n2", 5, [inUnit("%", "d0", 5)], "%"),
      ])

      expect(node.share).toBeNull()
      expect(node.children.map(({ share }) => share)).toEqual([75, 25])
      expect(node.children[0].mixedUnitSiblings).toBeFalsy()
    })

    it("gives no share to nodes of a chart split by node whose units differ", () => {
      const ids = ["value,node-a", "value,node-b"]
      const units = ["MiB/s", "ms"]
      const { chart } = makeTestChart({
        attributes: {
          units,
          desiredUnits: units.map(() => "auto"),
          viewDimensions: { grouped: ["dimension", "node"], ids, names: ids, units },
          dimensionIds: ids,
        },
      })
      chart.updateDimensions()
      const result = ["node-a", "node-b"].map(id => ({
        id,
        nm: id,
        v: [
          [1, 1, 1, 10, 1],
          [1, 2, 3, 4, 10, 0],
        ],
      }))

      const rows = withShares(transformWeightsData({ result }, ["node"], chart))

      expect(rows.map(({ share }) => share)).toEqual([null, null])
    })

    it("gives a lone row its whole share", () => {
      const [only] = withShares([
        item("n1", 40, [inUnit("%", "d0", 30), inUnit("B", "d1", 10)], null),
      ])

      expect(only.share).toBe(100)
    })
  })
})
