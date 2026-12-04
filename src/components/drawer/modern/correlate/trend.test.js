import { waitFor } from "@testing-library/react"
import { renderWithChart } from "@jest/testUtilities"
import makeDefaultSDK from "@/makeDefaultSDK"
import Sparkline from "../../correlate/sparkline"
import { ContextTrend } from "./cells"
import { loadLatest } from "./latest"
import { summarise } from "./summary"

const makePayload = labels => ({
  view: { units: "KiB/s", dimensions: { units: labels.map(() => "KiB/s") } },
  result: {
    labels: ["time", ...labels],
    point: { value: 0, anomalyRate: 1 },
    data: [
      [1000, ...labels.map(() => [1, 0])],
      [1005, ...labels.map(() => [4, 0])],
    ],
  },
})

const child = (dimension, nodeId) => ({
  rowId: JSON.stringify([dimension, nodeId]),
  kind: "dimension",
  dimension,
  dimensionName: dimension,
  nodeName: nodeId,
  nodeId,
  context: "mem.faults",
  percentChange: 10,
  baselineAvg: 1,
})

const makeOwner = (requests, extra = {}) => {
  const sdk = makeDefaultSDK()
  const owner = sdk.makeChart({
    getChart: async (_, { attrs }) => {
      requests.push(attrs)
      return makePayload(attrs.selectedDimensions)
    },
    attributes: {
      after: 100,
      agent: "agent",
      before: 200,
      contextScope: ["main-context"],
      groupingMethod: "average",
      groupingTime: 5,
      host: "host",
      points: 300,
      ...extra,
    },
  })
  sdk.appendChild(owner)

  return owner
}

const makeRows = children =>
  children.map(original => ({ original, getParentRow: () => ({ original: { children } }) }))

describe("context trend", () => {
  it("shares the batched request of the top three children, one per context and node", async () => {
    const requests = []
    const chart = makeOwner(requests)
    const children = [child("a", "n1"), child("b", "n1"), child("c", "n2"), child("d", "n2")]
    const item = { kind: "context", count: 4, children }

    renderWithChart(<ContextTrend item={item} summary={summarise(item)} />, { chart })
    await waitFor(() => expect(requests).toHaveLength(2))

    expect(requests.map(attrs => [attrs.nodesScope, attrs.selectedDimensions])).toEqual([
      [["n1"], ["a", "b"]],
      [["n2"], ["c", "d"]],
    ])
  })

  describe("in the selection scope", () => {
    const scope = {
      drawer: { tab: "selectedArea" },
      overlays: { highlight: { range: [150, 180] } },
    }
    const children = [child("a", "n1"), child("b", "n1")]
    const item = { kind: "context", count: 2, children }

    it("draws the collapsed context trend over the selection", async () => {
      const requests = []
      const chart = makeOwner(requests, scope)

      renderWithChart(<ContextTrend item={item} summary={summarise(item)} />, { chart })
      await waitFor(() => expect(requests).toHaveLength(1))

      expect([requests[0].after, requests[0].before]).toEqual([150, 180])
    })

    it("draws the dimension sparkline over the selection", async () => {
      const requests = []
      const chart = makeOwner(requests, scope)

      renderWithChart(<Sparkline dimension={children[0]} dimensions={children} />, { chart })
      await waitFor(() => expect(requests).toHaveLength(1))

      expect([requests[0].after, requests[0].before]).toEqual([150, 180])
    })

    it("loads the Latest value over the selection", async () => {
      const requests = []
      const chart = makeOwner(requests, scope)

      await loadLatest(chart, makeRows(children), new Map())

      expect([requests[0].after, requests[0].before]).toEqual([150, 180])
    })

    it("keeps one shared request between the collapsed trend and the dimension rows", async () => {
      const requests = []
      const chart = makeOwner(requests, scope)

      renderWithChart(
        <>
          <ContextTrend item={item} summary={summarise(item)} />
          <Sparkline dimension={children[0]} dimensions={children} />
        </>,
        { chart }
      )
      await waitFor(() => expect(requests).toHaveLength(1))
      await loadLatest(chart, makeRows(children), new Map())

      expect(requests).toHaveLength(1)
    })
  })

  it("keeps the window range in the window scope", async () => {
    const requests = []
    const chart = makeOwner(requests, {
      overlays: { highlight: { range: [150, 180] } },
    })
    const children = [child("a", "n1")]
    const item = { kind: "context", count: 1, children }

    renderWithChart(<ContextTrend item={item} summary={summarise(item)} />, { chart })
    await waitFor(() => expect(requests).toHaveLength(1))

    expect([requests[0].after, requests[0].before]).toEqual([100, 200])
  })
})
