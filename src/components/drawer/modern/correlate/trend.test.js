import { createRef } from "react"
import { act, waitFor } from "@testing-library/react"
import { renderWithChart } from "@jest/testUtilities"
import makeDefaultSDK from "@/makeDefaultSDK"
import Sparkline from "../../correlate/sparkline"
import DrawerTable from "../table"
import { nameColumn } from "./columns"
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

const makeRows = (chart, children) => {
  const tableRef = createRef()
  const group = { rowId: "group", kind: "context", count: children.length, children }
  renderWithChart(
    <DrawerTable
      dataColumns={[nameColumn()]}
      data={[group]}
      getRowId={item => item.rowId}
      getRowCanExpand={row => row.original.kind === "context"}
      expanded={{ group: true }}
      tableRef={tableRef}
    />,
    { chart }
  )

  return tableRef.current.getRowModel().rows
}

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

      await loadLatest(chart, makeRows(chart, children), new Map())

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
      await loadLatest(chart, makeRows(chart, children), new Map())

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

  describe("request inputs", () => {
    const children = [child("a", "n1"), child("b", "n1")]
    const item = { kind: "context", count: 2, children }
    const renderers = {
      "collapsed trend": () => <ContextTrend item={item} summary={summarise(item)} />,
      "dimension sparkline": () => <Sparkline dimension={children[0]} dimensions={children} />,
    }

    Object.entries(renderers).forEach(([name, render]) => {
      describe(name, () => {
        it("refetches with the new grouping method", async () => {
          const requests = []
          const chart = makeOwner(requests)

          renderWithChart(render(), { chart })
          await waitFor(() => expect(requests).toHaveLength(1))
          act(() => chart.updateAttribute("groupingMethod", "max"))
          await waitFor(() => expect(requests).toHaveLength(2))

          expect(requests.map(attrs => attrs.groupingMethod)).toEqual(["average", "max"])
        })

        it("refetches the same node, context and dimension under a new label scope", async () => {
          const requests = []
          const chart = makeOwner(requests, { labelsScope: ["device:sda"] })

          renderWithChart(render(), { chart })
          await waitFor(() => expect(requests).toHaveLength(1))
          act(() => chart.updateAttribute("labelsScope", ["device:sdb"]))
          await waitFor(() => expect(requests).toHaveLength(2))

          expect(requests.map(attrs => attrs.labelsScope)).toEqual([["device:sda"], ["device:sdb"]])
        })

        it("refetches with the new grouping time", async () => {
          const requests = []
          const chart = makeOwner(requests)

          renderWithChart(render(), { chart })
          await waitFor(() => expect(requests).toHaveLength(1))
          act(() => chart.updateAttribute("groupingTime", 60))
          await waitFor(() => expect(requests).toHaveLength(2))

          expect(requests.map(attrs => attrs.groupingTime)).toEqual([5, 60])
        })

        it("uses the window the scan used while the live window moves", async () => {
          const requests = []
          const chart = makeOwner(requests, {
            after: -300,
            before: 0,
          })
          chart.updateAttribute("correlate.window", [111, 222])
          chart.getRoot().updateAttribute("fetchAt", Date.now() + 60000)

          renderWithChart(render(), { chart })
          await waitFor(() => expect(requests).toHaveLength(1))

          expect([requests[0].after, requests[0].before]).toEqual([111, 222])
        })

        it("does not refetch when the chart is hovered and left in live mode", async () => {
          const requests = []
          const chart = makeOwner(requests, { after: -300, before: 0 })
          chart.getRoot().updateAttribute("fetchAt", Date.now())

          renderWithChart(render(), { chart })
          await waitFor(() => expect(requests).toHaveLength(1))
          act(() => chart.updateAttributes({ hovering: true, renderedAt: Date.now() - 20000 }))
          await act(async () => {})
          act(() => chart.updateAttributes({ hovering: false, hoverX: null, renderedAt: null }))
          await act(async () => {})

          expect(requests).toHaveLength(1)
          expect(requests[0].after).toBeGreaterThan(0)
          expect(requests[0].before).toBeGreaterThan(requests[0].after)
        })
      })
    })
  })

  describe("dimension identity", () => {
    const named = (ids, names) => {
      const payload = makePayload(names)
      payload.view.dimensions.ids = ids
      return payload
    }

    it("loads Latest under a new label scope", async () => {
      const requests = []
      const chart = makeOwner(requests, { labelsScope: ["device:sda"] })
      const children = [child("a", "n1")]

      await loadLatest(chart, makeRows(chart, children), new Map())
      chart.updateAttribute("labelsScope", ["device:sdb"])
      await loadLatest(chart, makeRows(chart, children), new Map())

      expect(requests.map(attrs => attrs.labelsScope)).toEqual([["device:sda"], ["device:sdb"]])
    })

    it("finds Latest by dimension id when the display name differs", async () => {
      const chart = makeOwner([])
      chart.getChart = async (_, { attrs }) =>
        named(
          attrs.selectedDimensions,
          attrs.selectedDimensions.map(id => `Name of ${id}`)
        )
      const latest = new Map()
      const children = [child("a", "n1")]

      await loadLatest(chart, makeRows(chart, children), latest)

      expect(latest.get(children[0].rowId)).toMatch(/^4 /)
    })

    it("draws every leader when display names repeat", async () => {
      const chart = makeOwner([])
      chart.getChart = async (_, { attrs }) =>
        named(
          attrs.selectedDimensions,
          attrs.selectedDimensions.map(() => "sda")
        )
      const children = [child("a", "n1"), child("b", "n1")]
      const item = { kind: "context", count: 2, children }

      const { container } = renderWithChart(
        <ContextTrend item={item} summary={summarise(item)} />,
        { chart }
      )

      await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(2))
    })
  })
})
