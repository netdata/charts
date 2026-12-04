import { getTopContributors } from "../summary"
import withShares, { getShares } from "./shares"

const item = (id, contribution, children) => ({ id, contribution, ...(children && { children }) })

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
})
