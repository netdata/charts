import { act, renderHook, waitFor } from "@testing-library/react"
import useData from "./useData"
import { makeTestChart } from "@jest/testUtilities"
import makeDefaultSDK from "@/makeDefaultSDK"
import ChartProvider from "@/components/provider"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import { getMainPeriodPayload, normalizeComparisonPayload } from "./dataFetcher"

const makeCompareChart = options => {
  const result = makeTestChart(options)
  result.chart.updateAttribute("compareKey", result.chart.getAttribute("dataRequestKey"))
  return result
}

const periods = [
  {
    id: "selected",
    label: "Selected timeframe",
    after: 1000,
    before: 2000,
    isBase: true,
    payload: { data: [[1, 50]], labels: ["time", "cpu"] },
  },
  {
    id: "24h",
    label: "24 hours before",
    after: 1000 - 86400,
    before: 2000 - 86400,
    payload: { data: [[1, 45]], labels: ["time", "cpu"] },
  },
]

const makeRawPayload = () => ({
  result: {
    labels: ["time", "cpu"],
    point: { value: 0 },
    data: [[1000, [50]]],
  },
  view: { update_every: 5 },
})

const loadChart = chart =>
  new Promise(resolve => {
    const unsubscribe = chart.on("successFetch", () => {
      unsubscribe()
      resolve()
    })
    chart.fetch()
  })

