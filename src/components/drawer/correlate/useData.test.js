import { act, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { fetchChartWeights, getChartWeightsPayload } from "@/sdk/makeChart/api"
import useData, {
  correlationPoints,
  getCorrelationQueryAttributes,
  getCorrelationRequest,
} from "./useData"

const weightsResponse = {
  request: { aggregations: { metrics: [{ group_by: ["node", "context", "dimension"] }] } },
  v_schema: { items: [{ name: "weight" }, { name: "timeframe" }, { name: "baseline" }] },
  result: [
    {
      id: "node,disk.io,reads",
      nm: "node,disk.io,reads",
      v: [
        [0.001, 0.001, 0.001, 0.001, 1],
        [4, 4, 4, 4, 1, 0],
        [2, 2, 2, 2, 1, 0],
      ],
    },
  ],
}

const Probe = () => {
  const { data, loading } = useData()

  return <div data-testid="probe">{`${loading ? "loading" : "idle"}:${data.length}`}</div>
}

const makeWeightsRecorder = respond => {
  const urls = []
  const getWeights = (chart, { attrs }) => {
    const query = new URLSearchParams(getChartWeightsPayload(chart, attrs)).toString()
    const url = `${chart.getAttribute("host")}/weights?${query}`
    urls.push(url)
    return respond(url)
  }
  return { urls, getWeights }
}

const withCountedRequests = async run => {
  const { urls, getWeights } = makeWeightsRecorder(() => Promise.resolve(weightsResponse))
  await run(urls, getWeights)
}

const makeScanChart = (attributes, getWeights) =>
  makeTestChart({
    getWeights,
    attributes: {
      agent: true,
      host: "http://localhost:19999",
      after: 1000,
      before: 1600,
      ...attributes,
    },
  }).chart

describe("getCorrelationRequest", () => {
  it("uses the chart's saved live anchor instead of the fetch start", () => {
    const chart = makeScanChart({
      after: -300,
      before: 0,
      renderedAt: null,
      liveAnchor: 1_000_000,
      fetchStartedAt: 1_300_000,
    })

    const { attrs } = getCorrelationRequest(chart)

    expect(attrs.highlightAfter).toBe(700)
    expect(attrs.highlightBefore).toBe(1000)
    expect(attrs.liveRequestBefore).toBe(1000)
  })
})

describe("getCorrelationQueryAttributes", () => {
  it("queries all selectors within the available node scope and groups by context", () => {
    const timeRange = {
      highlightAfter: 100,
      highlightBefore: 200,
      baselineAfter: 0,
      baselineBefore: 100,
    }

    expect(
      getCorrelationQueryAttributes({
        timeRange,
        method: "ks2",
        aggregation: "median",
        dataType: "anomaly-bit",
        nodesScope: ["node-a", "node-b"],
      })
    ).toEqual({
      ...timeRange,
      method: "ks2",
      aggregationMethod: "median",
      options: ["anomaly-bit"],
      groupBy: ["node", "context", "dimension"],
      groupByLabel: [],
      contextScope: [],
      nodesScope: ["node-a", "node-b"],
      selectedContexts: [],
      selectedNodes: [],
      selectedInstances: [],
      selectedDimensions: [],
      selectedLabels: [],
      dimensionsScope: [],
    })
  })

  it("stays inside the chart's label scope", async () => {
    const { urls, getWeights } = makeWeightsRecorder(() => Promise.resolve({}))
    const { chart } = makeTestChart({
      getWeights,
      attributes: {
        agent: true,
        host: "http://localhost:19999",
        labelsScope: ["device:sda"],
        dimensionsScope: ["reads"],
      },
    })
    try {
      await fetchChartWeights(chart, {
        attrs: getCorrelationQueryAttributes({
          timeRange: { highlightAfter: 100000, highlightBefore: 103600 },
          method: "volume",
          nodesScope: ["node-a"],
        }),
      })
      const params = new URLSearchParams(urls[0].split("?")[1])
      expect(params.get("scope_labels")).toBe("device:sda")
      expect(params.has("scope_dimensions")).toBe(false)
    } finally {
      chart.destroy()
    }
  })

  it.each(["volume", "ks2"])("sends drawer %s windows with the adaptive baseline", async method => {
    const { urls, getWeights } = makeWeightsRecorder(() => Promise.resolve({}))
    const { chart } = makeTestChart({
      getWeights,
      attributes: { agent: true, host: "http://localhost:19999" },
    })
    try {
      await fetchChartWeights(chart, {
        attrs: getCorrelationQueryAttributes({
          timeRange: { highlightAfter: 100000, highlightBefore: 103600 },
          method,
          nodesScope: ["node-a"],
        }),
      })
      const params = new URLSearchParams(urls[0].split("?")[1])
      expect(params.get("after")).toBe("100000")
      expect(params.get("before")).toBe("103600")
      expect(params.get("baseline_after")).toBe("92800")
      expect(params.get("baseline_before")).toBe("100000")
    } finally {
      chart.destroy()
    }
  })

  it("does not add an empty data option", () => {
    const attributes = getCorrelationQueryAttributes({
      timeRange: {},
      method: "volume",
      aggregation: "average",
      dataType: "",
      nodesScope: undefined,
    })

    expect(attributes.options).toEqual([])
  })
})

describe("useData requests", () => {
  it("reuses the completed scan when the hook remounts with the same inputs", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart({}, getWeights)
      const first = renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
      expect(urls).toHaveLength(1)
      first.unmount()

      renderWithChart(<Probe />, { chart })

      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
      expect(urls).toHaveLength(1)
    })
  })

  it("scans again when a query input changed", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart({}, getWeights)
      const first = renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
      first.unmount()
      chart.updateAttribute("correlate.method", "ks2")

      renderWithChart(<Probe />, { chart })

      await waitFor(() => expect(urls).toHaveLength(2))
    })
  })

  const responseFor = rows => ({
    ...weightsResponse,
    result: Array.from({ length: rows }, (_, index) => ({
      ...weightsResponse.result[0],
      id: `node,disk.io${index},reads`,
      nm: `node,disk.io${index},reads`,
    })),
  })

  const withDeviceResponses = async (responses, run) => {
    const { urls, getWeights } = makeWeightsRecorder(url => {
      const device = new URLSearchParams(url.split("?")[1]).get("scope_labels")
      const response = responses[device]
      if (response instanceof Error) return Promise.reject(response)
      return Promise.resolve(response)
    })
    await run(urls, getWeights)
  }

  const ErrorProbe = () => {
    const { data, loading, error } = useData()

    return (
      <div data-testid="probe">{`${loading ? "loading" : "idle"}:${data.length}:${error || ""}`}</div>
    )
  }

  it("scans again for another label scope and never shows the previous scope's rows", async () => {
    await withDeviceResponses(
      { "device:sda": responseFor(1), "device:sdb": responseFor(2) },
      async (urls, getWeights) => {
        const chart = makeScanChart({ labelsScope: ["device:sda"] }, getWeights)
        const first = renderWithChart(<Probe />, { chart })
        await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
        first.unmount()

        chart.updateAttribute("labelsScope", ["device:sdb"])
        const second = renderWithChart(<Probe />, { chart })
        expect(screen.getByTestId("probe")).not.toHaveTextContent(":1")
        await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:2"))
        expect(urls).toHaveLength(2)
        expect(new URLSearchParams(urls[1].split("?")[1]).get("scope_labels")).toBe("device:sdb")
        second.unmount()

        chart.updateAttribute("labelsScope", ["device:sda"])
        renderWithChart(<Probe />, { chart })
        expect(screen.getByTestId("probe")).not.toHaveTextContent(":2")
        await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
      }
    )
  })

  it("scans again when the label scope changes while mounted", async () => {
    await withDeviceResponses(
      { "device:sda": responseFor(1), "device:sdb": responseFor(2) },
      async (urls, getWeights) => {
        const chart = makeScanChart({ labelsScope: ["device:sda"] }, getWeights)
        renderWithChart(<Probe />, { chart })
        await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

        act(() => chart.updateAttribute("labelsScope", ["device:sdb"]))

        await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:2"))
        expect(urls).toHaveLength(2)
        expect(new URLSearchParams(urls[1].split("?")[1]).get("scope_labels")).toBe("device:sdb")
      }
    )
  })

  it("keeps one scan for a live window while the chart refreshes", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart({ after: -900, before: 0, renderedAt: 1_000_000_000 }, getWeights)
      renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

      act(() =>
        chart.updateAttributes({ renderedAt: 1_000_005_000, fetchStartedAt: 1_000_004_000 })
      )
      act(() => chart.updateAttribute("labelsScope", []))

      await new Promise(resolve => setTimeout(resolve, 20))
      expect(urls).toHaveLength(1)
      expect(screen.getByTestId("probe")).toHaveTextContent("idle:1")
    })
  })

  it("reuses the scan of a live window when the hook remounts after the chart refreshed", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart({ after: -900, before: 0, renderedAt: 1_000_000_000 }, getWeights)
      const first = renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
      first.unmount()

      act(() => chart.updateAttribute("renderedAt", 1_000_005_000))
      renderWithChart(<Probe />, { chart })

      await new Promise(resolve => setTimeout(resolve, 20))
      expect(urls).toHaveLength(1)
      expect(screen.getByTestId("probe")).toHaveTextContent("idle:1")
    })
  })

  it("stores the scanned window with the data", async () => {
    await withCountedRequests(async (_, getWeights) => {
      const chart = makeScanChart({ after: -900, before: 0, renderedAt: 1_000_000_000 }, getWeights)
      renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

      expect(chart.getAttribute("correlate.window")).toEqual([999_100, 1_000_000])
    })
  })

  it("shows no stale rows when the scan for a new scope fails", async () => {
    await withDeviceResponses(
      { "device:sda": responseFor(1), "device:sdb": new Error("scan failed") },
      async (urls, getWeights) => {
        const chart = makeScanChart({ labelsScope: ["device:sda"] }, getWeights)
        const first = renderWithChart(<ErrorProbe />, { chart })
        await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1:"))
        first.unmount()

        chart.updateAttribute("labelsScope", ["device:sdb"])
        renderWithChart(<ErrorProbe />, { chart })

        await waitFor(() =>
          expect(screen.getByTestId("probe")).toHaveTextContent("idle:0:scan failed")
        )
      }
    )
  })

  it.each(["volume", "value", "anomaly-rate"])(
    "keeps one %s scan with pinned points while the chart resizes",
    async method => {
      await withCountedRequests(async (urls, getWeights) => {
        const chart = makeScanChart({ containerWidth: 800 }, getWeights)
        chart.updateAttribute("correlate.method", method)
        renderWithChart(<Probe />, { chart })
        await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
        expect(new URLSearchParams(urls[0].split("?")[1]).get("points")).toBe(
          String(correlationPoints)
        )
        expect(new URLSearchParams(urls[0].split("?")[1]).get("method")).toBe(method)

        act(() => chart.updateAttribute("containerWidth", 1600))
        act(() => chart.updateAttribute("labelsScope", []))

        await new Promise(resolve => setTimeout(resolve, 20))
        expect(urls).toHaveLength(1)
        expect(screen.getByTestId("probe")).toHaveTextContent("idle:1")
      })
    }
  )

  it("scans ks2 again with the chart's points when the chart resizes", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart({ containerWidth: 800 }, getWeights)
      chart.updateAttribute("correlate.method", "ks2")
      renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

      act(() => chart.updateAttribute("containerWidth", 1600))

      await waitFor(() => expect(urls).toHaveLength(2))
      expect(new URLSearchParams(urls[0].split("?")[1]).get("method")).toBe("ks2")
      const firstPoints = Number(new URLSearchParams(urls[0].split("?")[1]).get("points"))
      const secondPoints = Number(new URLSearchParams(urls[1].split("?")[1]).get("points"))
      expect(secondPoints).toBeGreaterThan(firstPoints)
    })
  })

  it("scans ks2 again when a chart type change resizes the points", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart({ containerWidth: 800, chartType: "line" }, getWeights)
      chart.updateAttribute("correlate.method", "ks2")
      renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

      act(() => chart.updateAttribute("chartType", "stackedBar"))

      await waitFor(() => expect(urls).toHaveLength(2))
      const firstPoints = Number(new URLSearchParams(urls[0].split("?")[1]).get("points"))
      const secondPoints = Number(new URLSearchParams(urls[1].split("?")[1]).get("points"))
      expect(secondPoints).toBeLessThan(firstPoints)
    })
  })

  it("scans again for another host and never shows the previous host's rows", async () => {
    let releaseB
    const { urls, getWeights } = makeWeightsRecorder(url => {
      if (url.includes("agent-a")) return Promise.resolve(responseFor(1))
      return new Promise(resolve => {
        releaseB = () => resolve(responseFor(2))
      })
    })
    const chart = makeScanChart({ host: "http://agent-a:19999" }, getWeights)
    renderWithChart(<Probe />, { chart })
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

    act(() => chart.updateAttribute("host", "http://agent-b:19999"))

    await waitFor(() => expect(urls).toHaveLength(2))
    expect(urls[1]).toContain("http://agent-b:19999")
    expect(screen.getByTestId("probe")).toHaveTextContent("loading:0")

    await act(async () => releaseB())

    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:2"))
  })

  it("refilters the cached scan locally when only the context scope changes", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart({}, getWeights)
      renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

      act(() => chart.updateAttribute("contextScope", ["disk.io"]))

      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:0"))
      expect(urls).toHaveLength(1)

      act(() => chart.updateAttribute("contextScope", []))

      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))
      expect(urls).toHaveLength(1)
    })
  })

  it("does not cache a scan that failed", async () => {
    let calls = 0
    const getWeights = () => {
      calls += 1
      return calls > 1
        ? Promise.resolve(weightsResponse)
        : Promise.reject(new Error("Weights request failed with status 503"))
    }
    const chart = makeScanChart({}, getWeights)
    const first = renderWithChart(<ErrorProbe />, { chart })
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:0:"))
    await waitFor(() => expect(chart.getAttribute("correlate.error")).toBeTruthy())
    expect(chart.getAttribute("correlate.dataKey")).toBeUndefined()
    first.unmount()

    renderWithChart(<ErrorProbe />, { chart })

    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1:"))
    expect(calls).toBe(2)
  })

  it("scans the window again when the selection is gone but the tab still says selected", async () => {
    await withCountedRequests(async (urls, getWeights) => {
      const chart = makeScanChart(
        { overlays: { highlight: { range: [1100, 1200], type: "highlight" } } },
        getWeights
      )
      chart.updateAttribute("drawer.tab", "selectedArea")
      renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(urls).toHaveLength(1))
      expect(new URLSearchParams(urls[0].split("?")[1]).get("baseline_before")).toBe("1100")

      act(() => chart.updateAttribute("overlays", {}))

      await waitFor(() => expect(urls).toHaveLength(2))
      expect(new URLSearchParams(urls[1].split("?")[1]).get("after")).toBe("1000")
    })
  })
})
