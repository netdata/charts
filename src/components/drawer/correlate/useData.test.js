import { act, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { fetchChartWeights } from "@/sdk/makeChart/api"
import useData, { correlationPoints, getCorrelationQueryAttributes } from "./useData"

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

const withCountedRequests = async run => {
  const originalFetch = global.fetch
  const urls = []
  global.fetch = url => {
    urls.push(url)
    return Promise.resolve({ ok: true, json: () => Promise.resolve(weightsResponse) })
  }
  try {
    await run(urls)
  } finally {
    global.fetch = originalFetch
  }
}

const makeScanChart = attributes =>
  makeTestChart({
    attributes: {
      agent: true,
      host: "http://localhost:19999",
      after: 1000,
      before: 1600,
      ...attributes,
    },
  }).chart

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
    const { chart } = makeTestChart({
      attributes: {
        agent: true,
        host: "http://localhost:19999",
        labelsScope: ["device:sda"],
        dimensionsScope: ["reads"],
      },
    })
    const originalFetch = global.fetch
    const urls = []
    global.fetch = url => {
      urls.push(url)
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    }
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
      global.fetch = originalFetch
      chart.destroy()
    }
  })

  it.each(["volume", "ks2"])("sends drawer %s windows with the adaptive baseline", async method => {
    const { chart } = makeTestChart({
      attributes: { agent: true, host: "http://localhost:19999" },
    })
    const originalFetch = global.fetch
    const urls = []
    global.fetch = url => {
      urls.push(url)
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    }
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
      global.fetch = originalFetch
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
    await withCountedRequests(async urls => {
      const chart = makeScanChart()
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
    await withCountedRequests(async urls => {
      const chart = makeScanChart()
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
    const originalFetch = global.fetch
    const urls = []
    global.fetch = url => {
      urls.push(url)
      const device = new URLSearchParams(url.split("?")[1]).get("scope_labels")
      const response = responses[device]
      if (response instanceof Error) return Promise.reject(response)
      return Promise.resolve({ ok: true, json: () => Promise.resolve(response) })
    }
    try {
      await run(urls)
    } finally {
      global.fetch = originalFetch
    }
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
      async urls => {
        const chart = makeScanChart({ labelsScope: ["device:sda"] })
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
      async urls => {
        const chart = makeScanChart({ labelsScope: ["device:sda"] })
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
    await withCountedRequests(async urls => {
      const chart = makeScanChart({ after: -900, before: 0, renderedAt: 1_000_000_000 })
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

  it("shows no stale rows when the scan for a new scope fails", async () => {
    await withDeviceResponses(
      { "device:sda": responseFor(1), "device:sdb": new Error("scan failed") },
      async () => {
        const chart = makeScanChart({ labelsScope: ["device:sda"] })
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
      await withCountedRequests(async urls => {
        const chart = makeScanChart({ containerWidth: 800 })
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
    await withCountedRequests(async urls => {
      const chart = makeScanChart({ containerWidth: 800 })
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

  it("scans again for another host and never shows the previous host's rows", async () => {
    const originalFetch = global.fetch
    const urls = []
    let releaseB
    global.fetch = url => {
      urls.push(url)
      if (url.includes("agent-a")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(responseFor(1)) })
      }
      return new Promise(resolve => {
        releaseB = () => resolve({ ok: true, json: () => Promise.resolve(responseFor(2)) })
      })
    }
    try {
      const chart = makeScanChart({ host: "http://agent-a:19999" })
      renderWithChart(<Probe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1"))

      act(() => chart.updateAttribute("host", "http://agent-b:19999"))

      await waitFor(() => expect(urls).toHaveLength(2))
      expect(urls[1]).toContain("http://agent-b:19999")
      expect(screen.getByTestId("probe")).toHaveTextContent("loading:0")

      await act(async () => releaseB())

      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:2"))
    } finally {
      global.fetch = originalFetch
    }
  })

  it("refilters the cached scan locally when only the context scope changes", async () => {
    await withCountedRequests(async urls => {
      const chart = makeScanChart()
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

  it("does not cache a scan that failed with a JSON error body", async () => {
    const originalFetch = global.fetch
    let calls = 0
    global.fetch = () => {
      calls += 1
      return Promise.resolve({
        ok: calls > 1,
        status: 503,
        json: () => Promise.resolve(calls > 1 ? weightsResponse : { result: [] }),
      })
    }
    try {
      const chart = makeScanChart()
      const first = renderWithChart(<ErrorProbe />, { chart })
      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:0:"))
      await waitFor(() => expect(chart.getAttribute("correlate.error")).toBeTruthy())
      expect(chart.getAttribute("correlate.dataKey")).toBeUndefined()
      first.unmount()

      renderWithChart(<ErrorProbe />, { chart })

      await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("idle:1:"))
      expect(calls).toBe(2)
    } finally {
      global.fetch = originalFetch
    }
  })

  it("scans the window again when the selection is gone but the tab still says selected", async () => {
    await withCountedRequests(async urls => {
      const chart = makeScanChart({
        overlays: { highlight: { range: [1100, 1200], type: "highlight" } },
      })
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