describe("useData", () => {
  let chart
  let wrapper

  beforeEach(() => {
    chart = makeCompareChart({
      attributes: {
        after: 1000,
        before: 2000,
        drawer: { action: "values" },
        comparePeriods: periods,
        compareLoading: false,
        compareError: null,
      },
    }).chart

    wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
  })

  it("returns comparison statistics from chart attributes", () => {
    const { result } = renderHook(() => useData(), { wrapper })

    expect(result.current.periods).toHaveLength(2)
    expect(result.current.periods[0]).toMatchObject({
      id: "selected",
      isBase: true,
      stats: {
        min: 50,
        avg: 50,
        max: 50,
        points: 1,
        dimensions: 1,
      },
    })
    expect(result.current.periods[1]).toMatchObject({
      id: "24h",
      stats: { min: 45, avg: 45, max: 45, points: 1, dimensions: 1 },
      changes: {
        avg: { direction: "down", value: 10, formatted: "10.0%" },
      },
    })
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it("returns loading and error state from chart attributes", () => {
    chart.updateAttributes({ compareLoading: true, compareError: "Network error" })

    const { result } = renderHook(() => useData(), { wrapper })

    expect(result.current.loading).toBe(true)
    expect(result.current.error).toBe("Network error")
  })

  it("does not request comparisons before the initial main-chart success", async () => {
    chart.updateAttribute("drawer.action", "compare")
    const getChart = chart.getChart
    let calls = 0
    chart.getChart = (...args) => {
      calls++
      return getChart(...args)
    }

    renderHook(() => useData(), { wrapper })
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(calls).toBe(0)

    await act(() => loadChart(chart))
    await waitFor(() => expect(calls).toBe(2))
  })

  it("loads only historical periods when Compare opens on a loaded chart", async () => {
    await loadChart(chart)
    chart.updateAttribute("drawer.action", "compare")
    const getChart = chart.getChart
    let calls = 0
    chart.getChart = (...args) => {
      calls++
      return getChart(...args)
    }

    renderHook(() => useData(), { wrapper })

    await waitFor(() => expect(chart.getAttribute("comparePeriods")).toHaveLength(3))
    expect(calls).toBe(2)
    expect(chart.getAttribute("comparePeriods")[0].payload.data).toBe(chart.getPayload().data)
  })

  it("does not load comparison data for another drawer action", async () => {
    chart.updateAttribute("comparePeriods", [])

    renderHook(() => useData(), { wrapper })

    await new Promise(resolve => setTimeout(resolve, 10))
    expect(chart.getAttribute("comparePeriods")).toEqual([])
  })

  it("keeps a shared request alive when one hook consumer unmounts", async () => {
    await loadChart(chart)
    chart.updateAttribute("drawer.action", "compare")
    const resolvers = []
    let calls = 0
    let aborts = 0
    chart.getChart = (requestChart, { signal }) =>
      new Promise((resolve, reject) => {
        if (requestChart !== chart) throw new Error("Unexpected comparison chart")
        calls++
        signal.addEventListener("abort", () => {
          aborts++
          const error = new Error("Aborted")
          error.name = "AbortError"
          reject(error)
        })
        resolvers.push(resolve)
      })

    const first = renderHook(() => useData(), { wrapper })
    const second = renderHook(() => useData(), { wrapper })
    await waitFor(() => expect(calls).toBe(2))

    first.unmount()
    expect(aborts).toBe(0)
    resolvers.forEach(resolve => resolve(makeRawPayload()))

    await waitFor(() => expect(chart.getAttribute("comparePeriods")).toHaveLength(3))
    expect(aborts).toBe(0)
    second.unmount()
  })

  it("recalculates statistics for the selected area without fetching", () => {
    chart.updateAttribute("overlays", {
      highlight: {
        range: [10, 20],
      },
    })

    const { result } = renderHook(() => useData(), { wrapper })
    expect(result.current.periods[0].stats.points).toBe(1)

    act(() => chart.updateAttribute("drawer.tab", "selectedArea"))

    expect(result.current.periods[0].stats).toBeNull()
  })

  it("totals only the dimensions visible in the legend", async () => {
    const twoDimensions = data => ({
      data,
      labels: ["time", "user", "system"],
      dimensionIds: ["user", "system"],
    })
    const { chart } = makeCompareChart({
      attributes: {
        drawer: { action: "values" },
        comparePeriods: [
          { ...periods[0], payload: twoDimensions([[1, 50, 30]]) },
          { ...periods[1], payload: twoDimensions([[1, 40, 10]]) },
        ],
      },
    })
    chart.doneFetch(
      makePayload({
        context: "system.cpu",
        title: "CPU",
        unit: "percentage",
        dimensions: [
          { id: "user", values: makeWave({ center: 50, amplitude: 10 }) },
          { id: "system", values: makeWave({ center: 30, amplitude: 10 }) },
        ],
      })
    )
    await waitFor(() => expect(chart.getVisibleDimensionIds()).toHaveLength(2))
    const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>

    const { result } = renderHook(() => useData(), { wrapper })
    expect(result.current.periods.map(({ stats }) => stats.avg)).toEqual([80, 50])

    act(() => chart.updateAttribute("selectedLegendDimensions", ["user"]))

    expect(result.current.periods.map(({ stats }) => stats.avg)).toEqual([50, 40])
    expect(result.current.periods[1].changes.avg).toMatchObject({ direction: "down", value: 20 })
  })

  it("recalculates totals when only the heatmap bucket unit changes the visible dimensions", () => {
    const ids = ["duration_1024", "duration_4194304"]
    const bucketPayload = data => ({ data, labels: ["time", ...ids], dimensionIds: ids })
    const { chart } = makeCompareChart({
      attributes: {
        chartType: "heatmap",
        context: "prometheus.test.histogram",
        dimensionsSort: "default",
        groupBy: ["dimension"],
        drawer: { action: "values" },
        selectedLegendDimensions: ["1.02 µs"],
        viewDimensions: {
          ids,
          names: ids,
          priorities: [0, 1],
          units: ["", ""],
          contexts: ["", ""],
          grouped: ["dimension"],
        },
        comparePeriods: [
          { ...periods[0], payload: bucketPayload([[1, 50, 30]]) },
          { ...periods[1], payload: bucketPayload([[1, 40, 10]]) },
        ],
      },
    })
    chart.updateDimensions()
    const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>

    const { result } = renderHook(() => useData(), { wrapper })
    expect(chart.getVisibleDimensionIds()).toEqual([])
    expect(result.current.periods.map(({ stats }) => stats)).toEqual([null, null])

    act(() => chart.updateAttribute("heatmapBucketUnit", "ns"))

    expect(chart.getVisibleDimensionIds()).toEqual(["duration_1024"])
    expect(result.current.periods.map(({ stats }) => stats.avg)).toEqual([50, 40])
  })

  describe("with a series whose id differs from its name", () => {
    const uplinkPayload = () =>
      makePayload({
        context: "net.net",
        title: "Traffic",
        unit: "kilobits/s",
        dimensions: [
          { id: "eth0", name: "Uplink", values: makeWave({ center: 5, amplitude: 0, ripple: 0 }) },
        ],
      })

    const renderUplink = async () => {
      const { chart } = makeCompareChart({ attributes: { drawer: { action: "values" } } })
      chart.doneFetch(uplinkPayload())
      await waitFor(() => expect(chart.getVisibleDimensionIds()).toEqual(["eth0"]))
      chart.updateAttribute("comparePeriods", [
        { ...periods[0], payload: getMainPeriodPayload(chart) },
        { ...periods[1], payload: normalizeComparisonPayload(uplinkPayload()) },
      ])
      const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
      return { chart, ...renderHook(() => useData(), { wrapper }) }
    }

    it("averages the visible series by id", async () => {
      const { result } = await renderUplink()

      expect(result.current.periods.map(({ stats }) => stats?.avg)).toEqual([5, 5])
    })

    it("includes nothing when the visible selection is empty", async () => {
      const { chart, result } = await renderUplink()

      act(() => chart.updateAttribute("selectedLegendDimensions", ["missing"]))

      expect(chart.getVisibleDimensionIds()).toEqual([])
      expect(result.current.periods.map(({ stats }) => stats)).toEqual([null, null])
    })
  })

  it("returns the interval each period's statistics cover", () => {
    chart.updateAttribute("overlays", { highlight: { range: [1200, 1300] } })

    const { result } = renderHook(() => useData(), { wrapper })
    expect(result.current.periods.map(({ interval }) => interval)).toEqual([
      { after: 1000, before: 2000 },
      { after: 1000 - 86400, before: 2000 - 86400 },
    ])

    act(() => chart.updateAttribute("drawer.tab", "selectedArea"))

    expect(result.current.periods.map(({ interval }) => interval)).toEqual([
      { after: 1200, before: 1300 },
      { after: 1200 - 86400, before: 1300 - 86400 },
    ])
  })

  describe("after a host switch", () => {
    const hostA = "http://agent-a:19999"
    const hostB = "http://agent-b:19999"
    const hostPayload = center =>
      makePayload({
        context: "system.cpu",
        title: "CPU",
        unit: "percentage",
        dimensions: [{ id: "user", values: makeWave({ center, amplitude: 0, ripple: 0 }) }],
      })

    const isFirstRequest = requestChart =>
      requestChart.getAttribute("host") === hostA &&
      !requestChart.getAttribute("dimensionsScope")?.length

    const makeHostChart = ({ failing = false } = {}) => {
      const held = []
      let holding = true
      const getChart = requestChart => {
        if (isFirstRequest(requestChart)) return Promise.resolve(hostPayload(10))
        if (failing) return Promise.reject(new Error("Host B is down"))
        if (!holding) return Promise.resolve(hostPayload(20))
        return new Promise(resolve => held.push(() => resolve(hostPayload(20))))
      }
      const release = () => {
        holding = false
        held.splice(0).forEach(resolve => resolve())
      }
      const sdk = makeDefaultSDK({ attributes: { locale: "en-US" } })
      const chart = sdk.makeChart({
        getChart,
        attributes: {
          agent: true,
          host: hostA,
          after: -900,
          before: 0,
          contextScope: ["system.cpu"],
          drawer: { action: "compare" },
        },
      })
      sdk.appendChild(chart)
      return { chart, held, release }
    }

    const averages = result => result.current.periods.map(({ stats }) => stats?.avg)

    it("shows loading instead of the previous host's values until the new host answers", async () => {
      const { chart, held, release } = makeHostChart()
      await act(() => loadChart(chart))
      const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
      const { result } = renderHook(() => useData(), { wrapper })
      await waitFor(() => expect(averages(result)).toEqual([10, 10, 10]))

      act(() => {
        chart.updateAttribute("host", hostB)
        chart.fetch()
      })
      await waitFor(() => expect(held).toHaveLength(1))

      expect(result.current.periods).toEqual([])
      expect(result.current.loading).toBe(true)

      await act(async () => release())

      await waitFor(() => expect(averages(result)).toEqual([20, 20, 20]))
      expect(result.current.loading).toBe(false)
    })

    it("reports the new host's failure instead of loading", async () => {
      const { chart } = makeHostChart({ failing: true })
      await act(() => loadChart(chart))
      const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
      const { result } = renderHook(() => useData(), { wrapper })
      await waitFor(() => expect(averages(result)).toEqual([10, 10, 10]))

      await act(async () => {
        chart.updateAttribute("host", hostB)
        await chart.fetch()
      })

      expect(chart.getAttribute("error")).toBe("Host B is down")
      expect(chart.getAttribute("loading")).toBe(false)
      expect(result.current).toMatchObject({
        periods: [],
        loading: false,
        error: "Host B is down",
      })
    })

    it("does not compare a previous host's late response under the new host's request", async () => {
      const getChart = (requestChart, options) => {
        if (requestChart.getAttribute("host") === hostA) return Promise.resolve(hostPayload(10))
        if (options?.attrs?.after !== undefined) return Promise.resolve(hostPayload(20))
        return new Promise(() => {})
      }
      const sdk = makeDefaultSDK({ attributes: { locale: "en-US" } })
      const chart = sdk.makeChart({
        getChart,
        attributes: {
          agent: true,
          host: hostA,
          after: -900,
          before: 0,
          contextScope: ["system.cpu"],
          drawer: { action: "compare" },
        },
      })
      sdk.appendChild(chart)
      const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
      const { result } = renderHook(() => useData(), { wrapper })

      await act(async () => {
        await chart.fetch()
        chart.updateAttribute("host", hostB)
        chart.fetch()
      })
      await act(() => new Promise(resolve => setTimeout(resolve, 20)))

      expect(chart.getAttribute("loading")).toBe(true)
      expect(chart.getAttribute("compareKey")).not.toBe(chart.getAttribute("dataRequestKey"))
      expect(result.current.periods).toEqual([])
    })

    it("hides the previous totals while a changed dimensions scope loads", async () => {
      const { chart, held, release } = makeHostChart()
      await act(() => loadChart(chart))
      const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
      const { result } = renderHook(() => useData(), { wrapper })
      await waitFor(() => expect(averages(result)).toEqual([10, 10, 10]))

      act(() => {
        chart.updateAttribute("dimensionsScope", ["user"])
        chart.fetch()
      })
      await waitFor(() => expect(held).toHaveLength(1))

      expect(result.current.periods).toEqual([])
      expect(result.current.loading).toBe(true)

      await act(async () => release())

      await waitFor(() => expect(averages(result)).toEqual([20, 20, 20]))
    })
  })
})
