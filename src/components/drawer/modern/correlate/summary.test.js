import {
  changePosition,
  magnitudePercent,
  rankDimensions,
  summarise,
  withSummaries,
} from "./summary"

const dimension = (rowId, overrides) => ({
  rowId,
  kind: "dimension",
  nodeId: "n1",
  correlationWeight: 0.01,
  percentChange: 10,
  baselineAvg: 5,
  ...overrides,
})

const context = children => ({
  rowId: "ctx",
  kind: "context",
  context: "ctx",
  count: children.length,
  children,
})

describe("summarise", () => {
  it("picks the child with the largest absolute change, keeping its sign", () => {
    const summary = summarise(
      context([dimension("a", { percentChange: 40 }), dimension("b", { percentChange: -120 })])
    )

    expect(summary.strongest.rowId).toBe("b")
    expect(summary.measurable).toHaveLength(2)
  })

  it("leaves out children without a baseline and counts them", () => {
    const summary = summarise(
      context([
        dimension("a", { baselineAvg: 0, percentChange: 0 }),
        dimension("b", { percentChange: 3 }),
      ])
    )

    expect(summary.strongest.rowId).toBe("b")
    expect(summary.measurable.map(child => child.rowId)).toEqual(["b"])
    expect(summary.unmeasurable).toBe(1)
  })

  it("has no strongest change when nothing has a baseline", () => {
    const summary = summarise(context([dimension("a", { baselineAvg: 0, percentChange: 0 })]))

    expect(summary.strongest).toBeNull()
    expect(summary.measurable).toEqual([])
  })

  it("counts distinct nodes and keeps the first three children as leaders", () => {
    const children = ["a", "b", "c", "d"].map((id, index) =>
      dimension(id, { nodeId: index < 3 ? "n1" : "n2" })
    )
    const summary = summarise(context(children))

    expect(summary.nodeCount).toBe(2)
    expect(summary.leaders.map(child => child.rowId)).toEqual(["a", "b", "c"])
    expect(summary.siblings).toBe(children)
  })

  it("copes with a context that has no children", () => {
    const summary = summarise({ rowId: "ctx", kind: "context", count: 0 })

    expect(summary.strongest).toBeNull()
    expect(summary.nodeCount).toBe(0)
    expect(summary.leaders).toEqual([])
  })
})

describe("withSummaries", () => {
  it("adds the summary to every context", () => {
    const [first] = withSummaries([context([dimension("a")])])

    expect(first.summary.strongest.rowId).toBe("a")
    expect(first.children).toHaveLength(1)
  })
})

describe("rankDimensions", () => {
  it("lists every dimension by the agent's score, strongest match first", () => {
    const ranked = rankDimensions([
      context([
        dimension("a", { correlationWeight: 0.004 }),
        dimension("b", { correlationWeight: 0.03 }),
      ]),
      { ...context([dimension("c", { correlationWeight: 0.001 })]), rowId: "ctx2" },
    ])

    expect(ranked.map(row => row.rowId)).toEqual(["c", "a", "b"])
  })

  it("lets every row reach all the others for batched trend requests", () => {
    const ranked = rankDimensions([context([dimension("a"), dimension("b")])])

    expect(ranked[0].searchSiblings).toBe(ranked)
    expect(ranked[1].searchSiblings).toBe(ranked)
  })
})

describe("change scale", () => {
  it("places no change at a fixed position between a fall and a rise", () => {
    expect(changePosition(-100)).toBe(0)
    expect(changePosition(1500)).toBe(100)
    expect(changePosition(10869)).toBe(100)
    expect(changePosition(0)).toBeGreaterThan(0)
    expect(changePosition(0)).toBeLessThan(changePosition(50))
  })

  it("sizes a meter on a log scale of the absolute change", () => {
    expect(magnitudePercent(0)).toBe(0)
    expect(magnitudePercent(1500)).toBeCloseTo(100)
    expect(magnitudePercent(-1500)).toBeCloseTo(100)
    expect(magnitudePercent(100)).toBeGreaterThan(40)
  })
})
