import uPlot from "uplot"
import { render, screen, act } from "@testing-library/react"
import { ThemeProvider } from "styled-components"
import { Flex, DefaultTheme } from "@netdata/netdata-ui"
import { makeTestChart, loadHeatmapPayload, renderWithChart } from "@jest/testUtilities"
import ChartContainer from "@/components/chartContainer"
import withChart from "@/components/hocs/withChart"
import makeMockPayload from "@/helpers/makeMockPayload"
import { makePayload, makeWave } from "../../../fixtures/makeWavePayload"
import Popover from "@/components/line/popover"
import makeDefaultSDK from "../../makeDefaultSDK"
import systemLoadLine from "../../../fixtures/systemLoadLine"
import initialAttributes from "@/sdk/initialAttributes"
import makeGetClosestRow from "@/sdk/makeChart/makeGetClosestRow"
import { withoutPrefix } from "@/helpers/heatmap"
import { formatHeatmapLabel } from "@/helpers/heatmapScale"
import uplotChart from "./index"
import { getStackBounds, getStackValueRange } from "./stacking"
import { anomalyBadgeHeight } from "@/components/modern/anomaly"

const withLoadedPayload = chart => {
  chart.getPayload = () => ({
    data: [
      [1617946860000, 10, 20, 30],
      [1617946865000, 12, 18, 28],
      [1617946870000, 11, 22, 31],
    ],
    labels: ["time", "load1", "load5", "load15", "ANOMALY_RATE", "ANNOTATIONS"],
  })
  chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
  chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
  chart.isDimensionVisible = () => true
  chart.selectDimensionColor = () => "#3366CC"
  chart.getThemeAttribute = () => "#E4E8E8"
  chart.getConvertedValueWithUnit = value => `${value}`
}

describe("uplotChart", () => {
  it("creates a chart instance exposing the lifecycle contract", () => {
    const { sdk, chart } = makeTestChart()

    const instance = uplotChart(sdk, chart)

    expect(typeof instance.mount).toBe("function")
    expect(typeof instance.unmount).toBe("function")
    expect(typeof instance.render).toBe("function")
  })

  it("mounts without a uPlot instance when there is no data", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: false } })
    chart.getPayload = () => ({ data: [] })
    chart.getPayloadDimensionIds = () => []

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")

    expect(() => instance.mount(element)).not.toThrow()
    expect(element.querySelector(".uplot")).toBeNull()
  })

  it("renders a real uPlot chart when data is available", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)

    expect(() => instance.mount(element)).not.toThrow()
    expect(element.querySelector(".uplot")).not.toBeNull()

    document.body.removeChild(element)
  })

  it("configures date-window x-range, value y-range, and formatted x-axis labels", () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        after: 1617946860,
        before: 1617947760,
        staticValueRange: [5, 40],
      },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    expect(u.scales.x.range()).toEqual([1617946860, 1617947760])

    const [yMin, yMax] = u.scales.y.range(u, 0, 100)
    expect(yMin).toBeLessThan(5)
    expect(yMax).toBeGreaterThan(40)
    expect(5 - yMin).toBeCloseTo(yMax - 40)

    const labels = u.axes[0].values(u, [1617946860])
    expect(labels).toHaveLength(1)
    expect(typeof labels[0]).toBe("string")

    instance.unmount()
    document.body.removeChild(element)
  })

  it("does not emit hover events when enabledHover is false", () => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", enabledHover: false },
    })
    withLoadedPayload(chart)

    const hovered = []
    sdk.on("highlightHover", (c, x) => hovered.push(x))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    instance.getUPlot().setCursor({ left: 400, top: 100 }, true)
    expect(hovered).toHaveLength(0)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("keeps a framed empty chart when data goes out of limits and recovers when valid data returns", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    const full = instance.getUPlot()
    expect(full).not.toBeNull()
    expect(full.series).toHaveLength(4)

    chart.updateAttribute("outOfLimits", true)
    expect(() => instance.render()).not.toThrow()

    const framed = instance.getUPlot()
    expect(framed).not.toBeNull()
    expect(element.querySelector(".uplot")).not.toBeNull()
    expect(framed.axes[0].show).toBe(true)
    expect(framed.axes[1].show).toBe(true)
    expect(framed.series).toHaveLength(1)

    chart.updateAttribute("outOfLimits", false)
    expect(() => instance.render()).not.toThrow()

    const recovered = instance.getUPlot()
    expect(recovered).not.toBeNull()
    expect(recovered.series).toHaveLength(4)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("mounts a framed empty chart when the payload has no dimensions, without throwing", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    chart.getPayload = () => ({ data: [], labels: ["time"] })
    chart.getPayloadDimensionIds = () => []
    chart.getVisibleDimensionIds = () => []
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)

    expect(() => instance.mount(element)).not.toThrow()

    const u = instance.getUPlot()
    expect(u).not.toBeNull()
    expect(element.querySelector(".uplot")).not.toBeNull()
    expect(u.axes[0].show).toBe(true)
    expect(u.axes[1].show).toBe(true)
    expect(u.series).toHaveLength(1)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("renders nothing until loaded, then draws the framed empty chart on the SDK render", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: false, chartType: "line" } })
    chart.getPayload = () => ({ data: [], labels: ["time"] })
    chart.getPayloadDimensionIds = () => []
    chart.getVisibleDimensionIds = () => []
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)

    instance.mount(element)
    expect(instance.getUPlot()).toBeNull()
    expect(element.querySelector(".uplot")).toBeNull()

    chart.updateAttribute("loaded", true)
    expect(instance.getUPlot()).toBeNull()

    instance.render()

    expect(instance.getUPlot()).not.toBeNull()
    expect(element.querySelector(".uplot")).not.toBeNull()

    instance.unmount()
    document.body.removeChild(element)
  })

  it("recalculates the x-axis labels when the timezone changes", async () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    const before = [...u.axes[0]._values]
    chart.updateAttribute("timezone", "Pacific/Kiritimati")
    await Promise.resolve()
    await Promise.resolve()

    expect(u.axes[0]._values).not.toEqual(before)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("reacts to staticValueRange, timezone and units changes without throwing", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    expect(() => chart.updateAttribute("staticValueRange", [1, 9])).not.toThrow()
    expect(() => chart.updateAttribute("timezone", "Asia/Tokyo")).not.toThrow()
    expect(() => chart.updateAttribute("unitsConversionPrefix", "milli")).not.toThrow()

    instance.unmount()
    document.body.removeChild(element)
  })

  const mountWithLabelCounter = async () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const counter = { calls: 0, suffix: "" }
    chart.getConvertedValueWithUnit = value => {
      counter.calls += 1
      return `${value}${counter.suffix}`
    }

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      chart,
      counter,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("re-renders y-axis labels when a conversable conversion changes the base unit", async () => {
    const { chart, counter, teardown } = await mountWithLabelCounter()

    const before = counter.calls
    expect(before).toBeGreaterThan(0)

    counter.suffix = "[degF]"
    chart.updateAttribute("unitsConversionBase", ["[degF]"])
    await Promise.resolve()
    await Promise.resolve()

    expect(counter.calls).toBeGreaterThan(before)

    teardown()
  })

  it("re-renders y-axis labels when a scalable conversion changes the prefix", async () => {
    const { chart, counter, teardown } = await mountWithLabelCounter()

    const before = counter.calls
    expect(before).toBeGreaterThan(0)

    counter.suffix = "milli"
    chart.updateAttribute("unitsConversionPrefix", "milli")
    await Promise.resolve()
    await Promise.resolve()

    expect(counter.calls).toBeGreaterThan(before)

    teardown()
  })

  it("emits highlightHover and highlightBlur on the sdk bus as the cursor moves", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const hovered = []
    const blurred = []
    sdk.on("highlightHover", (c, x) => hovered.push(x))
    sdk.on("highlightBlur", () => blurred.push(true))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    instance.getUPlot().setCursor({ left: 400, top: 100 }, true)
    expect(hovered.length).toBeGreaterThan(0)
    expect(hovered[0]).toBeGreaterThanOrEqual(1617946860000)
    expect(hovered[0]).toBeLessThanOrEqual(1617946870000)

    instance.getUPlot().setCursor({ left: -10, top: -10 }, true)
    expect(blurred.length).toBeGreaterThan(0)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("leaves hoverChart/blurChart to the container, like dygraph, when the cursor exits the plot", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const hoverCharts = []
    const blurCharts = []
    const blurred = []
    sdk.on("hoverChart", () => hoverCharts.push(true))
    sdk.on("blurChart", () => blurCharts.push(true))
    sdk.on("highlightBlur", () => blurred.push(true))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    instance.getUPlot().setCursor({ left: 400, top: 100 }, true)
    instance.getUPlot().setCursor({ left: -10, top: -10 }, true)

    expect(blurred.length).toBeGreaterThan(0)
    expect(hoverCharts).toHaveLength(0)
    expect(blurCharts).toHaveLength(0)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("emits highlightHover and highlightBlur on the chart bus too, with the nearest dimension", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const chartHovered = []
    const chartBlurred = []
    chart.on("highlightHover", (x, dimensionId) => chartHovered.push([x, dimensionId]))
    chart.on("highlightBlur", () => chartBlurred.push(true))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    instance.getUPlot().setCursor({ left: 400, top: 100 }, true)
    expect(chartHovered.length).toBeGreaterThan(0)
    expect(["load1", "load5", "load15"]).toContain(chartHovered[0][1])

    instance.getUPlot().setCursor({ left: -10, top: -10 }, true)
    expect(chartBlurred.length).toBeGreaterThan(0)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("mounts through ChartContainer via the SDK provider path without throwing", () => {
    const sdk = makeDefaultSDK()
    sdk.addUI("uplot", uplotChart)
    const chart = sdk.makeChart({
      getChart: makeMockPayload(systemLoadLine[0], { delay: 0 }),
      attributes: { contextScope: ["system.load"], chartLibrary: "uplot", chartType: "line" },
    })
    sdk.appendChild(chart)

    const UplotChart = withChart(({ uiName }) => <ChartContainer uiName={uiName} />)

    expect(() =>
      render(
        <ThemeProvider theme={DefaultTheme}>
          <Flex width="800px" height="300px">
            <UplotChart chart={chart} />
          </Flex>
        </ThemeProvider>
      )
    ).not.toThrow()
  })

  it("hides axes in sparkline mode", () => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", sparkline: true },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "200px"
    element.style.height = "40px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    expect(u.axes[0].show).toBe(false)
    expect(u.axes[1].show).toBe(false)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("reports plot-area dimensions once mounted", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    expect(typeof instance.getChartWidth()).toBe("number")

    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    expect(typeof instance.getChartWidth()).toBe("number")
    expect(typeof instance.getChartHeight()).toBe("number")

    instance.unmount()
    document.body.removeChild(element)
  })

  it("renders the stacked type with a null series path and a diverging fill draw hook", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "stacked" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)

    expect(() => instance.mount(element)).not.toThrow()

    const u = instance.getUPlot()
    expect(element.querySelector(".uplot")).not.toBeNull()
    expect(u.series[1].paths()).toBeNull()
    expect(() => u.redraw()).not.toThrow()

    instance.unmount()
    document.body.removeChild(element)
  })

  it("does not create an orphaned uPlot when render runs before mount", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)

    instance.render()
    expect(instance.getUPlot()).toBeNull()

    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    expect(u).not.toBeNull()
    expect(u.root.isConnected).toBe(true)
    expect(element.querySelector(".uplot")).not.toBeNull()

    instance.unmount()
    document.body.removeChild(element)
  })

  it("redraws a crosshair when hoverX changes without throwing", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    expect(() => chart.updateAttribute("hoverX", [1617946865000])).not.toThrow()
    expect(() => chart.updateAttribute("hoverX", null)).not.toThrow()

    instance.unmount()
    document.body.removeChild(element)
  })

  it("emits highlightEnd on drag-select in select mode", () => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", navigation: "select" },
    })
    withLoadedPayload(chart)

    const ends = []
    sdk.on("highlightEnd", (c, range) => ends.push(range))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    instance.getUPlot().setSelect({ left: 100, top: 0, width: 200, height: 0 }, true)
    expect(ends).toHaveLength(1)
    expect(ends[0]).toHaveLength(2)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("does not emit highlightEnd when navigation is pan", () => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", navigation: "pan" },
    })
    withLoadedPayload(chart)

    const ends = []
    sdk.on("highlightEnd", (c, range) => ends.push(range))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    instance.getUPlot().setSelect({ left: 100, top: 0, width: 200, height: 0 }, true)
    expect(ends).toHaveLength(0)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("resets navigation on double-click", () => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", navigation: "pan" },
    })
    withLoadedPayload(chart)

    const spy = jest.spyOn(chart, "resetNavigation")

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    instance.getUPlot().over.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
    expect(spy).toHaveBeenCalled()

    instance.unmount()
    document.body.removeChild(element)
  })

  it("skips a redraw still queued when the chart is destroyed", async () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        overlays: { highlight: { type: "highlight", range: [1617946860, 1617946870] } },
      },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const errors = []
    const onError = event => errors.push(event.error)
    window.addEventListener("error", onError)

    chart.updateAttribute("timezone", "Pacific/Kiritimati")
    instance.unmount()
    chart.destroy()
    await Promise.resolve()
    await Promise.resolve()

    window.removeEventListener("error", onError)
    document.body.removeChild(element)
    expect(errors).toEqual([])
  })

  it("unmounts and destroys the uPlot instance cleanly", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)

    instance.mount(element)
    expect(() => instance.unmount()).not.toThrow()
    expect(element.querySelector(".uplot")).toBeNull()

    document.body.removeChild(element)
  })
})

describe("uplotChart heatmap", () => {
  const heatmapIds = ["0", "1", "2", "3", "4", "5", "6"]
  const heatmapRows = [
    [0, 0, 1, 0, 2, 0, 0],
    [0, 0, 0, 3, 1, 0, 0],
    [0, 0, 2, 0, 0, 0, 0],
  ]

  const mountHeatmap = async (extraAttributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "heatmap",
        context: "prometheus.test.histogram",
        groupBy: ["dimension"],
        selectedLegendDimensions: [],
        viewDimensions: {
          ids: heatmapIds,
          names: heatmapIds,
          priorities: heatmapIds.map((_, index) => index),
          units: heatmapIds.map(() => ""),
          contexts: heatmapIds.map(() => ""),
          grouped: ["dimension"],
        },
        ...extraAttributes,
      },
    })

    await loadHeatmapPayload(chart, heatmapIds, heatmapRows, { timestamp: 1617946860000 })
    chart.getDateWindow = () => [1617946860000, 1617947750000]
    chart.formatXAxis = x => x.toString()
    chart.getThemeAttribute = () => "#333"

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    Object.defineProperty(element, "offsetWidth", { configurable: true, value: 800 })
    Object.defineProperty(element, "offsetHeight", { configurable: true, value: 300 })
    document.body.appendChild(element)

    return { sdk, chart, instance, element }
  }

  const cleanup = (instance, element) => {
    instance.unmount()
    document.body.removeChild(element)
  }

  it("takes the heatmap render path with null series paths for chartType heatmap", async () => {
    const { chart, instance, element } = await mountHeatmap()

    expect(chart.getAttribute("chartType")).toBe("heatmap")

    instance.mount(element)
    const u = instance.getUPlot()

    expect(element.querySelector(".uplot")).not.toBeNull()
    expect(u.series[1].paths()).toBeNull()
    expect(() => u.hooks.draw.forEach(hook => hook(u))).not.toThrow()

    cleanup(instance, element)
  })

  it("straddles the outer half rows so no bucket is clipped", async () => {
    const { chart, instance, element } = await mountHeatmap()

    instance.mount(element)
    const u = instance.getUPlot()

    const numBuckets = chart.getVisibleHeatmapIds().length
    expect(numBuckets).toBe(5)
    expect(u.scales.y.range(u, 0, 100)).toEqual([-0.5, numBuckets - 0.5])

    cleanup(instance, element)
  })

  it("re-ranges the y axis over every row when empty rows are kept", async () => {
    const { chart, instance, element } = await mountHeatmap()

    instance.mount(element)
    const u = instance.getUPlot()
    const cropped = chart.getVisibleHeatmapIds().length

    const setData = jest.spyOn(u, "setData")
    chart.updateAttribute("heatmapKeepEmptyRows", true)
    expect(setData).toHaveBeenCalledWith(u.data, true)
    expect(u.scales.y.range(u, 0, 100)).toEqual([-0.5, heatmapIds.length - 0.5])
    setData.mockRestore()
    expect(cropped).toBeLessThan(heatmapIds.length)

    cleanup(instance, element)
  })

  it("reports a clicked cell instead of a chart click when heatmapCellClick is set", async () => {
    const { sdk, chart, instance, element } = await mountHeatmap({
      navigation: "pan",
      heatmapCellClick: true,
    })

    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()
    const u = instance.getUPlot()
    u.over.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 300,
      right: 800,
      bottom: 300,
    })

    const cellClicks = []
    const chartClicks = []
    sdk.on("heatmapCellClick", (target, x, id) => cellClicks.push([target, x, id]))
    sdk.on("highlightClick", () => chartClicks.push(true))

    const id = chart.getVisibleHeatmapIds()[2]
    const clientY = u.valToPos(chart.getHeatmapYIndex(id), "y")
    u.over.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, clientY, button: 0 }))
    u.cursor.top = clientY
    u.cursor.idx = 0
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 100, clientY }))

    expect(cellClicks).toEqual([[chart, expect.any(Number), id]])
    expect(chartClicks).toEqual([])
    expect(chart.getAttribute("draftAnnotation")).toBeFalsy()

    cleanup(instance, element)
  })

  it("outlines the marked cell on the overlay and clears it with null", async () => {
    const { chart, instance, element } = await mountHeatmap()

    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const overlay = element.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const strokes = []
    const strokeRect = jest.spyOn(overlay, "strokeRect").mockImplementation(function () {
      strokes.push(this.lineWidth)
    })
    const [x] = chart.getPayload().data[1]
    const id = chart.getVisibleHeatmapIds()[2]

    chart.updateAttribute("heatmapMarkedCell", { x, id })
    expect(strokes).toEqual([2])

    strokeRect.mockClear()
    chart.updateAttribute("heatmapMarkedCell", null)
    expect(strokeRect).not.toHaveBeenCalled()

    strokeRect.mockRestore()
    cleanup(instance, element)
  })

  it("outlines the hovered cell with a dashed line, and ignores rows of other charts", async () => {
    const { chart, instance, element } = await mountHeatmap({ heatmapHoverCell: true })

    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const overlay = element.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const strokes = []
    const strokeRect = jest.spyOn(overlay, "strokeRect").mockImplementation(function () {
      strokes.push([this.lineWidth, this.getLineDash()])
    })
    const [x] = chart.getPayload().data[1]

    chart.updateAttribute("hoverX", [x, chart.getVisibleHeatmapIds()[2]])
    expect(strokes).toEqual([[1.5, [3, 3]]])

    strokes.length = 0
    chart.updateAttribute("hoverX", [x, "series-from-another-chart"])
    expect(strokes).toEqual([])

    strokeRect.mockRestore()
    cleanup(instance, element)
  })

  it("redraws when the cell gap or the colours change", async () => {
    const { chart, instance, element } = await mountHeatmap()

    instance.mount(element)
    const redraw = jest.spyOn(instance.getUPlot(), "redraw")

    chart.updateAttribute("heatmapCellGap", 1)
    expect(redraw).toHaveBeenCalledWith(false, false)

    redraw.mockClear()
    chart.updateAttribute("heatmapPalette", ["#000", "#fff"])
    chart.updateAttribute("heatmapColorScale", "log")
    expect(redraw).toHaveBeenCalledTimes(2)

    redraw.mockRestore()
    cleanup(instance, element)
  })

  it("snaps a y-zoom to the edges of whole rows", async () => {
    const { chart, instance, element } = await mountHeatmap()

    instance.mount(element)
    const u = instance.getUPlot()

    const setData = jest.spyOn(u, "setData")
    chart.updateAttribute("staticValueRange", [1.3, 3.7])
    expect(setData).toHaveBeenCalledWith(u.data, true)
    expect(u.scales.y.range(u, 0, 100)).toEqual([0.5, 4.5])
    setData.mockRestore()

    cleanup(instance, element)
  })

  it("exercises the shared heatmap accessors while rendering", async () => {
    const { chart, instance, element } = await mountHeatmap()

    const visibleSpy = jest.spyOn(chart, "getVisibleHeatmapIds")
    const yIndexSpy = jest.spyOn(chart, "getHeatmapYIndex")
    const scaleSpy = jest.spyOn(chart, "getHeatmapScale")
    const valueSpy = jest.spyOn(chart, "getRowDimensionValue")

    instance.mount(element)
    const u = instance.getUPlot()

    u.hooks.draw.forEach(hook => hook(u))
    u.axes[1].values(u, u.axes[1].splits(u, 1, 0, chart.getVisibleHeatmapIds().length))

    expect(visibleSpy).toHaveBeenCalled()
    expect(yIndexSpy).toHaveBeenCalled()
    expect(scaleSpy).toHaveBeenCalled()
    expect(valueSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), {
      allowNull: true,
    })

    visibleSpy.mockRestore()
    yIndexSpy.mockRestore()
    scaleSpy.mockRestore()
    valueSpy.mockRestore()

    cleanup(instance, element)
  })

  it("labels the y-axis with bucket boundaries decimated to fit", async () => {
    const { chart, instance, element } = await mountHeatmap()

    instance.mount(element)
    const u = instance.getUPlot()

    const numBuckets = chart.getVisibleHeatmapIds().length
    const splits = u.axes[1].splits(u, 1, 0, numBuckets)

    expect(splits.length).toBeGreaterThan(0)
    splits.forEach(split => {
      expect(Number.isInteger(split - 0.5)).toBe(true)
      expect(split).toBeGreaterThanOrEqual(0.5)
      expect(split).toBeLessThan(numBuckets)
    })

    const ids = chart.getVisibleHeatmapIds()
    const values = u.axes[1].values(u, splits)
    expect(values).toEqual(
      splits.map(split =>
        formatHeatmapLabel(withoutPrefix(ids[split - 0.5]), chart.getHeatmapScale())
      )
    )

    cleanup(instance, element)
  })

  it("labels the y-axis in the bucket unit and redraws on a unit change", async () => {
    const { chart, instance, element } = await mountHeatmap({ heatmapBucketUnit: "ms" })

    instance.mount(element)
    const u = instance.getUPlot()
    const redraw = jest.spyOn(u, "redraw")
    const labels = () => u.axes[1].values(u, [0, 1, 2, 3, 4])

    expect(chart.getVisibleHeatmapIds()).toEqual(["1", "2", "3", "4", "5"])
    expect(labels()).toEqual(["1 ms", "2 ms", "3 ms", "4 ms", "5 ms"])

    chart.updateAttribute("heatmapBucketUnit", "s")

    expect(redraw).toHaveBeenCalledWith(false, true)
    expect(labels()).toEqual(["1 s", "2 s", "3 s", "4 s", "5 s"])

    redraw.mockRestore()
    cleanup(instance, element)
  })
})

describe("uplotChart bars", () => {
  const positiveData = [
    [1617946860000, 10, 20, 30],
    [1617946865000, 12, 18, 28],
    [1617946870000, 11, 22, 31],
  ]

  const negativeData = [
    [1617946860000, 10, -20, 5],
    [1617946865000, -12, 18, -8],
    [1617946870000, 11, -22, 6],
  ]

  const withBarPayload = (chart, data) => {
    chart.getPayload = () => ({
      data,
      labels: ["time", "reads", "writes", "other"],
    })
    chart.getPayloadDimensionIds = () => ["reads", "writes", "other"]
    chart.getVisibleDimensionIds = () => ["reads", "writes", "other"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mountBars = (chartType, data) => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType } })
    withBarPayload(chart, data)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return { sdk, chart, instance, element }
  }

  const cleanup = (instance, element) => {
    instance.unmount()
    document.body.removeChild(element)
  }

  it.each(["multiBar", "stackedBar"])(
    "draws %s on the main time-x instance, not a separate ordinal instance",
    chartType => {
      const { instance, element } = mountBars(chartType, positiveData)
      const u = instance.getUPlot()

      expect(element.querySelector(".uplot")).not.toBeNull()
      expect(u.scales.x.time).toBe(true)
      expect(u.scales.x.distr).not.toBe(2)
      expect(u.series[1].paths()).toBeNull()
      expect(() => u.hooks.draw.forEach(hook => hook(u))).not.toThrow()

      cleanup(instance, element)
    }
  )

  it.each(["multiBar", "stackedBar"])(
    "redraws %s when the payload gained a dimension that is not plotted yet",
    chartType => {
      const { chart, instance, element } = mountBars(chartType, positiveData)
      const u = instance.getUPlot()

      chart.getPayloadDimensionIds = () => ["reads", "writes", "other", "added"]
      chart.getVisibleDimensionIds = () => ["reads", "writes", "other", "added"]

      expect(() => u.hooks.draw.forEach(hook => hook(u))).not.toThrow()

      cleanup(instance, element)
    }
  )

  it.each(["multiBar", "stackedBar"])(
    "keeps the time x-range aligned with the chart date window for %s",
    chartType => {
      const { chart, instance, element } = mountBars(chartType, positiveData)
      const u = instance.getUPlot()

      const [after, before] = chart.getDateWindow()
      expect(u.scales.x.range()).toEqual([after / 1000, before / 1000])

      cleanup(instance, element)
    }
  )

  it("spans the multiBar y-range from the zero baseline to the tallest bar", () => {
    const { instance, element } = mountBars("multiBar", positiveData)
    const u = instance.getUPlot()

    const [min, max] = u.scales.y.range(u, 10, 31)
    expect(min).toBe(0)
    expect(max).toBeGreaterThanOrEqual(31)

    cleanup(instance, element)
  })

  it("includes negative values below the zero line in the multiBar y-range", () => {
    const { instance, element } = mountBars("multiBar", negativeData)
    const u = instance.getUPlot()

    const [min, max] = u.scales.y.range(u, -22, 18)
    expect(min).toBeLessThan(0)
    expect(max).toBeGreaterThan(0)

    cleanup(instance, element)
  })

  it("stacks stackedBar dimensions cumulatively via stack.js", () => {
    const { instance, element } = mountBars("stackedBar", positiveData)
    const u = instance.getUPlot()

    const [min, max] = u.scales.y.range(u, 10, 31)
    expect(min).toBe(0)
    expect(max).toBeGreaterThanOrEqual(60)

    cleanup(instance, element)
  })

  it("includes a negative cumulative total below the zero line in the stackedBar y-range", () => {
    const { instance, element } = mountBars("stackedBar", negativeData)
    const u = instance.getUPlot()

    const [min] = u.scales.y.range(u, -22, 18)
    expect(min).toBeLessThan(0)

    cleanup(instance, element)
  })

  it.each(["multiBar", "stackedBar"])(
    "emits highlightHover through the shared setCursor for %s, leaving hoverChart to the container",
    chartType => {
      const { sdk, instance, element } = mountBars(chartType, positiveData)

      const hovered = []
      const hoverCharts = []
      sdk.on("highlightHover", (c, x) => hovered.push(x))
      sdk.on("hoverChart", () => hoverCharts.push(true))

      instance.getUPlot().setCursor({ left: 400, top: 100 }, true)
      expect(hovered.length).toBeGreaterThan(0)
      expect(hovered[0]).toBeGreaterThanOrEqual(1617946860000)
      expect(hovered[0]).toBeLessThanOrEqual(1617946870000)
      expect(hoverCharts).toHaveLength(0)

      cleanup(instance, element)
    }
  )
})

describe("uplotChart click-to-annotate", () => {
  const withLoadedClickPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
    chart.getClosestRow = timestamp => {
      const { data } = chart.getPayload()
      let closest = 0
      data.forEach((row, index) => {
        if (Math.abs(row[0] - timestamp) < Math.abs(data[closest][0] - timestamp)) closest = index
      })
      return closest
    }
  }

  const mount = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
        ...attributes,
      },
    })
    withLoadedClickPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    u.over.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 300,
      right: 800,
      bottom: 300,
    })

    const click = clientX => {
      u.over.dispatchEvent(new MouseEvent("mousedown", { clientX, clientY: 100, button: 0 }))
      document.dispatchEvent(new MouseEvent("mouseup", { clientX, clientY: 100 }))
    }

    const dragClick = (fromX, toX) => {
      u.over.dispatchEvent(new MouseEvent("mousedown", { clientX: fromX, clientY: 100, button: 0 }))
      document.dispatchEvent(new MouseEvent("mousemove", { clientX: toX, clientY: 100 }))
      document.dispatchEvent(new MouseEvent("mouseup", { clientX: toX, clientY: 100 }))
    }

    return {
      sdk,
      chart,
      instance,
      u,
      click,
      dragClick,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("sets a draft annotation and fires annotationCreate on a plain click", async () => {
    const { sdk, chart, click, teardown } = await mount({ navigation: "pan" })

    const created = []
    sdk.on("annotationCreate", (c, ts) => created.push(ts))

    click(400)

    const draft = chart.getAttribute("draftAnnotation")
    expect(draft).toBeTruthy()
    expect(draft.status).toBe("draft")
    expect(typeof draft.timestamp).toBe("number")
    expect(created.length).toBe(1)

    teardown()
  })

  it("fires highlightClick on the sdk bus on a plain click", async () => {
    const { sdk, click, teardown } = await mount({ navigation: "pan" })

    const clicks = []
    sdk.on("highlightClick", (c, ts) => clicks.push(ts))

    click(400)

    expect(clicks.length).toBe(1)
    expect(clicks[0]).toBeGreaterThanOrEqual(1617946860000)
    expect(clicks[0]).toBeLessThanOrEqual(1617946870000)

    teardown()
  })

  it("snaps the click timestamp to the closest row", async () => {
    const { sdk, chart, click, teardown } = await mount({ navigation: "pan" })

    const clicks = []
    sdk.on("highlightClick", (c, ts) => clicks.push(ts))

    click(401)

    const rows = chart.getPayload().data.map(row => row[0])
    expect(rows).toContain(clicks[0])
    expect(rows).toContain(chart.getAttribute("draftAnnotation").timestamp * 1000)

    teardown()
  })

  it("does not annotate when the click follows a drag", async () => {
    const { chart, dragClick, teardown } = await mount({ navigation: "pan" })

    dragClick(100, 300)

    expect(chart.getAttribute("draftAnnotation")).toBeFalsy()

    teardown()
  })

  it("does not annotate while selecting", async () => {
    const { chart, click, teardown } = await mount({ navigation: "select" })

    click(400)

    expect(chart.getAttribute("draftAnnotation")).toBeFalsy()

    teardown()
  })

  it("does not annotate while highlighting", async () => {
    const { chart, click, teardown } = await mount({ navigation: "highlight" })

    click(400)

    expect(chart.getAttribute("draftAnnotation")).toBeFalsy()

    teardown()
  })

  it("does not annotate when navigation is disabled", async () => {
    const { chart, click, teardown } = await mount({
      navigation: "pan",
      enabledNavigation: false,
    })

    click(400)

    expect(chart.getAttribute("draftAnnotation")).toBeFalsy()

    teardown()
  })

  it("does not create a draft when the click lands on an existing annotation", async () => {
    const { chart, u, click, teardown } = await mount({
      navigation: "pan",
      overlays: { "ann-1": { type: "annotation", timestamp: 1617946865 } },
    })

    click(u.valToPos(1617946865, "x"))

    expect(chart.getAttribute("draftAnnotation")).toBeFalsy()

    teardown()
  })

  it("annotates on a sub-5px pointer wobble (no 4px dead zone)", async () => {
    const { chart, dragClick, teardown } = await mount({ navigation: "pan" })

    dragClick(100, 104)

    expect(chart.getAttribute("draftAnnotation")).toBeTruthy()

    teardown()
  })

  it("does not annotate on a movement at the 5px drag threshold", async () => {
    const { chart, dragClick, teardown } = await mount({ navigation: "pan" })

    dragClick(100, 105)

    expect(chart.getAttribute("draftAnnotation")).toBeFalsy()

    teardown()
  })
})

describe("uplotChart touch navigation", () => {
  const withTouchPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const touchEvent = (type, x) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const touch = { clientX: x, clientY: 100, pageX: x, pageY: 100 }
    event.touches = type === "touchend" ? [] : [touch]
    event.changedTouches = [touch]
    return event
  }

  const mount = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
        ...attributes,
      },
    })
    withTouchPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    u.over.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 300,
      right: 800,
      bottom: 300,
    })

    return {
      sdk,
      chart,
      instance,
      u,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("pans the x-scale on a single-finger drag, emitting panStart and panEnd", async () => {
    const { sdk, u, teardown } = await mount()

    let panStarts = 0
    let panEnds = 0
    sdk.on("panStart", () => panStarts++)
    sdk.on("panEnd", () => panEnds++)

    const setScaleSpy = jest.spyOn(u, "setScale")

    u.over.dispatchEvent(touchEvent("touchstart", 400))
    u.over.dispatchEvent(touchEvent("touchmove", 300))

    expect(panStarts).toBe(1)
    expect(setScaleSpy).toHaveBeenCalledWith(
      "x",
      expect.objectContaining({ min: expect.any(Number), max: expect.any(Number) })
    )

    u.over.dispatchEvent(touchEvent("touchend", 300))
    expect(panEnds).toBe(1)

    setScaleSpy.mockRestore()
    teardown()
  })

  it("sets clickX to the tapped timestamp on a tap with no movement", async () => {
    const { chart, u, teardown } = await mount()

    u.over.dispatchEvent(touchEvent("touchstart", 400))
    u.over.dispatchEvent(touchEvent("touchend", 400))

    const clickX = chart.getAttribute("clickX")
    expect(Array.isArray(clickX)).toBe(true)
    expect(clickX[0]).toBeGreaterThanOrEqual(1617946860000)
    expect(clickX[0]).toBeLessThanOrEqual(1617946870000)
    expect(clickX[1]).toBeNull()

    teardown()
  })

  it("opens the pinned-point bar on a tap when markRange is on", async () => {
    const { chart, u, teardown } = await mount({ markRange: true, navigation: "pan" })

    u.over.dispatchEvent(touchEvent("touchstart", 400))
    u.over.dispatchEvent(touchEvent("touchend", 400))

    expect(chart.getAttribute("draftAnnotation")).toEqual(
      expect.objectContaining({ status: "draft" })
    )

    teardown()
  })

  it("leaves the pinned-point bar closed on a tap when markRange is off", async () => {
    const { chart, u, teardown } = await mount({ navigation: "pan" })

    u.over.dispatchEvent(touchEvent("touchstart", 400))
    u.over.dispatchEvent(touchEvent("touchend", 400))

    expect(chart.getAttribute("draftAnnotation")).toBeNull()

    teardown()
  })

  it("resets navigation on a double-tap within the double-tap delay", async () => {
    const { chart, u, teardown } = await mount()

    const resetSpy = jest.spyOn(chart, "resetNavigation")

    u.over.dispatchEvent(touchEvent("touchstart", 400))
    u.over.dispatchEvent(touchEvent("touchend", 400))
    u.over.dispatchEvent(touchEvent("touchstart", 400))
    u.over.dispatchEvent(touchEvent("touchend", 400))

    expect(resetSpy).toHaveBeenCalled()

    resetSpy.mockRestore()
    teardown()
  })

  it("does not handle touch when navigation is disabled", async () => {
    const { chart, u, teardown } = await mount({ enabledNavigation: false })

    u.over.dispatchEvent(touchEvent("touchstart", 400))
    u.over.dispatchEvent(touchEvent("touchend", 400))

    expect(chart.getAttribute("clickX")).toBeFalsy()

    teardown()
  })
})

describe("uplotChart stacked gap handling", () => {
  const withStackedPayload = (chart, data) => {
    chart.getPayload = () => ({ data, labels: ["time", "a", "b"] })
    chart.getPayloadDimensionIds = () => ["a", "b"]
    chart.getVisibleDimensionIds = () => ["a", "b"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mountStacked = async data => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "stacked",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
      },
    })
    withStackedPayload(chart, data)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return { instance, teardown: () => (instance.unmount(), document.body.removeChild(element)) }
  }

  it("draws a stacked series containing null gaps without throwing", async () => {
    const { instance, teardown } = await mountStacked([
      [1617946860000, 10, 20],
      [1617946865000, 10, null],
      [1617946870000, 10, 20],
    ])
    const u = instance.getUPlot()

    expect(() => u.hooks.draw.forEach(hook => hook(u))).not.toThrow()

    teardown()
  })
})

describe("uplotChart stepped stacked (dygraph parity)", () => {
  const withSteppedPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10],
        [1617946865000, 30],
        [1617946870000, 20],
      ],
      labels: ["time", "a"],
    })
    chart.getPayloadDimensionIds = () => ["a"]
    chart.getVisibleDimensionIds = () => ["a"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mountStepped = async stepPlot => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "stacked",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
        stepPlot,
      },
    })
    withSteppedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return { instance, teardown: () => (instance.unmount(), document.body.removeChild(element)) }
  }

  it("holds each value horizontally then steps vertically on the top edge when stepPlot is true", async () => {
    const { instance, teardown } = await mountStepped(true)
    const u = instance.getUPlot()

    const moveTo = jest.spyOn(u.ctx, "moveTo")
    const lineTo = jest.spyOn(u.ctx, "lineTo")
    moveTo.mockClear()
    lineTo.mockClear()

    u.hooks.draw.forEach(hook => hook(u))

    expect(moveTo).toHaveBeenCalled()
    const [mx, my] = moveTo.mock.calls[0]
    const [l0x, l0y] = lineTo.mock.calls[0]
    const [l1x, l1y] = lineTo.mock.calls[1]

    expect(l0y).toBeCloseTo(my, 5)
    expect(l0x).not.toBeCloseTo(mx, 5)

    expect(l1x).toBeCloseTo(l0x, 5)
    expect(l1y).not.toBeCloseTo(l0y, 5)

    moveTo.mockRestore()
    lineTo.mockRestore()
    teardown()
  })

  it("draws straight top edges (no horizontal hold) for a stacked chart by default", async () => {
    const { instance, teardown } = await mountStepped(false)
    const u = instance.getUPlot()

    const moveTo = jest.spyOn(u.ctx, "moveTo")
    const lineTo = jest.spyOn(u.ctx, "lineTo")
    moveTo.mockClear()
    lineTo.mockClear()

    u.hooks.draw.forEach(hook => hook(u))

    expect(moveTo).toHaveBeenCalled()
    const [mx, my] = moveTo.mock.calls[0]
    const [l0x, l0y] = lineTo.mock.calls[0]

    expect(l0x).not.toBeCloseTo(mx, 5)
    expect(l0y).not.toBeCloseTo(my, 5)

    moveTo.mockRestore()
    lineTo.mockRestore()
    teardown()
  })
})

describe("uplotChart wheel gating + drag threshold (dygraph parity)", () => {
  const withPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mount = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617947760,
        ...attributes,
      },
    })
    withPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    u.over.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 300,
      right: 800,
      bottom: 300,
    })

    return {
      sdk,
      chart,
      instance,
      u,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const wheel = (u, extra) => {
    const event = new Event("wheel", { bubbles: true, cancelable: true })
    event.deltaY = -100
    Object.assign(event, extra)
    u.over.dispatchEvent(event)
  }

  it("ignores a plain wheel (dygraph gates zoom behind Shift/Alt)", async () => {
    const { u, teardown } = await mount()
    u.setCursor({ left: 400, top: 100 }, true)

    const spy = jest.spyOn(u, "setScale")
    wheel(u, {})
    expect(spy).not.toHaveBeenCalled()

    spy.mockRestore()
    teardown()
  })

  it("zooms on Shift+wheel", async () => {
    const { u, teardown } = await mount()
    u.setCursor({ left: 400, top: 100 }, true)

    const spy = jest.spyOn(u, "setScale")
    wheel(u, { shiftKey: true })
    expect(spy).toHaveBeenCalledWith("x", expect.objectContaining({ min: expect.any(Number) }))

    spy.mockRestore()
    teardown()
  })

  it("zooms on Alt+wheel", async () => {
    const { u, teardown } = await mount()
    u.setCursor({ left: 400, top: 100 }, true)

    const spy = jest.spyOn(u, "setScale")
    wheel(u, { altKey: true })
    expect(spy).toHaveBeenCalled()

    spy.mockRestore()
    teardown()
  })

  it("ends a sub-5px drag-select with a null range (dygraph parity, no zoom)", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "select" })

    const ends = []
    sdk.on("highlightEnd", (c, range) => ends.push(range))

    u.setSelect({ left: 100, top: 0, width: 3, height: 0 }, true)
    expect(ends).toHaveLength(1)
    expect(ends[0]).toBeNull()

    teardown()
  })

  it("emits highlightEnd for a >=5px drag-select", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "select" })

    const ends = []
    sdk.on("highlightEnd", (c, range) => ends.push(range))

    u.setSelect({ left: 100, top: 0, width: 50, height: 0 }, true)
    expect(ends).toHaveLength(1)

    teardown()
  })

  it("zooms IN to a narrower window on Shift+wheel with deltaY<0", async () => {
    const { u, teardown } = await mount()
    u.setCursor({ left: 400, top: 100 }, true)

    const range0 = u.scales.x.max - u.scales.x.min
    const spy = jest.spyOn(u, "setScale")

    wheel(u, { shiftKey: true, deltaY: -100 })

    expect(spy).toHaveBeenCalledWith("x", expect.any(Object))
    const { min, max } = spy.mock.calls[0][1]
    expect(max - min).toBeLessThan(range0)

    spy.mockRestore()
    teardown()
  })

  it("zooms OUT to a wider window on wheel with deltaY>0", async () => {
    const { u, teardown } = await mount()
    u.setCursor({ left: 400, top: 100 }, true)

    const range0 = u.scales.x.max - u.scales.x.min
    const spy = jest.spyOn(u, "setScale")

    wheel(u, { shiftKey: true, deltaY: 100 })

    const { min, max } = spy.mock.calls[0][1]
    expect(max - min).toBeGreaterThan(range0)

    spy.mockRestore()
    teardown()
  })

  it("biases the zoom toward the cursor position", async () => {
    const { u, teardown } = await mount()
    u.setCursor({ left: 40, top: 100 }, true)

    const min0 = u.scales.x.min
    const max0 = u.scales.x.max
    const spy = jest.spyOn(u, "setScale")

    wheel(u, { shiftKey: true, deltaY: -100 })

    const { min, max } = spy.mock.calls[0][1]
    expect(min - min0).toBeLessThan(max0 - max)

    spy.mockRestore()
    teardown()
  })

  it("is a no-op at the limitRange bound (unchanged early-return)", async () => {
    const { u, teardown } = await mount({ after: 1617946860, before: 1617946920 })
    u.setCursor({ left: 400, top: 100 }, true)

    expect(u.scales.x.min).toBe(1617946860)
    expect(u.scales.x.max).toBe(1617946920)

    const spy = jest.spyOn(u, "setScale")
    wheel(u, { shiftKey: true, deltaY: -100 })
    expect(spy).not.toHaveBeenCalled()

    spy.mockRestore()
    teardown()
  })

  it("is a no-op for a deltaY===0 wheel", async () => {
    const { u, teardown } = await mount()
    u.setCursor({ left: 400, top: 100 }, true)

    const spy = jest.spyOn(u, "setScale")
    wheel(u, { shiftKey: true, deltaY: 0 })
    expect(spy).not.toHaveBeenCalled()

    spy.mockRestore()
    teardown()
  })

  it("cancels the pending wheel moveX when a mouse pan gesture starts", async () => {
    const { chart, u, teardown } = await mount({ navigation: "pan" })
    u.setCursor({ left: 400, top: 100 }, true)

    const moveXSpy = jest.spyOn(chart, "moveX")
    jest.useFakeTimers()

    wheel(u, { shiftKey: true, deltaY: -100 })

    u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 400, clientY: 100 }))

    jest.advanceTimersByTime(500)
    jest.useRealTimers()

    expect(moveXSpy).not.toHaveBeenCalled()

    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 400, clientY: 100 }))
    moveXSpy.mockRestore()
    teardown()
  })

  it("cancels the pending wheel moveX when a touch gesture starts", async () => {
    const { chart, u, teardown } = await mount()
    u.setCursor({ left: 400, top: 100 }, true)

    const moveXSpy = jest.spyOn(chart, "moveX")
    jest.useFakeTimers()

    wheel(u, { shiftKey: true, deltaY: -100 })

    const touchStart = new Event("touchstart", { bubbles: true, cancelable: true })
    touchStart.touches = [{ clientX: 400, clientY: 100 }]
    touchStart.changedTouches = [{ clientX: 400, clientY: 100 }]
    u.over.dispatchEvent(touchStart)

    jest.advanceTimersByTime(500)
    jest.useRealTimers()

    expect(moveXSpy).not.toHaveBeenCalled()

    moveXSpy.mockRestore()
    teardown()
  })
})

describe("uplotChart mouse pan navigation", () => {
  const after = 1617946860
  const before = 1617947760

  const withPanPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [after * 1000, 10, 20, 30],
        [(after + 450) * 1000, 12, 18, 28],
        [before * 1000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mount = async () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        navigation: "pan",
        after,
        before,
      },
    })
    withPanPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      sdk,
      chart,
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("shifts the live x-scale while dragging instead of snapping back to the window", async () => {
    const { u, teardown } = await mount()

    const min0 = u.scales.x.min

    u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 400, clientY: 100 }))
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 200, clientY: 100 }))
    await Promise.resolve()

    expect(u.scales.x.min).not.toBeCloseTo(min0, 5)

    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 200, clientY: 100 }))
    teardown()
  })

  it("reports a moved window on panEnd so moveX is not a no-op", async () => {
    const { sdk, u, teardown } = await mount()

    const min0 = u.scales.x.min

    let panEndRange
    sdk.on("panEnd", (c, range) => (panEndRange = range))

    u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 400, clientY: 100 }))
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 200, clientY: 100 }))
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 200, clientY: 100 }))

    expect(panEndRange).toBeDefined()
    expect(panEndRange[0]).not.toBeCloseTo(min0 * 1000, 0)
    expect(panEndRange[0]).toBeGreaterThan(min0 * 1000)

    teardown()
  })

  it("hands the committed window back to getDateWindow after the drag ends", async () => {
    const { chart, u, teardown } = await mount()

    u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 400, clientY: 100 }))
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 200, clientY: 100 }))
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 200, clientY: 100 }))

    const [winAfter] = chart.getDateWindow()
    expect(winAfter).toBeGreaterThan(after * 1000)

    teardown()
  })
})

describe("uplotChart marked range edge drag", () => {
  const after = 1617946860
  const before = 1617947760
  const marked = [after + 300, after + 600]

  const withEdgePayload = chart => {
    chart.getPayload = () => ({
      data: [
        [after * 1000, 10, 20, 30],
        [(after + 450) * 1000, 12, 18, 28],
        [before * 1000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const touchEvent = (type, x, y = 100) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const touch = { clientX: x, clientY: y, pageX: x, pageY: y }
    event.touches = type === "touchend" || type === "touchcancel" ? [] : [touch]
    event.changedTouches = [touch]
    return event
  }

  const fingerEvent = (type, touches, changed) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const toTouch = ({ id, x }) => ({
      identifier: id,
      clientX: x,
      clientY: 100,
      pageX: x,
      pageY: 100,
    })
    event.touches = touches.map(toTouch)
    event.changedTouches = changed.map(toTouch)
    return event
  }

  const mount = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        navigation: "pan",
        markRange: true,
        after,
        before,
        overlays: { highlight: { type: "highlight", range: marked } },
        ...attributes,
      },
    })
    withEdgePayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    u.over.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 300,
      right: 800,
      bottom: 300,
    })

    const events = []
    ;["panStart", "highlightClick", "highlightStart", "markRange"].forEach(name =>
      sdk.on(name, () => events.push(name))
    )

    const drag = (fromX, toX) => {
      u.over.dispatchEvent(
        new MouseEvent("mousedown", { clientX: fromX, clientY: 100, button: 0, bubbles: true })
      )
      document.dispatchEvent(new MouseEvent("mousemove", { clientX: toX, clientY: 100 }))
      document.dispatchEvent(new MouseEvent("mouseup", { clientX: toX, clientY: 100 }))
    }

    const edgeX = index => u.valToPos(marked[index], "x")
    const secondsAt = x => Math.round(u.posToVal(x, "x"))
    const getRange = () => chart.getAttribute("overlays").highlight.range

    return {
      sdk,
      chart,
      u,
      events,
      drag,
      edgeX,
      secondsAt,
      getRange,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("moves the right edge by the dragged distance without panning or pinning", async () => {
    const { events, drag, edgeX, secondsAt, getRange, teardown } = await mount()

    drag(edgeX(1), edgeX(1) + 40)

    expect(getRange()).toEqual([marked[0], secondsAt(edgeX(1) + 40)])
    expect(getRange()[1]).toBeGreaterThan(marked[1])
    expect(events).toEqual(["markRange"])

    teardown()
  })

  it("lets the overlay follow the pointer while dragging and commits once on release", async () => {
    const { u, events, edgeX, secondsAt, getRange, teardown } = await mount()

    u.over.dispatchEvent(
      new MouseEvent("mousedown", { clientX: edgeX(1), clientY: 100, button: 0, bubbles: true })
    )
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 20, clientY: 100 }))
    expect(getRange()).toEqual([marked[0], secondsAt(edgeX(1) + 20)])
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 40, clientY: 100 }))
    expect(getRange()).toEqual([marked[0], secondsAt(edgeX(1) + 40)])
    expect(events).toEqual([])

    document.dispatchEvent(new MouseEvent("mouseup", { clientX: edgeX(1) + 40, clientY: 100 }))
    expect(events).toEqual(["markRange"])

    teardown()
  })

  it("claims the edge in select and highlight navigation too", async () => {
    for (const navigation of ["select", "highlight"]) {
      const { events, drag, edgeX, secondsAt, getRange, teardown } = await mount({ navigation })

      drag(edgeX(0), edgeX(0) - 30)

      expect(getRange()).toEqual([secondsAt(edgeX(0) - 30), marked[1]])
      expect(events).toEqual(["markRange"])

      teardown()
    }
  })

  it("keeps the range ascending when the left edge is dragged past the right edge", async () => {
    const { drag, edgeX, secondsAt, getRange, teardown } = await mount()

    drag(edgeX(0), edgeX(1) + 50)

    expect(getRange()).toEqual([marked[1], secondsAt(edgeX(1) + 50)])

    teardown()
  })

  it("keeps the original range after a 2px drag", async () => {
    const { events, drag, edgeX, getRange, teardown } = await mount()

    drag(edgeX(1), edgeX(1) + 2)

    expect(getRange()).toEqual(marked)
    expect(events).toEqual([])

    teardown()
  })

  it("keeps the original range when the release leaves it narrower than 5px", async () => {
    const { events, drag, edgeX, getRange, teardown } = await mount()

    drag(edgeX(1), edgeX(0) + 3)

    expect(getRange()).toEqual(marked)
    expect(events).toEqual([])

    teardown()
  })

  it("pans as before on the same gesture when markRange is off", async () => {
    const { events, drag, edgeX, getRange, teardown } = await mount({ markRange: false })

    drag(edgeX(1), edgeX(1) + 40)

    expect(getRange()).toEqual(marked)
    expect(events).toEqual(["panStart"])

    teardown()
  })

  it("adjusts the edge on a touch drag without panning", async () => {
    const { u, events, edgeX, secondsAt, getRange, teardown } = await mount()

    u.over.dispatchEvent(touchEvent("touchstart", edgeX(1) + 12))
    u.over.dispatchEvent(touchEvent("touchmove", edgeX(1) + 52))
    u.over.dispatchEvent(touchEvent("touchend", edgeX(1) + 52))

    expect(getRange()).toEqual([marked[0], secondsAt(edgeX(1) + 40)])
    expect(events).toEqual(["markRange"])

    teardown()
  })

  it("shows the ew-resize cursor near an edge and restores it away from the edge", async () => {
    const { u, edgeX, teardown } = await mount()
    u.over.style.cursor = "crosshair"

    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(0) + 5, clientY: 100 }))
    expect(u.over.style.cursor).toBe("ew-resize")

    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(0) + 30, clientY: 100 }))
    expect(u.over.style.cursor).toBe("crosshair")

    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) - 4, clientY: 100 }))
    expect(u.over.style.cursor).toBe("ew-resize")

    u.over.dispatchEvent(new MouseEvent("mouseleave", { clientX: 900, clientY: 100 }))
    expect(u.over.style.cursor).toBe("crosshair")

    teardown()
  })

  it("leaves the cursor alone near an edge when markRange is off", async () => {
    const { u, edgeX, teardown } = await mount({ markRange: false })

    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(0), clientY: 100 }))
    expect(u.over.style.cursor).toBe("")

    teardown()
  })

  it("clamps a dragged edge to the visible window while dragging and on release", async () => {
    const { u, events, edgeX, getRange, teardown } = await mount()
    const { min, max } = u.scales.x

    u.over.dispatchEvent(
      new MouseEvent("mousedown", { clientX: edgeX(1), clientY: 100, button: 0, bubbles: true })
    )
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 1000, clientY: 100 }))
    expect(getRange()).toEqual([marked[0], max])
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 1000, clientY: 100 }))
    expect(getRange()).toEqual([marked[0], max])

    u.over.dispatchEvent(
      new MouseEvent("mousedown", { clientX: edgeX(0), clientY: 100, button: 0, bubbles: true })
    )
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: -200, clientY: 100 }))
    expect(getRange()).toEqual([min, max])
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: -200, clientY: 100 }))
    expect(getRange()).toEqual([min, max])
    expect(events).toEqual(["markRange", "markRange"])

    teardown()
  })

  it("lets document mousedown listeners see an edge mousedown", async () => {
    const { events, drag, edgeX, teardown } = await mount()
    const seen = []
    const onDocumentDown = () => seen.push(true)
    document.addEventListener("mousedown", onDocumentDown)

    drag(edgeX(1), edgeX(1) + 40)
    document.removeEventListener("mousedown", onDocumentDown)

    expect(seen).toHaveLength(1)
    expect(events).toEqual(["markRange"])

    teardown()
  })

  it("starts no modifier switch or uPlot select from an edge mousedown", async () => {
    const { sdk, chart, u, events, edgeX, secondsAt, getRange, teardown } = await mount({
      navigation: "select",
    })
    sdk.on("highlightEnd", () => events.push("highlightEnd"))

    u.over.dispatchEvent(
      new MouseEvent("mousedown", {
        clientX: edgeX(1),
        clientY: 100,
        button: 0,
        altKey: true,
        bubbles: true,
      })
    )
    expect(chart.getAttribute("navigation")).toBe("select")
    expect(chart.getAttribute("prevNavigation")).toBeFalsy()

    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 40, clientY: 150 }))
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 40, clientY: 150 }))
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: edgeX(1) + 40, clientY: 150 }))

    expect(getRange()).toEqual([marked[0], secondsAt(edgeX(1) + 40)])
    expect(events).toEqual(["markRange"])
    expect(u.select.width).toBe(0)

    teardown()
  })

  it("ends the drag silently when the highlight is removed mid-drag", async () => {
    const { chart, u, events, edgeX, teardown } = await mount()

    u.over.dispatchEvent(
      new MouseEvent("mousedown", { clientX: edgeX(1), clientY: 100, button: 0, bubbles: true })
    )
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 20, clientY: 100 }))
    chart.updateAttribute("overlays", {})
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 40, clientY: 100 }))
    expect(chart.getAttribute("overlays")).toEqual({})

    document.dispatchEvent(new MouseEvent("mouseup", { clientX: edgeX(1) + 40, clientY: 100 }))
    expect(chart.getAttribute("overlays")).toEqual({})
    expect(events).toEqual([])

    teardown()
  })

  it("ends a touch edge drag when its finger lifts, ignoring a second finger", async () => {
    const { u, events, edgeX, getRange, teardown } = await mount()
    const a = { id: 1, x: edgeX(1) }
    const b = { id: 2, x: 100 }
    const bMoved = { id: 2, x: 104 }

    u.over.dispatchEvent(fingerEvent("touchstart", [a], [a]))
    u.over.dispatchEvent(fingerEvent("touchstart", [a, b], [b]))
    u.over.dispatchEvent(fingerEvent("touchend", [b], [a]))
    u.over.dispatchEvent(fingerEvent("touchmove", [bMoved], [bMoved]))
    u.over.dispatchEvent(fingerEvent("touchend", [], [bMoved]))

    expect(getRange()).toEqual(marked)
    expect(events).toEqual([])

    teardown()
  })

  it("handles the first fresh touch after a second finger outside the chart lifts", async () => {
    const { u, events, edgeX, teardown } = await mount()
    const a = { id: 1, x: edgeX(1) }
    const outside = { id: 2, x: 900 }
    const fresh = { id: 3, x: 100 }
    const freshMoved = { id: 3, x: 140 }

    u.over.dispatchEvent(fingerEvent("touchstart", [a], [a]))
    u.over.dispatchEvent(fingerEvent("touchend", [outside], [a]))
    events.length = 0

    u.over.dispatchEvent(fingerEvent("touchstart", [fresh], [fresh]))
    u.over.dispatchEvent(fingerEvent("touchmove", [freshMoved], [freshMoved]))
    u.over.dispatchEvent(fingerEvent("touchend", [], [freshMoved]))

    expect(events).toEqual(["panStart"])

    teardown()
  })

  it("follows only the finger that started the touch edge drag", async () => {
    const { u, events, edgeX, secondsAt, getRange, teardown } = await mount()
    const a = { id: 1, x: edgeX(1) }
    const aMoved = { id: 1, x: edgeX(1) + 40 }
    const b = { id: 2, x: 100 }
    const bMoved = { id: 2, x: 160 }

    u.over.dispatchEvent(fingerEvent("touchstart", [a], [a]))
    u.over.dispatchEvent(fingerEvent("touchstart", [b, a], [b]))
    u.over.dispatchEvent(fingerEvent("touchmove", [bMoved, a], [bMoved]))
    expect(getRange()).toEqual(marked)

    u.over.dispatchEvent(fingerEvent("touchmove", [bMoved, aMoved], [aMoved]))
    u.over.dispatchEvent(fingerEvent("touchend", [bMoved], [aMoved]))

    expect(getRange()).toEqual([marked[0], secondsAt(edgeX(1) + 40)])
    expect(events).toEqual(["markRange"])

    teardown()
  })

  it("ends a touch edge drag silently when the highlight is removed mid-drag", async () => {
    const { chart, u, events, edgeX, teardown } = await mount()

    u.over.dispatchEvent(touchEvent("touchstart", edgeX(1)))
    u.over.dispatchEvent(touchEvent("touchmove", edgeX(1) + 20))
    chart.updateAttribute("overlays", {})
    u.over.dispatchEvent(touchEvent("touchmove", edgeX(1) + 40))
    u.over.dispatchEvent(touchEvent("touchend", edgeX(1) + 40))

    expect(chart.getAttribute("overlays")).toEqual({})
    expect(events).toEqual([])

    teardown()
  })

  it("restores nothing on unmount when the highlight was removed mid-drag", async () => {
    const { chart, u, edgeX, teardown } = await mount()

    u.over.dispatchEvent(
      new MouseEvent("mousedown", { clientX: edgeX(1), clientY: 100, button: 0, bubbles: true })
    )
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 20, clientY: 100 }))
    chart.updateAttribute("overlays", {})

    teardown()
    expect(chart.getAttribute("overlays")).toEqual({})
  })

  it("starts no edge drag from a mousedown on the axis below an edge", async () => {
    const { u, events, edgeX, getRange, teardown } = await mount()

    u.over.parentNode.dispatchEvent(
      new MouseEvent("mousedown", { clientX: edgeX(1), clientY: 320, button: 0, bubbles: true })
    )
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: edgeX(1) + 40, clientY: 320 }))
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: edgeX(1) + 40, clientY: 320 }))

    expect(getRange()).toEqual(marked)
    expect(events).toEqual([])

    teardown()
  })

  it("starts no edge drag from a touch outside the plot area", async () => {
    const { u, events, edgeX, getRange, teardown } = await mount()

    u.over.dispatchEvent(touchEvent("touchstart", edgeX(1), 320))
    u.over.dispatchEvent(touchEvent("touchmove", edgeX(1) + 40, 320))
    u.over.dispatchEvent(touchEvent("touchend", edgeX(1) + 40, 320))

    expect(getRange()).toEqual(marked)
    expect(events).toEqual(["panStart"])

    teardown()
  })

  it("restores the range on touchcancel and handles the next touch normally", async () => {
    const { u, events, edgeX, getRange, teardown } = await mount()

    u.over.dispatchEvent(touchEvent("touchstart", edgeX(1)))
    u.over.dispatchEvent(touchEvent("touchmove", edgeX(1) + 40))
    u.over.dispatchEvent(touchEvent("touchcancel", edgeX(1) + 40))

    expect(getRange()).toEqual(marked)

    u.over.dispatchEvent(touchEvent("touchstart", 100))
    u.over.dispatchEvent(touchEvent("touchmove", 140))
    u.over.dispatchEvent(touchEvent("touchend", 140))

    expect(getRange()).toEqual(marked)
    expect(events).toEqual(["panStart"])

    teardown()
  })

  it("keeps the edge cursor off while a pan drag passes over an edge", async () => {
    const { u, edgeX, teardown } = await mount()
    u.over.style.cursor = "crosshair"

    u.over.dispatchEvent(
      new MouseEvent("mousedown", { clientX: 100, clientY: 100, button: 0, bubbles: true })
    )
    u.over.dispatchEvent(
      new MouseEvent("mousemove", { clientX: edgeX(0) + 2, clientY: 100, buttons: 1 })
    )
    expect(u.over.style.cursor).toBe("crosshair")

    document.dispatchEvent(new MouseEvent("mouseup", { clientX: edgeX(0) + 2, clientY: 100 }))
    teardown()
  })

  it("pins the same snapped timestamp on a touch tap as a mouse click", async () => {
    const tapX = 300

    const mountFetched = async () => {
      const payload = makePayload({
        context: "tap.snap",
        title: "Tap",
        unit: "u",
        dimensions: [{ id: "value", values: makeWave({ center: 10, amplitude: 5 }) }],
      })
      const { after: payloadAfter, before: payloadBefore } = payload.view
      const { sdk, chart } = makeTestChart({
        attributes: {
          chartType: "line",
          chartLibrary: "uplot",
          navigation: "pan",
          markRange: true,
          after: payloadAfter,
          before: payloadBefore,
          overlays: {},
        },
      })
      chart.doneFetch(payload)
      await new Promise(resolve => setTimeout(resolve, 0))

      const instance = uplotChart(sdk, chart)
      const element = document.createElement("div")
      element.style.width = "800px"
      element.style.height = "300px"
      document.body.appendChild(element)
      instance.mount(element)
      await Promise.resolve()
      await Promise.resolve()

      const u = instance.getUPlot()
      u.over.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        width: 800,
        height: 300,
        right: 800,
        bottom: 300,
      })

      return {
        chart,
        u,
        teardown: () => (instance.unmount(), document.body.removeChild(element)),
      }
    }

    const mouse = await mountFetched()
    mouse.u.over.dispatchEvent(
      new MouseEvent("mousedown", { clientX: tapX, clientY: 100, button: 0 })
    )
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: tapX, clientY: 100 }))
    const clicked = mouse.chart.getAttribute("draftAnnotation").timestamp
    const raw = mouse.u.posToVal(tapX, "x")
    const rowTimestamps = mouse.chart.getPayload().data.map(([timestamp]) => timestamp)
    mouse.teardown()

    const touch = await mountFetched()
    touch.u.over.dispatchEvent(touchEvent("touchstart", tapX))
    touch.u.over.dispatchEvent(touchEvent("touchend", tapX))

    expect(clicked).not.toBe(raw)
    expect(rowTimestamps).toContain(clicked * 1000)
    expect(touch.chart.getAttribute("draftAnnotation").timestamp).toBe(clicked)

    touch.teardown()
  })
})

describe("uplotChart modifier-key navigation switching (dygraph parity)", () => {
  const withPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mount = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        navigation: "pan",
        after: 1617946860,
        before: 1617947760,
        ...attributes,
      },
    })
    withPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    u.over.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 300,
      right: 800,
      bottom: 300,
    })

    return {
      sdk,
      chart,
      instance,
      u,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const enter = u => u.over.dispatchEvent(new MouseEvent("mouseenter"))
  const down = (u, mods = {}) =>
    u.over.dispatchEvent(
      new MouseEvent("mousedown", { button: 0, clientX: 100, clientY: 100, ...mods })
    )
  const up = (clientX = 100) =>
    document.dispatchEvent(new MouseEvent("mouseup", { button: 0, clientX, clientY: 100 }))
  const flushTimers = () => new Promise(resolve => setTimeout(resolve))

  it("switches to select on Shift+mousedown while the pointer is over the chart", async () => {
    const { chart, u, teardown } = await mount()
    enter(u)

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("select")
    expect(chart.getAttribute("prevNavigation")).toBe("pan")

    up()
    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("pan")
    expect(chart.getAttribute("prevNavigation")).toBeNull()

    teardown()
  })

  it("switches to highlight on Alt+mousedown, restoring on mouseup", async () => {
    const { chart, u, teardown } = await mount()
    enter(u)

    down(u, { altKey: true })
    expect(chart.getAttribute("navigation")).toBe("highlight")
    expect(chart.getAttribute("prevNavigation")).toBe("pan")

    up()
    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("pan")

    teardown()
  })

  it("switches to selectVertical on Shift+Alt+mousedown, restoring on mouseup", async () => {
    const { chart, u, teardown } = await mount()
    enter(u)

    down(u, { shiftKey: true, altKey: true })
    expect(chart.getAttribute("navigation")).toBe("selectVertical")
    expect(chart.getAttribute("prevNavigation")).toBe("pan")

    up()
    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("pan")

    teardown()
  })

  it("restores an empty navigation after a modifier gesture", async () => {
    const { chart, u, teardown } = await mount({ navigation: "" })
    enter(u)

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("select")

    up()
    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("")
    expect(chart.getAttribute("prevNavigation")).toBeNull()

    teardown()
  })

  it("captures the real base navigation in prevNavigation across a second switch", async () => {
    const { chart, u, teardown } = await mount()
    enter(u)

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("select")
    expect(chart.getAttribute("prevNavigation")).toBe("pan")

    down(u, { shiftKey: true, altKey: true })
    expect(chart.getAttribute("navigation")).toBe("selectVertical")
    expect(chart.getAttribute("prevNavigation")).toBe("pan")

    up()
    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("pan")

    teardown()
  })

  it("does not switch on a plain mousedown with no modifier", async () => {
    const { chart, u, teardown } = await mount()
    enter(u)

    down(u)
    expect(chart.getAttribute("navigation")).toBe("pan")
    expect(chart.getAttribute("prevNavigation")).toBeFalsy()

    up()
    teardown()
  })

  it("switches on a modifier mousedown without a preceding mouseenter", async () => {
    const { chart, u, teardown } = await mount()

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("select")
    expect(chart.getAttribute("prevNavigation")).toBe("pan")

    up()
    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("pan")

    teardown()
  })

  it("does not switch when navigation is disabled", async () => {
    const { chart, u, teardown } = await mount({ enabledNavigation: false })
    enter(u)

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("pan")

    up()
    teardown()
  })

  it("does not change navigation on keydown (no typing hijack)", async () => {
    const { chart, u, teardown } = await mount()
    enter(u)

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true }))
    expect(chart.getAttribute("navigation")).toBe("pan")
    expect(chart.getAttribute("prevNavigation")).toBeFalsy()

    document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift" }))
    expect(chart.getAttribute("navigation")).toBe("pan")

    teardown()
  })

  it("defers the mouseup restore past the end-plugin chain, leaving hover enabled", async () => {
    const { chart, u, teardown } = await mount()
    enter(u)

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("select")
    expect(chart.getAttribute("enabledHover")).toBe(false)
    expect(chart.getAttribute("highlighting")).toBe(true)

    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 300, clientY: 100 }))
    u.setSelect({ left: 100, top: 0, width: 200, height: 0 }, true)
    expect(chart.getAttribute("enabledHover")).toBe(true)
    expect(chart.getAttribute("highlighting")).toBe(false)

    up(300)
    expect(chart.getAttribute("navigation")).toBe("select")

    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("pan")
    expect(chart.getAttribute("prevNavigation")).toBeNull()
    expect(chart.getAttribute("enabledHover")).toBe(true)
    expect(chart.getAttribute("highlighting")).toBe(false)

    teardown()
  })

  it("restores pan when the Mark range toggle is turned off after a Shift+drag", async () => {
    const { chart, u, teardown } = await mount({ markRange: true })
    enter(u)

    chart.updateAttribute("navigation", "highlight")

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("select")
    expect(chart.getAttribute("prevNavigation")).toBe("highlight")

    up()
    await flushTimers()
    expect(chart.getAttribute("navigation")).toBe("highlight")

    chart.updateAttribute("navigation", "pan")
    expect(chart.getAttribute("navigation")).toBe("pan")
    expect(chart.getAttribute("prevNavigation")).toBeNull()

    teardown()
  })

  it("runs the capture-phase switch before uPlot's mousedown so the gesture selects", async () => {
    const { sdk, chart, u, teardown } = await mount()
    enter(u)

    const starts = []
    sdk.on("highlightStart", () => starts.push(true))

    down(u, { shiftKey: true })

    expect(chart.getAttribute("navigation")).toBe("select")
    expect(u.cursor.drag.x).toBe(true)
    expect(starts).toHaveLength(1)

    up()
    await flushTimers()
    teardown()
  })

  it("keeps the same uPlot instance while mutating cursor.drag in place on switch", async () => {
    const { chart, instance, u, teardown } = await mount()
    enter(u)

    expect(u.cursor.drag.x).toBe(false)
    expect(u.cursor.drag.y).toBe(false)

    down(u, { shiftKey: true })
    expect(chart.getAttribute("navigation")).toBe("select")
    expect(instance.getUPlot()).toBe(u)
    expect(u.cursor.drag.x).toBe(true)
    expect(u.cursor.drag.y).toBe(false)

    up()
    await flushTimers()

    down(u, { shiftKey: true, altKey: true })
    expect(chart.getAttribute("navigation")).toBe("selectVertical")
    expect(instance.getUPlot()).toBe(u)
    expect(u.cursor.drag.x).toBe(false)
    expect(u.cursor.drag.y).toBe(true)

    up()
    await flushTimers()
    teardown()
  })
})

describe("uplotChart select gesture start/end (dygraph parity)", () => {
  const withPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mount = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617947760,
        ...attributes,
      },
    })
    withPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    u.over.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 800,
      height: 300,
      right: 800,
      bottom: 300,
    })

    return {
      sdk,
      chart,
      instance,
      u,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const down = u =>
    u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 100, clientY: 100 }))
  const up = clientX =>
    document.dispatchEvent(new MouseEvent("mouseup", { button: 0, clientX, clientY: 100 }))

  it("emits highlightStart on mousedown in select mode, before any mouseup", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "select" })

    const starts = []
    sdk.on("highlightStart", () => starts.push(true))

    down(u)
    expect(starts).toHaveLength(1)

    up(100)
    teardown()
  })

  it("emits highlightVerticalStart on mousedown in selectVertical mode", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "selectVertical" })

    const starts = []
    sdk.on("highlightVerticalStart", () => starts.push(true))

    down(u)
    expect(starts).toHaveLength(1)

    up(100)
    teardown()
  })

  it("does not emit highlightStart on mousedown in pan mode", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "pan" })

    const starts = []
    sdk.on("highlightStart", () => starts.push(true))

    down(u)
    expect(starts).toHaveLength(0)

    up(100)
    teardown()
  })

  it("emits highlightEnd with a numeric range for a >=5px setSelect", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "select" })

    const ends = []
    sdk.on("highlightEnd", (c, range) => ends.push(range))

    u.setSelect({ left: 100, top: 0, width: 200, height: 0 }, true)
    expect(ends).toHaveLength(1)
    expect(ends[0]).toHaveLength(2)
    expect(typeof ends[0][0]).toBe("number")

    teardown()
  })

  it("ends a pure click (mousedown+mouseup, no setSelect) with highlightEnd(null) exactly once", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "select" })

    const ends = []
    sdk.on("highlightEnd", (c, range) => ends.push(range))

    down(u)
    up(100)

    expect(ends).toHaveLength(1)
    expect(ends[0]).toBeNull()

    teardown()
  })

  it("fires highlightEnd exactly once when a real setSelect precedes the mouseup", async () => {
    const { sdk, u, teardown } = await mount({ navigation: "select" })

    const ends = []
    sdk.on("highlightEnd", (c, range) => ends.push(range))

    down(u)
    u.setSelect({ left: 100, top: 0, width: 200, height: 0 }, true)
    up(300)

    expect(ends).toHaveLength(1)
    expect(ends[0]).toHaveLength(2)

    teardown()
  })
})

describe("uplotChart yAxisChange (unit rescaling parity)", () => {
  const setup = (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", min: 5, max: 40, ...attributes },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      sdk,
      chart,
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("reuses the uPlot instance when a refresh keeps the same dimensions", () => {
    const { instance, teardown } = setup()
    const first = instance.getUPlot()

    instance.render()
    instance.render()

    expect(instance.getUPlot()).toBe(first)

    teardown()
  })

  it("rebuilds the series when the payload reorders its dimensions", () => {
    const { chart, instance, teardown } = setup()
    const colors = { load1: "#000001", load5: "#000005", load15: "#000015" }
    chart.selectDimensionColor = id => colors[id]
    chart.getPayloadDimensionIds = () => ["load15", "load1", "load5"]

    instance.render()

    const series = instance.getUPlot().series.slice(1)
    expect(series.map(({ label }) => label)).toEqual(["load15", "load1", "load5"])
    expect(series.map(({ stroke }) => stroke())).toEqual(["#000015", "#000001", "#000005"])

    teardown()
  })

  it("fires yAxisChange with the getValueRange data range, not the rendered scale", () => {
    const { chart, u, teardown } = setup()

    const ranges = []
    chart.on("yAxisChange", (min, max) => ranges.push([min, max]))

    u.scales.y.min = 999
    u.scales.y.max = 1234
    u.hooks.draw.forEach(hook => hook(u))

    expect(ranges).toEqual([[5, 40]])
    expect(chart.getAttribute("getValueRange")(chart)).toEqual([5, 40])

    teardown()
  })

  it("does not re-fire for an unchanged range but fires again once it changes", () => {
    const { chart, u, teardown } = setup()

    const ranges = []
    chart.on("yAxisChange", (min, max) => ranges.push([min, max]))

    u.hooks.draw.forEach(hook => hook(u))
    u.hooks.draw.forEach(hook => hook(u))
    expect(ranges).toEqual([[5, 40]])

    chart.updateAttribute("max", 50)
    u.hooks.draw.forEach(hook => hook(u))
    expect(ranges).toEqual([
      [5, 40],
      [5, 50],
    ])

    teardown()
  })

  it("never pads a non-negative series below zero", () => {
    const { chart, u, teardown } = setup()
    chart.updateAttribute("getValueRange", () => [null, null])

    expect(u.scales.y.range(u, 0.02, 40)[0]).toBe(0)
    expect(u.scales.y.range(u, 0, 40)[0]).toBe(0)
    expect(u.scales.y.range(u, 5, 40)[0]).toBeGreaterThan(0)
    expect(u.scales.y.range(u, -2, 40)[0]).toBeLessThan(-2)

    teardown()
  })

  it("keeps the fired range independent of yRangePad and fires only once", () => {
    const { chart, u, teardown } = setup()

    const ranges = []
    chart.on("yAxisChange", (min, max) => ranges.push([min, max]))

    const [renderedMin, renderedMax] = u.scales.y.range(u, 5, 40)
    expect(renderedMin).toBeLessThan(5)
    expect(renderedMax).toBeGreaterThan(40)

    u.hooks.draw.forEach(hook => hook(u))
    u.hooks.draw.forEach(hook => hook(u))

    expect(ranges).toEqual([[5, 40]])

    teardown()
  })

  it("drives the real unitConversion consumer without looping or overflowing the stack", async () => {
    const { chart, u, teardown } = setup()

    let fires = 0
    chart.on("yAxisChange", () => fires++)

    expect(() => {
      u.hooks.draw.forEach(hook => hook(u))
    }).not.toThrow()

    expect(chart.getAttribute("min")).toBe(5)
    expect(chart.getAttribute("max")).toBe(40)
    expect(fires).toBe(1)

    await Promise.resolve()
    await Promise.resolve()

    u.hooks.draw.forEach(hook => hook(u))
    expect(fires).toBe(1)

    teardown()
  })

  it("falls back to min/max when the dygraph internal gate fails, not the raw valueRange", () => {
    const { chart, u, teardown } = setup({ valueRange: [2, 50], groupBy: ["label"] })

    const ranges = []
    chart.on("yAxisChange", (min, max) => ranges.push([min, max]))

    const raw = chart.getAttribute("getValueRange")(chart)
    expect(raw).toEqual([2, 50])
    expect(chart.getAttribute("getValueRange")(chart, { dygraph: true })).toEqual([null, null])

    u.hooks.draw.forEach(hook => hook(u))
    u.hooks.draw.forEach(hook => hook(u))

    expect(ranges).toEqual([[5, 40]])
    expect(ranges[0]).not.toEqual(raw)

    teardown()
  })

  it("fires the clamped dygraph valueRange when the internal gate passes", () => {
    const { chart, u, teardown } = setup({ valueRange: [2, 50] })

    const ranges = []
    chart.on("yAxisChange", (min, max) => ranges.push([min, max]))

    u.hooks.draw.forEach(hook => hook(u))
    u.hooks.draw.forEach(hook => hook(u))

    expect(ranges).toEqual([[2, 50]])

    teardown()
  })
})

describe("uplotChart axis visibility (enabledXAxis / enabledYAxis parity)", () => {
  const mountWith = attributes => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", ...attributes },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      chart,
      instance,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("shows both axes with labels, a horizontal grid only and no tick marks", () => {
    const { instance, teardown } = mountWith({})
    const u = instance.getUPlot()

    expect(u.axes[0].show).toBe(true)
    expect(u.axes[1].show).toBe(true)
    expect(u.axes[0].ticks.show).toBe(false)
    expect(u.axes[1].ticks.show).toBe(false)
    expect(u.axes[0].grid.show).toBe(false)
    expect(u.axes[1].grid.show).toBe(true)
    expect(u.axes[0]._size).toBeGreaterThan(0)
    expect(u.axes[1]._size).toBeGreaterThan(0)

    teardown()
  })

  it("keeps y-axis gridlines but collapses its labels when enabledYAxis is false", () => {
    const { instance, teardown } = mountWith({ enabledYAxis: false })
    const u = instance.getUPlot()

    expect(u.axes[1].show).toBe(true)
    expect(u.axes[1].grid.show).toBe(true)
    expect(u.axes[1]._size).toBe(0)
    expect(u.axes[0]._size).toBeGreaterThan(0)

    teardown()
  })

  it("collapses the x-axis labels when enabledXAxis is false", () => {
    const { instance, teardown } = mountWith({ enabledXAxis: false })
    const u = instance.getUPlot()

    expect(u.axes[0].show).toBe(true)
    expect(u.axes[0]._size).toBe(0)
    expect(u.axes[1]._size).toBeGreaterThan(0)

    teardown()
  })

  it("re-renders and restores y-axis labels when the attribute toggles", () => {
    const { chart, instance, teardown } = mountWith({ enabledYAxis: false })
    expect(instance.getUPlot().axes[1]._size).toBe(0)
    expect(instance.getUPlot().axes[1].grid.show).toBe(true)

    chart.updateAttribute("enabledYAxis", true)

    expect(instance.getUPlot().axes[1]._size).toBeGreaterThan(0)

    teardown()
  })
})

describe("uplotChart yRangePad (dygraph parity)", () => {
  const mountLine = attributes => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", min: 10, max: 31, ...attributes },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("pads a line chart y-range beyond the raw data extent at both ends", () => {
    const { u, teardown } = mountLine()

    const [min, max] = u.scales.y.range(u, 10, 31)
    expect(min).toBeLessThan(10)
    expect(max).toBeGreaterThan(31)

    teardown()
  })

  it("leaves the multiBar zero-based y-range unpadded", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "multiBar" } })
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "reads", "writes", "other"],
    })
    chart.getPayloadDimensionIds = () => ["reads", "writes", "other"]
    chart.getVisibleDimensionIds = () => ["reads", "writes", "other"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    const [min] = u.scales.y.range(u, 10, 31)
    expect(min).toBe(0)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("pads a stacked chart above the stack but not below its zero baseline", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "stacked" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    const bounds = getStackBounds(
      chart.getPayload().data,
      chart.getPayloadDimensionIds(),
      () => true
    )
    const [rawMin, rawMax] = getStackValueRange(bounds)

    const [min, max] = u.scales.y.range(u, 0, 0)
    expect(rawMin).toBe(0)
    expect(min).toBe(0)
    expect(max).toBeGreaterThan(rawMax)

    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart line includeZero (dygraph parity)", () => {
  const mountLine = attributes => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", min: 10, max: 31, ...attributes },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("clamps the y-range to include zero when includeZero is true", () => {
    const { u, teardown } = mountLine({ includeZero: true })

    const [min] = u.scales.y.range(u, 10, 31)
    expect(min).toBeLessThanOrEqual(0)

    teardown()
  })

  it("keeps a positive minimum when includeZero is unset (default)", () => {
    const { u, teardown } = mountLine()

    const [min] = u.scales.y.range(u, 10, 31)
    expect(min).toBeGreaterThan(0)

    teardown()
  })
})

describe("uplotChart area zero baseline (dygraph parity)", () => {
  const mountArea = selectedLegendDimensions => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "area",
        min: 10,
        max: 31,
        selectedLegendDimensions,
      },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("includes zero for multi-dimension, multi-selected area", () => {
    const { u, teardown } = mountArea(["load1", "load5"])

    const [min, max] = u.scales.y.range(u, 10, 31)
    expect(min).toBeLessThanOrEqual(0)
    expect(max).toBeGreaterThanOrEqual(31)

    teardown()
  })

  it("does not include zero when only one dimension is selected", () => {
    const { u, teardown } = mountArea(["load1"])

    const [min] = u.scales.y.range(u, 10, 31)
    expect(min).toBeGreaterThan(0)

    teardown()
  })
})

describe("uplotChart sparkline series styling (dygraph parity)", () => {
  it("renders each sparkline series as a solid fill with a zero-width stroke and no points", () => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", sparkline: true },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "200px"
    element.style.height = "40px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    for (let i = 1; i < u.series.length; i++) {
      expect(u.series[i].width).toBe(0)
      expect(u.series[i].fill(u, i)).toBe("#3366CC")
      expect(u.series[i].points.show(u, i)).toBe(false)
    }

    instance.unmount()
    document.body.removeChild(element)
  })

  it("keeps non-sparkline line series stroked and unfilled", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    expect(u.series[1].width).toBe(2)
    expect(u.series[1].fill(u, 1)).toBeNull()

    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart framed-empty overlays + y-range (dygraph parity)", () => {
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

  const withOutOfLimitsPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
  }

  const mountEmpty = attributes => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617947760,
        outOfLimits: true,
        ...attributes,
      },
    })
    withOutOfLimitsPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      sdk,
      chart,
      instance,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("emits overlayedAreaChanged:proceeded when the framed empty chart re-renders", async () => {
    const { instance, teardown } = mountEmpty({
      firstEntry: 1617946865,
      error: false,
      overlays: { proceeded: { type: "proceeded" } },
    })

    let called = false
    instance.on("overlayedAreaChanged:proceeded", () => (called = true))

    expect(() => instance.render()).not.toThrow()
    await nextFrame()

    expect(called).toBe(true)

    teardown()
  })

  it("emits a positioned proceeded area through the empty-frame draw hook when the first entry is in view", async () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617947760,
        outOfLimits: false,
        error: false,
        firstEntry: 1617946865,
        overlays: { proceeded: { type: "proceeded" } },
      },
    })
    chart.getPayload = () => ({ data: [], labels: ["time"] })
    chart.getPayloadDimensionIds = () => []
    chart.getVisibleDimensionIds = () => []
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    expect(instance.getUPlot().series).toHaveLength(1)

    let area
    instance.on("overlayedAreaChanged:proceeded", next => (area = next))

    instance.getUPlot().redraw()
    await nextFrame()

    expect(area).toEqual({
      from: expect.any(Number),
      to: expect.any(Number),
      width: expect.any(Number),
    })
    expect(Number.isFinite(area.from)).toBe(true)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("draws the framed empty overlay set with the proceeded default without throwing", () => {
    const { instance, teardown } = mountEmpty({
      firstEntry: 1617946865,
      error: false,
      overlays: { proceeded: { type: "proceeded" } },
    })

    const u = instance.getUPlot()
    expect(u.series).toHaveLength(1)
    expect(u.hooks.draw).toHaveLength(1)
    expect(() => u.hooks.drawClear.forEach(hook => hook(u))).not.toThrow()
    expect(() => u.hooks.draw.forEach(hook => hook(u))).not.toThrow()

    teardown()
  })

  it("frames the empty y-range with the configured staticValueRange, not [0, 1]", () => {
    const { instance, teardown } = mountEmpty({ staticValueRange: [5, 40] })

    const u = instance.getUPlot()
    expect(u.series).toHaveLength(1)
    expect(u.scales.y.range(u, 0, 100)).toEqual([5, 40])

    teardown()
  })

  it("frames the empty y-range with finite, non-collapsed bounds when unconfigured", () => {
    const { instance, teardown } = mountEmpty({})

    const u = instance.getUPlot()
    const [min, max] = u.scales.y.range(u, 0, 100)
    expect(Number.isFinite(min)).toBe(true)
    expect(Number.isFinite(max)).toBe(true)
    expect(min).toBeLessThan(max)

    teardown()
  })
})

describe("uplotChart hover popover events (dygraph mouse-forwarding parity)", () => {
  const mountLine = (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", ...attributes },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      sdk,
      chart,
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("re-emits pointer moves on the chartUI bus with chart-element-relative offsets", () => {
    const { instance, u, teardown } = mountLine()

    const dpr = u.pxRatio || 1
    const plotLeft = u.bbox.left / dpr
    const plotTop = u.bbox.top / dpr
    expect(plotLeft).toBeGreaterThan(0)

    u.over.getBoundingClientRect = () => ({
      left: plotLeft,
      top: plotTop,
      width: 800,
      height: 300,
      right: plotLeft + 800,
      bottom: plotTop + 300,
    })

    const moves = []
    instance.on("mousemove", event => moves.push(event))

    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: 400, clientY: 150, bubbles: true }))

    expect(moves).toHaveLength(1)
    const { offsetX, offsetY, layerX, layerY } = moves[0]
    expect(offsetX).toBeCloseTo(400, 5)
    expect(offsetY).toBeCloseTo(150, 5)
    expect(layerX).toBe(offsetX)
    expect(layerY).toBe(offsetY)
    expect(offsetX).not.toBeCloseTo(400 - plotLeft, 5)

    teardown()
  })

  it("re-emits mouseout on the chartUI bus so the popover can close", () => {
    const { instance, u, teardown } = mountLine()

    const outs = []
    instance.on("mouseout", () => outs.push(true))

    u.over.dispatchEvent(new MouseEvent("mouseout", { clientX: 400, clientY: 150, bubbles: true }))

    expect(outs).toHaveLength(1)

    teardown()
  })

  it("opens the hover Popover on a real uPlot pointer move through the shared UI bus", () => {
    const { chart, instance, u, teardown } = mountLine()
    chart.getUI = () => instance

    const dpr = u.pxRatio || 1
    u.over.getBoundingClientRect = () => ({
      left: u.bbox.left / dpr,
      top: u.bbox.top / dpr,
      width: 800,
      height: 300,
      right: u.bbox.left / dpr + 800,
      bottom: u.bbox.top / dpr + 300,
    })

    renderWithChart(<Popover uiName="default" />, { chart })

    expect(screen.queryByTestId("drop")).toBeNull()

    act(() => {
      u.over.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 400, clientY: 150, bubbles: true })
      )
    })

    expect(screen.queryByTestId("drop")).not.toBeNull()

    act(() => {
      u.over.dispatchEvent(
        new MouseEvent("mouseout", { clientX: 400, clientY: 150, bubbles: true })
      )
    })

    expect(screen.queryByTestId("drop")).toBeNull()

    teardown()
  })

  it("positions the hover Popover at the cursor when the chart is offset in the page", () => {
    const { chart, instance, u, teardown } = mountLine()
    chart.getUI = () => instance

    const dpr = u.pxRatio || 1
    const chartLeft = 500
    const chartTop = 200
    u.over.getBoundingClientRect = () => ({
      left: chartLeft + u.bbox.left / dpr,
      top: chartTop + u.bbox.top / dpr,
      width: 800,
      height: 300,
      right: chartLeft + u.bbox.left / dpr + 800,
      bottom: chartTop + u.bbox.top / dpr + 300,
    })

    renderWithChart(<Popover uiName="default" />, { chart })

    act(() => {
      u.over.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 640, clientY: 360, bubbles: true })
      )
    })

    const drop = screen.queryByTestId("drop")
    expect(drop).not.toBeNull()
    expect(drop.style.transform).toBe("translate3d(640px, 360px, 0)")

    teardown()
  })
})

describe("uplotChart crosshair overlay (separate canvas, no main redraw)", () => {
  const withOverlayPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
    chart.getClosestRow = tsMs => chart.getPayload().data.findIndex(row => row[0] === tsMs)
  }

  const mount = async (chartType, attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType,
        after: 1617946860,
        before: 1617946870,
        min: 10,
        max: 31,
        ...attributes,
      },
    })
    withOverlayPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      chart,
      instance,
      element,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("does not redraw the stacked main canvas when hoverX changes", async () => {
    const { chart, u, teardown } = await mount("stacked")

    const redrawSpy = jest.spyOn(u, "redraw")
    chart.updateAttribute("hoverX", [1617946865000])

    expect(redrawSpy).not.toHaveBeenCalled()

    redrawSpy.mockRestore()
    teardown()
  })

  it("draws the line crosshair on the overlay canvas, not the main canvas", async () => {
    const { chart, u, element, teardown } = await mount("line")

    const octx = element.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const overlayLineToSpy = jest.spyOn(octx, "lineTo")
    const overlayArcSpy = jest.spyOn(octx, "arc")
    const mainArcSpy = jest.spyOn(u.ctx, "arc")

    chart.updateAttribute("hoverX", [1617946865000])

    expect(overlayLineToSpy).toHaveBeenCalled()
    expect(overlayArcSpy).toHaveBeenCalledTimes(3)
    expect(mainArcSpy).not.toHaveBeenCalled()

    overlayLineToSpy.mockRestore()
    overlayArcSpy.mockRestore()
    mainArcSpy.mockRestore()
    teardown()
  })

  it("sizes the overlay backing store to match the main canvas once uPlot converges", async () => {
    const { u, element, teardown } = await mount("line")

    const overlay = element.querySelector(".netdata-crosshair-overlay")

    expect(overlay.width).toBe(u.ctx.canvas.width)
    expect(overlay.height).toBe(u.ctx.canvas.height)

    teardown()
  })

  it("draws the crosshair at the converged x position after a render shifts the window", async () => {
    const { chart, instance, element, u, teardown } = await mount("line")

    chart.updateAttribute("clickX", [1617946865000, null])
    await Promise.resolve()
    await Promise.resolve()

    chart.getPayload = () => ({
      data: [
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
        [1617946875000, 13, 19, 29],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.updateAttributes({ after: 1617946865, before: 1617946875 })

    const octx = element.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const moveToSpy = jest.spyOn(octx, "moveTo")

    instance.render()
    await Promise.resolve()
    await Promise.resolve()

    const expectedX = u.valToPos(1617946865, "x", true)
    const drawnX = moveToSpy.mock.calls.map(call => call[0])

    expect(drawnX).toContain(expectedX)

    moveToSpy.mockRestore()
    teardown()
  })

  it("skips the clicked line and dots when the clicked time is outside the visible window", async () => {
    const { chart, element, teardown } = await mount("line")
    makeGetClosestRow(chart)

    const octx = element.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const lineToSpy = jest.spyOn(octx, "lineTo")
    const arcSpy = jest.spyOn(octx, "arc")

    chart.updateAttribute("clickX", [1617946800000, null])

    expect(lineToSpy).not.toHaveBeenCalled()
    expect(arcSpy).not.toHaveBeenCalled()

    lineToSpy.mockRestore()
    arcSpy.mockRestore()
    teardown()
  })

  it("re-renders the overlay crosshair dots when staticValueRange rescales the y-axis", async () => {
    const { chart, element, teardown } = await mount("line")

    chart.updateAttribute("hoverX", [1617946865000])

    const octx = element.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const overlayArcSpy = jest.spyOn(octx, "arc")

    chart.updateAttribute("staticValueRange", [0, 100])

    expect(overlayArcSpy).toHaveBeenCalled()

    overlayArcSpy.mockRestore()
    teardown()
  })
})

describe("uplotChart hover dots (dygraph highlight-circle parity)", () => {
  const mountLine = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        after: 1617946860,
        before: 1617946870,
        min: 10,
        max: 31,
        ...attributes,
      },
    })
    withLoadedPayload(chart)
    chart.getClosestRow = tsMs => chart.getPayload().data.findIndex(row => row[0] === tsMs)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      sdk,
      chart,
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("plots one filled dot per visible dimension at the hovered row, at radius 4", async () => {
    const { chart, u, teardown } = await mountLine()

    const octx = u.root.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const arcSpy = jest.spyOn(octx, "arc")
    const fillSpy = jest.spyOn(octx, "fill")

    chart.updateAttribute("hoverX", [1617946865000])

    expect(arcSpy).toHaveBeenCalledTimes(3)
    expect(fillSpy).toHaveBeenCalled()
    expect(arcSpy.mock.calls[0][2]).toBe(4)

    arcSpy.mockRestore()
    fillSpy.mockRestore()
    teardown()
  })

  it("draws a dot for every dimension while no legend selection is active", async () => {
    const { chart, u, teardown } = await mountLine()
    chart.isDimensionVisible = () => false

    const octx = u.root.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const arcSpy = jest.spyOn(octx, "arc")
    chart.updateAttribute("hoverX", [1617946865000])

    expect(arcSpy).toHaveBeenCalledTimes(3)

    arcSpy.mockRestore()
    teardown()
  })

  it("draws no dots when hoverX is null", async () => {
    const { chart, u, teardown } = await mountLine()

    const octx = u.root.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const arcSpy = jest.spyOn(octx, "arc")
    chart.updateAttribute("hoverX", null)

    expect(arcSpy).not.toHaveBeenCalled()

    arcSpy.mockRestore()
    teardown()
  })

  it("plots the dots for the clicked row too", async () => {
    const { chart, u, teardown } = await mountLine()

    const octx = u.root.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const arcSpy = jest.spyOn(octx, "arc")
    chart.updateAttribute("clickX", [1617946860000])

    expect(arcSpy).toHaveBeenCalledTimes(3)

    arcSpy.mockRestore()
    teardown()
  })

  it("uses the smaller sparkline dot radius of 3", async () => {
    const { chart, u, teardown } = await mountLine({ sparkline: true })

    const octx = u.root.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const arcSpy = jest.spyOn(octx, "arc")
    chart.updateAttribute("hoverX", [1617946865000])

    expect(arcSpy).toHaveBeenCalledTimes(3)
    expect(arcSpy.mock.calls[0][2]).toBe(3)

    arcSpy.mockRestore()
    teardown()
  })

  it("draws no hover dots for a heatmap, matching the dygraph heatmap crosshair", async () => {
    const heatmapIds = ["0", "1", "2", "3", "4", "5", "6"]
    const heatmapRows = [
      [0, 0, 1, 0, 2, 0, 0],
      [0, 0, 0, 3, 1, 0, 0],
      [0, 0, 2, 0, 0, 0, 0],
    ]

    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "heatmap",
        context: "prometheus.test.histogram",
        groupBy: ["dimension"],
        selectedLegendDimensions: [],
        viewDimensions: {
          ids: heatmapIds,
          names: heatmapIds,
          priorities: heatmapIds.map((_, index) => index),
          units: heatmapIds.map(() => ""),
          contexts: heatmapIds.map(() => ""),
          grouped: ["dimension"],
        },
      },
    })

    await loadHeatmapPayload(chart, heatmapIds, heatmapRows, { timestamp: 1617946860000 })
    chart.getDateWindow = () => [1617946860000, 1617947750000]
    chart.formatXAxis = x => x.toString()
    chart.getThemeAttribute = () => "#333"

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    Object.defineProperty(element, "offsetWidth", { configurable: true, value: 800 })
    Object.defineProperty(element, "offsetHeight", { configurable: true, value: 300 })
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    const octx = u.root.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const arcSpy = jest.spyOn(octx, "arc")
    chart.updateAttribute("hoverX", [1617946860000])

    expect(arcSpy).not.toHaveBeenCalled()

    arcSpy.mockRestore()
    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart overlay z-order (drawClear behind series, dygraph underlay parity)", () => {
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

  const mountLine = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        after: 1617946860,
        before: 1617947760,
        min: 10,
        max: 31,
        ...attributes,
      },
    })
    withLoadedPayload(chart)
    chart.getClosestRow = tsMs => chart.getPayload().data.findIndex(row => row[0] === tsMs)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      sdk,
      chart,
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("registers overlays on drawClear and keeps crosshair/dots on draw for a normal frame", async () => {
    const { chart, instance, u, teardown } = await mountLine({
      firstEntry: 1617946865,
      error: false,
      overlays: { proceeded: { type: "proceeded" } },
    })

    const extensions = []
    const offExtension = instance.on("afterUnderlayCallback", () => extensions.push(true))
    u.hooks.drawClear.slice(0, -1).forEach(hook => hook(u))
    expect(extensions).toEqual([])
    u.hooks.drawClear[u.hooks.drawClear.length - 1](u)
    expect(extensions).toEqual([true])
    offExtension()
    expect(Array.isArray(u.hooks.draw)).toBe(true)
    expect(u.hooks.draw).not.toContain(u.hooks.drawClear[0])

    const octx = u.root.querySelector(".netdata-crosshair-overlay").getContext("2d")
    const overlayArcSpy = jest.spyOn(octx, "arc")
    const mainArcSpy = jest.spyOn(u.ctx, "arc")

    chart.updateAttribute("hoverX", [1617946865000])
    expect(overlayArcSpy).toHaveBeenCalledTimes(3)

    mainArcSpy.mockClear()
    u.hooks.drawClear.forEach(hook => hook(u))
    expect(mainArcSpy).not.toHaveBeenCalled()

    mainArcSpy.mockClear()
    u.hooks.draw.forEach(hook => hook(u))
    expect(mainArcSpy).not.toHaveBeenCalled()

    overlayArcSpy.mockRestore()
    mainArcSpy.mockRestore()
    teardown()
  })

  it("keeps overlays on drawClear with no draw hook for the framed-empty branch", async () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        after: 1617946860,
        before: 1617947760,
        outOfLimits: true,
        error: false,
        firstEntry: 1617946865,
        overlays: { proceeded: { type: "proceeded" } },
      },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    const u = instance.getUPlot()
    expect(u.series).toHaveLength(1)
    expect(Array.isArray(u.hooks.drawClear)).toBe(true)
    expect(u.hooks.draw).toHaveLength(1)

    const areas = []
    instance.on("overlayedAreaChanged:proceeded", () => areas.push(true))

    u.hooks.drawClear.forEach(hook => hook(u))
    await nextFrame()
    expect(areas.length).toBeGreaterThan(0)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("still emits overlayedAreaChanged through a real redraw of a normal frame", async () => {
    const { instance, u, teardown } = await mountLine({
      firstEntry: 1617946865,
      error: false,
      overlays: { proceeded: { type: "proceeded" } },
    })

    const areas = []
    instance.on("overlayedAreaChanged:proceeded", () => areas.push(true))

    u.redraw()
    await nextFrame()
    expect(areas.length).toBeGreaterThan(0)

    teardown()
  })
})

describe("uplotChart y-axis label width + font size (dygraph parity)", () => {
  const mountLine = attributes => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", ...attributes },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("derives the y-axis size from a configured yAxisLabelWidth", () => {
    const { u, teardown } = mountLine({ yAxisLabelWidth: 120 })

    expect(u.axes[1].size(u, null, 1, 0)).toBe(120)

    teardown()
  })

  it("derives the y-axis label font size from a configured axisLabelFontSize", () => {
    const { u, teardown } = mountLine({ axisLabelFontSize: 16 })

    expect(u.axes[1].font[2]).toBe(16)
    expect(u.axes[1].font[0]).toContain("IBM Plex Sans")

    teardown()
  })

  it("falls back to the default size and font when both attributes are unset", () => {
    const { u, teardown } = mountLine({ yAxisLabelWidth: null, axisLabelFontSize: null })

    expect(u.axes[1].size(u, null, 1, 0)).toBe(60)
    expect(u.axes[1].font[2]).toBe(11)

    teardown()
  })
})

describe("uplotChart y-axis gutter under the modern flavour", () => {
  const mountLine = attributes => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", ...attributes },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const measure = (u, text) => {
    const ctx = document.createElement("canvas").getContext("2d")
    ctx.font = u.axes[1].font[0]
    return ctx.measureText(text).width
  }

  const gutterFor = (u, labels) => u.axes[1].size(u, labels, 1, 0)

  it("treats the shipped yAxisLabelWidth as unset", () => {
    expect(initialAttributes.yAxisLabelWidth).toBe(68)
  })

  it("lays out a narrower gutter than the default for short labels", () => {
    const modern = mountLine({ designFlavour: "modern" })
    const classic = mountLine({})

    expect(classic.u.axes[1]._size).toBe(initialAttributes.yAxisLabelWidth)
    expect(modern.u.axes[1]._size).toBeLessThan(classic.u.axes[1]._size)
    expect(gutterFor(modern.u, ["0", "5", "10"])).toBe(24)

    modern.teardown()
    classic.teardown()
  })

  it("widens the gutter to the widest label plus the axis gap", () => {
    const { u, teardown } = mountLine({ designFlavour: "modern" })
    const wide = "x".repeat(40)

    expect(gutterFor(u, ["1", wide, null])).toBe(Math.ceil(measure(u, wide) + u.axes[1].gap))
    expect(gutterFor(u, ["1", wide])).toBeGreaterThan(gutterFor(u, ["1", "x".repeat(20)]))

    teardown()
  })

  it("caps the gutter at the default width", () => {
    const { u, teardown } = mountLine({ designFlavour: "modern" })

    expect(gutterFor(u, ["x".repeat(200)])).toBe(68)
    expect(gutterFor(u, null)).toBe(24)

    teardown()
  })

  it("keeps an explicitly configured yAxisLabelWidth", () => {
    const { u, teardown } = mountLine({ designFlavour: "modern", yAxisLabelWidth: 20 })

    expect(gutterFor(u, ["x".repeat(40)])).toBe(20)
    expect(u.axes[1]._size).toBe(20)

    teardown()
  })

  it("keeps the fixed width under the default and minimal flavours", () => {
    ;["default", "minimal"].forEach(designFlavour => {
      const { u, teardown } = mountLine({ designFlavour })

      expect(gutterFor(u, ["0"])).toBe(68)
      expect(gutterFor(u, ["x".repeat(200)])).toBe(68)
      expect(u.axes[1]._size).toBe(68)

      teardown()
    })
  })
})

describe("uplotChart y-axis per-tick unit selection (dygraph parity)", () => {
  const withUnitPayload = (chart, unit) => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20, 30],
        [1617946865000, 12, 18, 28],
        [1617946870000, 11, 22, 31],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getDimensionUnit = () => unit
  }

  const mountUnit = unit => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", units: [unit] },
    })
    withUnitPayload(chart, unit)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      chart,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const unitToken = label => String(label).trim().split(/\s+/).pop()

  it("computes per-tick unitAttributes from the tick-local value range, matching dygraph", () => {
    const { chart, u, teardown } = mountUnit("By")
    const dimensionId = "load1"
    const step = 268435456
    const splits = [0, step, step * 2, step * 3, step * 4]

    const spy = jest.spyOn(chart, "getUnitAttributesForValue")
    const labels = u.axes[1].values(u, splits)
    expect(spy).toHaveBeenCalledTimes(splits.length)

    splits.forEach(value =>
      expect(spy).toHaveBeenCalledWith(
        value,
        expect.objectContaining({ dimensionId, min: value, max: value + step })
      )
    )

    labels.forEach((label, index) => {
      const value = splits[index]
      const unitAttributes = chart.getUnitAttributesForValue(value, {
        dimensionId,
        min: value,
        max: value + step,
      })
      expect(label).toBe(chart.getConvertedValueWithUnit(value, { dimensionId, unitAttributes }))
    })

    spy.mockRestore()
    teardown()
  })

  it("selects different units across ticks that span unit boundaries", () => {
    const { u, teardown } = mountUnit("By")
    const step = 268435456
    const splits = [0, step, step * 2, step * 3, step * 4]

    const labels = u.axes[1].values(u, splits)
    const distinctUnits = new Set(labels.map(unitToken))

    expect(distinctUnits.size).toBeGreaterThan(1)

    teardown()
  })
})

describe("uplotChart duration-nice y-axis splits (dygraph parity)", () => {
  const durationSteps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 2700, 3600]

  const withDurationPayload = chart => {
    chart.getPayload = () => ({
      data: [
        [1617946860000, 60, 1800, 3600],
        [1617946865000, 120, 2400, 3000],
        [1617946870000, 90, 1200, 3300],
      ],
      labels: ["time", "load1", "load5", "load15"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
    chart.getVisibleDimensionIds = () => ["load1"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`
    chart.getDimensionUnit = () => "s"
  }

  const mountDuration = () => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", secondsAsTime: true, units: ["s"] },
    })
    withDurationPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("places y-axis splits on duration-nice boundaries for a seconds axis", () => {
    const { u, teardown } = mountDuration()

    const splits = u.axes[1].splits(u, 1, 0, 3600)
    expect(splits.length).toBeGreaterThan(1)

    const step = splits[1] - splits[0]
    expect(durationSteps).toContain(step)
    expect(splits[0]).toBe(0)

    for (let i = 1; i < splits.length; i++) {
      expect(splits[i] - splits[i - 1]).toBeCloseTo(step, 6)
    }

    teardown()
  })
})

describe("uplotChart render freshness contract (dygraph parity)", () => {
  const mountLoaded = () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return {
      sdk,
      chart,
      instance,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("returns true from render when mounted, loaded and unblocked", () => {
    const { instance, teardown } = mountLoaded()

    expect(instance.render()).toBe(true)

    teardown()
  })

  it("returns false from render while highlighting, panning or processing", () => {
    const { chart, instance, teardown } = mountLoaded()

    chart.updateAttribute("highlighting", true)
    expect(instance.render()).toBe(false)
    chart.updateAttribute("highlighting", false)

    chart.updateAttribute("panning", true)
    expect(instance.render()).toBe(false)
    chart.updateAttribute("panning", false)

    chart.updateAttribute("processing", true)
    expect(instance.render()).toBe(false)
    chart.updateAttribute("processing", false)

    teardown()
  })

  it("returns false from render before mount when there is no element", () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)

    expect(instance.render()).toBe(false)
  })

  it("stays stale after a blocked render and goes fresh once the block clears", () => {
    const { chart, instance, teardown } = mountLoaded()

    chart.updateAttribute("processing", true)
    instance.invalidateRender()
    expect(instance.renderIfStale(instance.render)).toBe(false)
    expect(instance.isRenderStale()).toBe(true)

    chart.updateAttribute("processing", false)
    expect(instance.renderIfStale(instance.render)).toBe(true)
    expect(instance.isRenderStale()).toBe(false)

    teardown()
  })
})

describe("uplotChart smooth line paths (dygraph bezier parity)", () => {
  const mount = async attributes => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        after: 1617946860,
        before: 1617946870,
        ...attributes,
      },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      chart,
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const lastIdx = u => u.data[0].length - 1

  it("wires a bezier-curve path builder for a non-stepped line chart", async () => {
    const { u, teardown } = await mount()

    const builder = u.series[1].paths
    expect(typeof builder).toBe("function")
    expect(u.series[1].paths).toBe(u.series[2].paths)

    const paths = builder(u, 1, 0, lastIdx(u))
    expect(paths.stroke.moveTo.mock.calls.length).toBeGreaterThan(0)
    expect(paths.stroke.bezierCurveTo.mock.calls.length).toBeGreaterThan(0)
    expect(paths.stroke.lineTo.mock.calls.length).toBe(0)

    teardown()
  })

  it("does not smooth a stepped line chart (straight steps, no beziers)", async () => {
    const line = await mount()
    const smoothBuilder = line.u.series[1].paths
    line.teardown()

    const { u, teardown } = await mount({ stepPlot: true })

    expect(u.series[1].paths).not.toBe(smoothBuilder)

    const paths = u.series[1].paths(u, 1, 0, lastIdx(u))
    expect(paths.stroke.bezierCurveTo.mock.calls.length).toBe(0)
    expect(paths.stroke.lineTo.mock.calls.length).toBeGreaterThan(0)

    teardown()
  })

  it("does not smooth a stacked chart (null path builder)", async () => {
    const { u, teardown } = await mount({ chartType: "stacked" })

    expect(u.series[1].paths()).toBeNull()

    teardown()
  })

  it("does not smooth an area chart (linear builder, no beziers)", async () => {
    const line = await mount()
    const smoothBuilder = line.u.series[1].paths
    line.teardown()

    const { u, teardown } = await mount({ chartType: "area" })

    expect(u.series[1].paths).not.toBe(smoothBuilder)

    const paths = u.series[1].paths(u, 1, 0, lastIdx(u))
    expect(paths.stroke.bezierCurveTo.mock.calls.length).toBe(0)

    teardown()
  })

  it("switches to the stepped builder when stepPlot turns on mid-session", async () => {
    const { chart, instance, u, teardown } = await mount()

    const smoothBuilder = u.series[1].paths
    const smoothPaths = smoothBuilder(u, 1, 0, lastIdx(u))
    expect(smoothPaths.stroke.bezierCurveTo.mock.calls.length).toBeGreaterThan(0)
    expect(smoothPaths.stroke.lineTo.mock.calls.length).toBe(0)

    chart.updateAttribute("stepPlot", true)
    await Promise.resolve()
    await Promise.resolve()

    const next = instance.getUPlot()
    expect(next.series[1].paths).not.toBe(smoothBuilder)

    const steppedPaths = next.series[1].paths(next, 1, 0, lastIdx(next))
    expect(steppedPaths.stroke.bezierCurveTo.mock.calls.length).toBe(0)
    expect(steppedPaths.stroke.lineTo.mock.calls.length).toBeGreaterThan(0)

    teardown()
  })

  it("restores the smooth builder when stepPlot turns off mid-session", async () => {
    const { chart, instance, u, teardown } = await mount({ stepPlot: true })

    const steppedBuilder = u.series[1].paths
    const steppedPaths = steppedBuilder(u, 1, 0, lastIdx(u))
    expect(steppedPaths.stroke.bezierCurveTo.mock.calls.length).toBe(0)
    expect(steppedPaths.stroke.lineTo.mock.calls.length).toBeGreaterThan(0)

    chart.updateAttribute("stepPlot", false)
    await Promise.resolve()
    await Promise.resolve()

    const next = instance.getUPlot()
    expect(next.series[1].paths).not.toBe(steppedBuilder)

    const smoothPaths = next.series[1].paths(next, 1, 0, lastIdx(next))
    expect(smoothPaths.stroke.bezierCurveTo.mock.calls.length).toBeGreaterThan(0)
    expect(smoothPaths.stroke.lineTo.mock.calls.length).toBe(0)

    teardown()
  })
})

describe("uplotChart short-chart plot area (dygraph interaction parity)", () => {
  const mountAtHeight = async (height, attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", ...attributes },
    })
    withLoadedPayload(chart)

    const hovered = []
    sdk.on("highlightHover", (c, x) => hovered.push(x))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = height
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      chart,
      hovered,
      element,
      u: instance.getUPlot(),
      instance,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("keeps a usable plot area on a short chart", async () => {
    const { u, teardown } = await mountAtHeight("52px")

    expect(u.bbox.height).toBeGreaterThan(0)

    teardown()
  })

  it("shrinks the x-axis budget instead of collapsing the plot on a short chart", async () => {
    const { u, teardown } = await mountAtHeight("30px")

    expect(u.axes[0]._size).toBeLessThan(16)
    expect(u.bbox.height).toBeGreaterThan(0)

    teardown()
  })

  it("still emits hover on a short chart", async () => {
    const { u, hovered, teardown } = await mountAtHeight("52px")

    u.setCursor({ left: 400, top: 10 }, true)
    expect(hovered.length).toBeGreaterThan(0)

    teardown()
  })

  it("gives a normal-height chart dygraph's vertical budget", async () => {
    const { u, instance, teardown } = await mountAtHeight("300px")

    expect(u.axes[0]._size).toBe(16)
    expect(instance.getPlotArea()).toEqual(
      expect.objectContaining({ top: 5, height: 300 - 5 - 16 })
    )

    teardown()
  })

  it("re-derives the vertical budget on resize", async () => {
    const { u, instance, element, teardown } = await mountAtHeight("300px")

    element.style.height = "40px"
    instance.trigger("resize")
    await Promise.resolve()
    await Promise.resolve()

    const { top, height } = instance.getPlotArea()

    expect(u.axes[0]._size).toBe(15)
    expect(top).toBe(5)
    expect(height).toBe(20)

    teardown()
  })

  it("gives a sparkline the whole element", async () => {
    const { instance, teardown } = await mountAtHeight("300px", { sparkline: true })

    expect(instance.getPlotArea()).toEqual(expect.objectContaining({ top: 0, height: 300 }))

    teardown()
  })
})

describe("uplotChart native cursor suppression (dygraph crosshair parity)", () => {
  const mount = async () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("draws no uPlot cursor lines, so only the themed overlay crosshair shows", async () => {
    const { u, teardown } = await mount()

    expect(u.over.querySelector(".u-cursor-x")).toBeNull()
    expect(u.over.querySelector(".u-cursor-y")).toBeNull()

    teardown()
  })

  it("draws no uPlot cursor points, so only the canvas hover dots show", async () => {
    const { u, teardown } = await mount()

    expect(u.over.querySelectorAll(".u-cursor-pt")).toHaveLength(0)

    teardown()
  })
})

describe("uplotChart stacked value range", () => {
  const mountStacked = async (chartType, rows, attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType, ...attributes },
    })
    chart.getPayload = () => ({ data: rows, labels: ["time", "a", "b"] })
    chart.getPayloadDimensionIds = () => ["a", "b"]
    chart.getVisibleDimensionIds = () => ["a", "b"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = v => `${v}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const positiveRows = [
    [1617946860000, 10, 20],
    [1617946865000, 12, 18],
  ]

  it("honours staticValueRange instead of returning the stack range", async () => {
    const { u, teardown } = await mountStacked("stacked", positiveRows, {
      staticValueRange: [0, 1000],
    })

    const [yMin, yMax] = u.scales.y.range(u, 0, 100)
    expect(yMin).toBeLessThan(0)
    expect(yMax).toBeGreaterThan(1000)
    expect(-yMin).toBeCloseTo(yMax - 1000)

    teardown()
  })

  it("spans the whole stack from zero", async () => {
    const { u, teardown } = await mountStacked("stacked", positiveRows)

    const [min, max] = u.scales.y.range(u, 0, 100)
    expect(min).toBeLessThanOrEqual(0)
    expect(max).toBeGreaterThanOrEqual(30)

    teardown()
  })

  it("diverges mixed-sign stacked bars around zero", async () => {
    const { u, teardown } = await mountStacked("stackedBar", [
      [1617946860000, 10, -20],
      [1617946865000, 12, -18],
    ])

    const [min, max] = u.scales.y.range(u, 0, 100)
    expect(min).toBeLessThanOrEqual(-20)
    expect(max).toBeGreaterThanOrEqual(12)

    teardown()
  })
})

describe("uplotChart degenerate value range (dygraph parity)", () => {
  const mountConstant = async (value, chartType = "line") => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType, min: value, max: value },
    })
    chart.getPayload = () => ({
      data: [
        [1617946860000, value],
        [1617946865000, value],
        [1617946870000, value],
      ],
      labels: ["time", "a"],
    })
    chart.getPayloadDimensionIds = () => ["a"]
    chart.getVisibleDimensionIds = () => ["a"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = v => `${v}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("centres a constant non-zero series instead of collapsing the scale", async () => {
    const { u, teardown } = await mountConstant(5)

    expect(u.scales.y.min).toBeLessThan(5)
    expect(u.scales.y.max).toBeGreaterThan(5)
    expect(Number.isFinite(u.valToPos(5, "y"))).toBe(true)

    teardown()
  })

  it("gives a constant all-zero series a plottable range", async () => {
    const { u, teardown } = await mountConstant(0)

    expect(u.scales.y.max).toBeGreaterThan(0)
    expect(Number.isFinite(u.valToPos(0, "y"))).toBe(true)

    teardown()
  })

  it.each(["multiBar", "stackedBar"])(
    "gives an all-zero %s series a plottable range",
    async chartType => {
      const { u, teardown } = await mountConstant(0, chartType)

      expect(u.scales.y.max).toBeGreaterThan(u.scales.y.min)
      expect(Number.isFinite(u.valToPos(0, "y"))).toBe(true)

      teardown()
    }
  )
})

describe("uplotChart auto y-range source (dygraph parity)", () => {
  it("ignores a valueRange that dygraph discards for grouped, non-avg aggregation", async () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        valueRange: [0, 100],
        groupBy: ["node"],
        aggregationMethod: "sum",
      },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    const [min, max] = u.scales.y.range(u, 10, 31)

    expect(max).toBeLessThan(40)
    expect(min).toBeGreaterThan(-10)

    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart series focus (dygraph parity)", () => {
  it("does not fade non-hovered series, matching highlightSeriesBackgroundAlpha 1", async () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    expect(u.focus.alpha).toBe(1)

    u.setSeries(1, { focus: true })
    const dataSeriesAlphas = u.series.slice(1).map(series => series.alpha)
    expect(dataSeriesAlphas).toEqual(dataSeriesAlphas.map(() => 1))

    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart modern legend focus", () => {
  const mountFocus = async designFlavour => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "line", designFlavour },
    })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const alphas = () =>
      instance
        .getUPlot()
        .series.slice(1)
        .map(series => series.alpha)
    const cleanup = () => {
      instance.unmount()
      document.body.removeChild(element)
    }

    return { chart, instance, alphas, cleanup }
  }

  it("dims every series but the focused one under the modern flavour", async () => {
    const { chart, alphas, cleanup } = await mountFocus("modern")

    chart.updateAttribute("focusedDimensionId", "load5")
    expect(alphas()).toEqual([0.15, 1, 0.15])

    chart.updateAttribute("focusedDimensionId", null)
    expect(alphas()).toEqual([1, 1, 1])

    cleanup()
  })

  it("keeps the focus across a rebuild", async () => {
    const { chart, alphas, cleanup } = await mountFocus("modern")

    chart.updateAttribute("focusedDimensionId", "load1")
    chart.updateAttribute("stepPlot", true)
    expect(alphas()).toEqual([1, 0.15, 0.15])

    cleanup()
  })

  it("ignores the focus outside the modern flavour", async () => {
    const { chart, alphas, cleanup } = await mountFocus("default")

    chart.updateAttribute("focusedDimensionId", "load5")
    expect(alphas()).toEqual([1, 1, 1])

    cleanup()
  })
})

describe("uplotChart gesture teardown", () => {
  const mountPannable = async () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        navigation: "pan",
        after: 1617946860,
        before: 1617946870,
      },
    })
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10],
        [1617946865000, 12],
        [1617946870000, 11],
      ],
      labels: ["time", "load1"],
    })
    chart.getPayloadDimensionIds = () => ["load1"]
    chart.getVisibleDimensionIds = () => ["load1"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const events = []
    sdk.on("panStart", () => events.push("panStart"))
    sdk.on("panEnd", () => events.push("panEnd"))

    const startPan = () => {
      instance
        .getUPlot()
        .over.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, clientY: 100, button: 0 }))
      document.dispatchEvent(new MouseEvent("mousemove", { clientX: 200, clientY: 100 }))
    }

    return {
      sdk,
      chart,
      instance,
      events,
      startPan,
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("ends an in-flight pan through panEnd when the chart rebuilds", async () => {
    const { chart, events, startPan, teardown } = await mountPannable()

    startPan()
    expect(chart.getAttribute("panning")).toBe(true)

    chart.updateAttribute("theme", "dark")

    expect(events).toEqual(["panStart", "panEnd"])
    expect(chart.getAttribute("panning")).toBe(false)
    expect(chart.getAttribute("enabledHover")).toBe(true)

    teardown()
  })

  it("clears pan state without emitting panEnd when the chart unmounts", async () => {
    const { chart, instance, events, startPan } = await mountPannable()

    startPan()
    instance.unmount()

    expect(events).toEqual(["panStart"])
    expect(chart.getAttribute("panning")).toBe(false)
    expect(chart.getAttribute("enabledHover")).toBe(true)
  })

  it("renders again after being unmounted mid-pan", async () => {
    const { instance, startPan } = await mountPannable()

    startPan()
    instance.unmount()

    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    expect(instance.getUPlot()).not.toBeNull()
    expect(instance.getXAxisRange()).not.toBeNull()

    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart series styling (dygraph parity)", () => {
  const mountStyled = async (chartType, data, dims, attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType,
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946875,
        ...attributes,
      },
    })
    chart.getPayload = () => ({ data, labels: ["time", ...dims] })
    chart.getPayloadDimensionIds = () => dims
    chart.getVisibleDimensionIds = () => dims
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      chart,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const lineRows = [
    [1617946860000, 10],
    [1617946865000, 12],
    [1617946870000, 11],
  ]

  it("strokes line and area edges at 2px", async () => {
    const line = await mountStyled("line", lineRows, ["a"])
    expect(line.u.series[1].width).toBe(2)
    line.teardown()

    const area = await mountStyled("area", lineRows, ["a"])
    expect(area.u.series[1].width).toBe(2)
    area.teardown()
  })

  it("marks samples adjacent to a gap and leaves the series edges alone", async () => {
    const { u, teardown } = await mountStyled(
      "line",
      [
        [1617946860000, 10],
        [1617946865000, null],
        [1617946870000, 12],
        [1617946875000, 13],
      ],
      ["a"]
    )

    expect(u.series[1].points.show(u, 1)).toBe(false)
    expect(u.series[1].points.filter(u, 1)).toEqual([0, 2])

    teardown()
  })

  it("draws no gap markers when the series has no gaps", async () => {
    const { u, teardown } = await mountStyled("line", lineRows, ["a"])

    expect(u.series[1].points.filter(u, 1)).toBeNull()

    teardown()
  })

  it("outlines bars with a darkened stroke", async () => {
    const { u, teardown } = await mountStyled("multiBar", lineRows, ["a"])

    const strokeSpy = jest.spyOn(u.ctx, "strokeRect")
    u.redraw()

    expect(strokeSpy).toHaveBeenCalled()
    expect(u.ctx.strokeStyle).not.toBe("#3366cc")

    strokeSpy.mockRestore()
    teardown()
  })
})

describe("uplotChart mount lifecycle", () => {
  const makeUnloaded = (attributes = {}) =>
    makeTestChart({
      attributes: { loaded: false, chartType: "line", chartLibrary: "uplot", ...attributes },
    })

  const attach = () => {
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    return element
  }

  it("mounts once even while the chart is still loading", () => {
    const { sdk, chart } = makeUnloaded()
    const mounts = []
    sdk.on("mountChartUI", () => mounts.push(true))

    const instance = uplotChart(sdk, chart)
    const element = attach()

    instance.mount(element)
    instance.mount(element)

    expect(instance.getUPlot()).toBeNull()
    expect(mounts).toHaveLength(1)

    instance.unmount()
    document.body.removeChild(element)
  })

  it("ignores unmount on an instance that never mounted", () => {
    const { sdk, chart } = makeUnloaded()
    const unmounts = []
    sdk.on("unmountChartUI", () => unmounts.push(true))

    uplotChart(sdk, chart).unmount()

    expect(unmounts).toHaveLength(0)
  })

  it("survives a theme change after unmount", () => {
    const { sdk, chart } = makeUnloaded()
    const instance = uplotChart(sdk, chart)
    const element = attach()

    instance.mount(element)
    instance.mount(element)
    instance.unmount()

    expect(() => chart.updateAttribute("theme", "dark")).not.toThrow()

    document.body.removeChild(element)
  })

  it("emits highlightEnd from an empty chart", async () => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        navigation: "select",
        after: 1617946860,
        before: 1617946870,
      },
    })
    chart.getPayload = () => ({ data: [], labels: [] })
    chart.getPayloadDimensionIds = () => []
    chart.getThemeAttribute = () => "#E4E8E8"

    const instance = uplotChart(sdk, chart)
    const element = attach()
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    expect(u).not.toBeNull()
    expect(u.series).toHaveLength(1)

    const ranges = []
    sdk.on("highlightEnd", (c, range) => ranges.push(range))

    u.setSelect({ left: 100, top: 0, width: 200, height: 200 }, true)

    expect(ranges).toHaveLength(1)

    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart interaction hygiene (dygraph parity)", () => {
  const mountInteractive = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
        ...attributes,
      },
    })
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20],
        [1617946865000, 12, 18],
        [1617946870000, 11, 22],
      ],
      labels: ["time", "load1", "load5"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5"]
    chart.getVisibleDimensionIds = () => ["load1", "load5"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      sdk,
      chart,
      instance,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const touchEventWith = (type, xs) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const touches = xs.map(x => ({ clientX: x, clientY: 100, pageX: x, pageY: 100 }))
    event.touches = type === "touchend" ? [] : touches
    event.changedTouches = touches
    return event
  }

  it("emits one hover per row, not per pixel", async () => {
    const { sdk, u, teardown } = await mountInteractive()

    const hovers = []
    sdk.on("highlightHover", (c, timestamp) => hovers.push(timestamp))

    for (let left = 300; left < 320; left++) u.setCursor({ left, top: 100 }, true)

    expect(hovers.length).toBeGreaterThan(0)
    expect(new Set(hovers).size).toBe(hovers.length)

    teardown()
  })

  it("re-emits when the row is unchanged but the hovered dimension changes", async () => {
    const { sdk, chart, u, teardown } = await mountInteractive()

    const hovers = []
    sdk.on("highlightHover", (c, timestamp, dimensionId) => hovers.push(dimensionId))

    u.setCursor({ left: 300, top: u.valToPos(20, "y") }, true)
    u.setCursor({ left: 300, top: u.valToPos(12, "y") }, true)

    expect(new Set(hovers).size).toBeGreaterThan(1)
    expect(chart.getAttribute("chartType")).toBe("line")

    teardown()
  })

  it("ignores a double click when navigation is disabled", async () => {
    const { chart, u, teardown } = await mountInteractive({ enabledNavigation: false })

    const resets = []
    chart.resetNavigation = () => resets.push(true)

    u.over.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))

    expect(resets).toHaveLength(0)

    teardown()
  })

  it("zooms the x range about the pinch midpoint on a two-finger gesture", async () => {
    const { u, teardown } = await mountInteractive({ before: 1617946860 + 600 })

    const span = u.scales.x.max - u.scales.x.min

    u.over.dispatchEvent(touchEventWith("touchstart", [300, 500]))
    u.over.dispatchEvent(touchEventWith("touchmove", [200, 600]))
    await Promise.resolve()
    await Promise.resolve()

    expect(u.scales.x.max - u.scales.x.min).toBeLessThan(span)

    u.over.dispatchEvent(touchEventWith("touchend", []))
    teardown()
  })

  it("does not pan with the remaining finger after one finger lifts from a pinch", async () => {
    const { u, teardown } = await mountInteractive({ before: 1617946860 + 600 })

    u.over.dispatchEvent(touchEventWith("touchstart", [300, 500]))
    u.over.dispatchEvent(touchEventWith("touchmove", [200, 600]))
    await Promise.resolve()
    await Promise.resolve()
    const pinched = [u.scales.x.min, u.scales.x.max]

    const lift = touchEventWith("touchend", [])
    lift.touches = [{ clientX: 600, clientY: 100, pageX: 600, pageY: 100 }]
    u.over.dispatchEvent(lift)
    const move = touchEventWith("touchmove", [])
    move.touches = [{ clientX: 100, clientY: 100, pageX: 100, pageY: 100 }]
    u.over.dispatchEvent(move)
    await Promise.resolve()
    await Promise.resolve()

    expect([u.scales.x.min, u.scales.x.max]).toEqual(pinched)

    u.over.dispatchEvent(touchEventWith("touchend", []))
    teardown()
  })

  it("does not pan while pinching", async () => {
    const { sdk, u, teardown } = await mountInteractive()

    const pans = []
    sdk.on("panStart", () => pans.push(true))

    u.over.dispatchEvent(touchEventWith("touchstart", [300, 500]))
    u.over.dispatchEvent(touchEventWith("touchmove", [280, 520]))

    expect(pans).toHaveLength(0)

    u.over.dispatchEvent(touchEventWith("touchend", []))
    teardown()
  })

  it("prevents the default on every touch event it handles", async () => {
    const { u, teardown } = await mountInteractive()

    const start = touchEventWith("touchstart", [300])
    u.over.dispatchEvent(start)
    expect(start.defaultPrevented).toBe(true)

    const end = touchEventWith("touchend", [])
    u.over.dispatchEvent(end)
    expect(end.defaultPrevented).toBe(true)

    teardown()
  })

  it("leaves a wheel over the axis gutter to the page", async () => {
    const { u, teardown } = await mountInteractive()

    u.setCursor({ left: -10, top: 100 }, true)

    const wheel = new WheelEvent("wheel", { deltaY: 120, shiftKey: true, cancelable: true })
    u.over.dispatchEvent(wheel)

    expect(wheel.defaultPrevented).toBe(false)

    teardown()
  })
})

describe("uplotChart anomaly axis badge", () => {
  const mountBadged = async (attributes = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
        ...attributes,
      },
    })
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10],
        [1617946865000, 12],
        [1617946870000, 11],
      ],
      labels: ["time", "load1"],
    })
    chart.getPayloadDimensionIds = () => ["load1"]
    chart.getVisibleDimensionIds = () => ["load1"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      chart,
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const countPathFills = u => {
    const spy = jest.spyOn(u.ctx, "fill")
    u.redraw()
    const calls = spy.mock.calls.filter(([shape]) => shape instanceof Path2D)
    spy.mockRestore()
    return calls
  }

  it("fills the badge inside the y-axis gutter", async () => {
    const { u, teardown } = await mountBadged({ showAnomalies: true })

    const calls = countPathFills(u)

    expect(calls).toHaveLength(1)
    expect(calls[0][1]).toBe("evenodd")

    teardown()
  })

  it("draws no badge when anomalies are off", async () => {
    const { u, teardown } = await mountBadged({ showAnomalies: false })

    expect(countPathFills(u)).toHaveLength(0)

    teardown()
  })

  it("draws no badge when the y axis is hidden", async () => {
    const { u, teardown } = await mountBadged({ showAnomalies: true, enabledYAxis: false })

    expect(countPathFills(u)).toHaveLength(0)

    teardown()
  })
})

describe("uplotChart dimension visibility (dygraph parity)", () => {
  const mountVisible = async ({ attributes = {}, visibleIds = [], color = "#3366CC" } = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType: "line",
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
        ...attributes,
      },
    })
    chart.getPayload = () => ({
      data: [
        [1617946860000, 10, 20],
        [1617946865000, 12, 18],
      ],
      labels: ["time", "load1", "load5"],
    })
    chart.getPayloadDimensionIds = () => ["load1", "load5"]
    chart.getVisibleDimensionIds = () => ["load1", "load5"]
    chart.isDimensionVisible = id => visibleIds.includes(id)
    chart.selectDimensionColor = () => color
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  it("shows every series while no legend selection exists", async () => {
    const { u, teardown } = await mountVisible({ visibleIds: [] })

    expect(u.series.slice(1).map(s => s.show)).toEqual([true, true])

    teardown()
  })

  it("hides the deselected series once a legend selection exists", async () => {
    const { u, teardown } = await mountVisible({
      attributes: { selectedLegendDimensions: ["load5"] },
      visibleIds: ["load5"],
    })

    expect(u.series.slice(1).map(s => s.show)).toEqual([false, true])

    teardown()
  })

  it("paints a sparkline whose dimension has no palette colour", async () => {
    const { u, teardown } = await mountVisible({
      attributes: { sparkline: true },
      visibleIds: [],
      color: null,
    })

    const series = u.series[1]
    const stroke = typeof series.stroke === "function" ? series.stroke(u, 1) : series.stroke
    const fill = typeof series.fill === "function" ? series.fill(u, 1) : series.fill

    expect(stroke).toBeTruthy()
    expect(fill).toBeTruthy()

    teardown()
  })

  it("shows a sparkline whose synthetic dimension is not in the visible set", async () => {
    const { u, teardown } = await mountVisible({
      attributes: { sparkline: true },
      visibleIds: [],
    })

    expect(u.series.slice(1).every(s => s.show)).toBe(true)

    teardown()
  })
})

describe("uplotChart y-axis labels stay inside the plot", () => {
  it("drops ticks the helper rounded past the scale range", async () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    withLoadedPayload(chart)

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    const { min, max } = u.scales.y
    const splits = u.axes[1]._splits

    expect(splits.length).toBeGreaterThan(0)
    splits.forEach(value => {
      expect(value).toBeGreaterThanOrEqual(min)
      expect(value).toBeLessThanOrEqual(max)
    })

    instance.unmount()
    document.body.removeChild(element)
  })
})

describe("uplotChart modern y-axis labels", () => {
  const mountWave = async (unit, { center, amplitude }, attributes = {}) => {
    const payload = makePayload({
      context: "axis.values",
      title: "Axis",
      unit,
      dimensions: [{ id: "value", values: makeWave({ center, amplitude }) }],
    })
    const { after, before } = payload.view
    const { sdk, chart } = makeTestChart({
      attributes: { chartLibrary: "uplot", chartType: "line", after, before, ...attributes },
    })
    chart.doneFetch(payload)
    await new Promise(resolve => setTimeout(resolve, 0))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const u = instance.getUPlot()
    const splits = u.axes[1].splits(u, 1, u.scales.y.min, u.scales.y.max)
    const labels = u.axes[1].values(u, splits)
    instance.unmount()
    document.body.removeChild(element)

    return { splits, labels }
  }

  const percent = ["percentage", { center: 50, amplitude: 30 }]
  const bytes = ["By", { center: 600 * 1024 * 1024, amplitude: 400 * 1024 * 1024 }]
  const celsius = ["Cel", { center: 40, amplitude: 10 }]
  const minutes = ["s", { center: 1800, amplitude: 1500 }]
  const seconds = ["s", { center: 30, amplitude: 20 }]

  it("keeps the unit on every tick in the default flavour", async () => {
    const { labels } = await mountWave(...percent)

    expect(labels.length).toBeGreaterThan(1)
    labels.forEach(label => expect(label).toMatch(/^\d+ %$/))
  })

  it("keeps the unit on every tick in the minimal flavour", async () => {
    const { labels } = await mountWave(...percent, { designFlavour: "minimal" })

    labels.forEach(label => expect(label).toMatch(/^\d+ %$/))
  })

  it("drops the unit from ticks that read in the source unit", async () => {
    const { labels: defaults } = await mountWave(...percent)
    const { labels } = await mountWave(...percent, { designFlavour: "modern" })

    expect(labels).toEqual(defaults.map(label => label.replace(" %", "")))
  })

  it("drops the unit from seconds ticks and keeps the duration ones", async () => {
    const { labels: defaults } = await mountWave(...seconds, { secondsAsTime: true })
    const { labels } = await mountWave(...seconds, { designFlavour: "modern", secondsAsTime: true })

    expect(defaults.some(label => / s$/.test(label))).toBe(true)
    expect(labels).toEqual(defaults.map(label => label.replace(/ s$/, "")))
  })

  it("keeps the formatted duration on a duration axis", async () => {
    const { labels: defaults } = await mountWave(...minutes, { secondsAsTime: true })
    const { labels } = await mountWave(...minutes, { designFlavour: "modern", secondsAsTime: true })

    expect(labels).toEqual(defaults)
    labels.forEach(label => expect(label).toMatch(/^\d+m$/))
  })

  it("keeps the unit on ticks scaled away from the source unit", async () => {
    const { labels: defaults } = await mountWave(...bytes, { showAnomalies: false })
    const { labels } = await mountWave(...bytes, { designFlavour: "modern", showAnomalies: false })

    expect(labels).toEqual(defaults)
    expect(labels.some(label => / MiB$/.test(label))).toBe(true)
  })

  it("keeps the unit on ticks converted to another unit", async () => {
    const { labels } = await mountWave(...celsius, {
      designFlavour: "modern",
      temperature: "fahrenheit",
    })

    labels.forEach(label => expect(label).toMatch(/ °F$/))
  })
})

describe("uplotChart x-axis labels", () => {
  const after = 1617946800
  const hour = 3600
  const withSeconds = /^\d{2}:\d{2}:\d{2}$/
  const withoutSeconds = /^\d{2}:\d{2}$/

  const mountTimeline = async ({ before = after + hour, ...attributes } = {}) => {
    const { sdk, chart } = makeTestChart({
      attributes: { loaded: true, chartType: "stackedBar", after, before, ...attributes },
    })
    chart.getPayload = () => ({
      data: [
        [after * 1000, 1],
        [(after + hour / 2) * 1000, 2],
        [before * 1000, 3],
      ],
      labels: ["time", "requests"],
    })
    chart.getPayloadDimensionIds = () => ["requests"]
    chart.getVisibleDimensionIds = () => ["requests"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = () => "#3366CC"
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    Object.defineProperty(element, "offsetWidth", { value: 800 })
    Object.defineProperty(element, "offsetHeight", { value: 300 })
    document.body.appendChild(element)
    instance.mount(element)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    return {
      u: instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const measure = (u, text) => {
    const ctx = document.createElement("canvas").getContext("2d")
    ctx.font = u.axes[0].font[0]
    return ctx.measureText(text).width
  }

  const lastLabelRight = u => {
    const splits = u.axes[0]._splits
    const values = u.axes[0]._values
    const last = splits.length - 1
    return (
      u.bbox.left / (uPlot.pxRatio || 1) +
      u.valToPos(splits[last], "x") +
      measure(u, values[last]) / 2
    )
  }

  it("ships the x-axis options unset", () => {
    expect(initialAttributes.xAxisTimeStyle).toBe("medium")
    expect(initialAttributes.xAxisFitLastLabel).toBe(false)
  })

  it("keeps seconds on minute-spaced ticks by default", async () => {
    const { u, teardown } = await mountTimeline()

    expect(u.axes[0]._found[0]).toBeGreaterThanOrEqual(60)
    expect(u.axes[0]._values.length).toBeGreaterThan(1)
    u.axes[0]._values.forEach(label => expect(label).toMatch(withSeconds))

    teardown()
  })

  it("drops seconds with the short time style", async () => {
    const { u, teardown } = await mountTimeline({ xAxisTimeStyle: "short" })

    u.axes[0]._values.forEach(label => expect(label).toMatch(withoutSeconds))
    expect(u.axes[0].values(u, [after + 15, after + 45], 0, 80, 30)[0]).toMatch(withoutSeconds)

    teardown()
  })

  it("shows seconds only on sub-minute ticks with the auto time style", async () => {
    const { u, teardown } = await mountTimeline({ xAxisTimeStyle: "auto" })

    u.axes[0]._values.forEach(label => expect(label).toMatch(withoutSeconds))
    expect(u.axes[0].values(u, [after + 15, after + 45], 0, 80, 30)[0]).toMatch(withSeconds)
    expect(u.axes[0].values(u, [after, after + 60], 0, 80, 60)[0]).toMatch(withoutSeconds)

    teardown()
  })

  it("keeps the right padding and clips the last label by default", async () => {
    const { u, teardown } = await mountTimeline()

    expect(u._padding[1]).toBe(0)
    expect(lastLabelRight(u)).toBeGreaterThan(u.width)

    teardown()
  })

  it("pads the right edge to fit the last label when enabled", async () => {
    const { u, teardown } = await mountTimeline({ xAxisFitLastLabel: true })

    expect(u._padding[1]).toBeGreaterThan(0)
    expect(lastLabelRight(u)).toBeLessThanOrEqual(u.width)

    teardown()
  })

  it("adds no padding when the last label already fits", async () => {
    const before = after + hour + 290
    const fitted = await mountTimeline({ before, xAxisFitLastLabel: true })
    const plain = await mountTimeline({ before })

    expect(lastLabelRight(plain.u)).toBeLessThanOrEqual(plain.u.width)
    expect(fitted.u._padding[1]).toBe(0)
    expect(fitted.u.bbox).toEqual(plain.u.bbox)

    fitted.teardown()
    plain.teardown()
  })

  it("keeps a line chart layout unchanged when the last label already fits", async () => {
    const before = after + hour + 290
    const fitted = await mountTimeline({ before, chartType: "line", xAxisFitLastLabel: true })
    const plain = await mountTimeline({ before, chartType: "line" })

    expect(fitted.u._padding).toEqual(plain.u._padding)
    expect(fitted.u.bbox).toEqual(plain.u.bbox)

    fitted.teardown()
    plain.teardown()
  })

  it("keeps the live halo padding when the last label already fits", async () => {
    const live = { chartType: "line", designFlavour: "modern", legendMode: "live" }
    const before = after + hour + 290
    const { u, teardown } = await mountTimeline({ before, ...live, xAxisFitLastLabel: true })

    expect(u._padding[1]).toBe(8)

    teardown()
  })
})

describe("uplotChart bar fill styles", () => {
  const colors = { a: "#3366CC", b: "#DC3912" }
  const rows = [
    [1617946860000, 10, 5],
    [1617946865000, 12, 6],
    [1617946870000, 11, 4],
  ]

  const normalize = (prop, value) => {
    const ctx = document.createElement("canvas").getContext("2d")
    ctx[prop] = value
    return ctx[prop]
  }

  const mountBars = async (chartType, attributes = {}, data = rows) => {
    const { sdk, chart } = makeTestChart({
      attributes: {
        loaded: true,
        chartType,
        chartLibrary: "uplot",
        after: 1617946860,
        before: 1617946870,
        ...attributes,
      },
    })
    chart.getPayload = () => ({ data, labels: ["time", "a", "b"] })
    chart.getPayloadDimensionIds = () => ["a", "b"]
    chart.getVisibleDimensionIds = () => ["a", "b"]
    chart.isDimensionVisible = () => true
    chart.selectDimensionColor = id => colors[id]
    chart.getThemeAttribute = () => "#E4E8E8"
    chart.getConvertedValueWithUnit = value => `${value}`

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    return {
      chart,
      u: instance.getUPlot(),
      getU: () => instance.getUPlot(),
      teardown: () => (instance.unmount(), document.body.removeChild(element)),
    }
  }

  const redraw = async u => {
    u.redraw()
    await Promise.resolve()
  }

  const record = ctx => {
    const gradients = []
    const fills = []
    const rects = []
    const originals = {}
    const snapshot = () => ({
      fillStyle: ctx.fillStyle,
      strokeStyle: ctx.strokeStyle,
      lineWidth: ctx.lineWidth,
      shadowBlur: ctx.shadowBlur,
      shadowColor: ctx.shadowColor,
      globalAlpha: ctx.globalAlpha,
    })
    const wrap = (name, onCall = () => {}) => {
      const original = ctx[name]
      originals[name] = original
      ctx[name] = jest.fn((...args) => {
        const result = original.apply(ctx, args)
        onCall(args, result)
        return result
      })
      return ctx[name]
    }

    wrap("createLinearGradient", (args, gradient) => gradients.push({ args, gradient }))
    wrap("fill", () => fills.push(snapshot()))
    const fillRect = wrap("fillRect", args => rects.push({ args, ...snapshot() }))
    const strokeRect = wrap("strokeRect")

    return {
      gradients,
      fills,
      rects,
      fillRect,
      strokeRect,
      restore: () => Object.entries(originals).forEach(([name, fn]) => (ctx[name] = fn)),
      gradientFills: () => fills.filter(f => typeof f.fillStyle === "object"),
    }
  }

  it("ships solid bars without glow", () => {
    expect(initialAttributes.barFillStyle).toBe("solid")
    expect(initialAttributes.barGlowDimensionIds).toEqual([])
  })

  it.each(["multiBar", "stackedBar"])(
    "keeps the solid fill and darkened outline for %s by default",
    async chartType => {
      const { u, teardown } = await mountBars(chartType)
      const calls = record(u.ctx)
      await redraw(u)

      expect(calls.gradients).toHaveLength(0)
      expect(calls.fillRect).toHaveBeenCalledTimes(rows.length * 2)
      expect(calls.strokeRect).toHaveBeenCalledTimes(rows.length * 2)
      expect(calls.fills.filter(f => f.shadowBlur > 0)).toHaveLength(0)

      calls.restore()
      teardown()
    }
  )

  it.each([
    ["multiBar", "dark", 0.25],
    ["stackedBar", "dark", 0.25],
    ["multiBar", "default", 0.4],
    ["stackedBar", "default", 0.4],
  ])(
    "fills %s segments with a vertical gradient in the %s theme",
    async (chartType, theme, base) => {
      const { chart, u, teardown } = await mountBars(chartType, { theme })
      const calls = record(u.ctx)
      chart.updateAttribute("barFillStyle", "gradient")
      await Promise.resolve()

      expect(calls.strokeRect).not.toHaveBeenCalled()
      expect(calls.gradientFills()).toHaveLength(rows.length * 2)
      calls.gradients.forEach(({ args: [x0, y0, x1, y1] }) => {
        expect(x0).toBe(x1)
        expect(y1).toBeGreaterThan(y0)
      })

      const stops = calls.gradients.map(({ gradient }) => gradient.addColorStop.mock.calls)
      expect(stops).toContainEqual([
        [0, "rgba(51,102,204,0.8)"],
        [1, `rgba(51,102,204,${base})`],
      ])
      expect(stops).toContainEqual([
        [0, "rgba(220,57,18,0.8)"],
        [1, `rgba(220,57,18,${base})`],
      ])

      calls.restore()
      teardown()
    }
  )

  it("reuses cached gradients across redraws of the same geometry", async () => {
    const { u, teardown } = await mountBars("stackedBar", { barFillStyle: "gradient" })
    await redraw(u)
    const calls = record(u.ctx)
    await redraw(u)

    expect(calls.gradients).toHaveLength(0)
    expect(calls.fills.filter(f => typeof f.fillStyle !== "string")).toHaveLength(rows.length * 2)

    calls.restore()
    teardown()
  })

  it.each(["multiBar", "stackedBar"])(
    "draws a 1 device px top edge in the series colour on %s gradient bars",
    async chartType => {
      const { u, teardown } = await mountBars(chartType, { barFillStyle: "gradient" })
      const calls = record(u.ctx)
      await redraw(u)

      const edges = calls.rects.filter(rect => rect.args[3] === 1)
      expect(
        edges.filter(rect => rect.fillStyle === normalize("fillStyle", colors.a))
      ).toHaveLength(rows.length)
      expect(
        edges.filter(rect => rect.fillStyle === normalize("fillStyle", colors.b))
      ).toHaveLength(rows.length)

      calls.restore()
      teardown()
    }
  )

  it.each(["multiBar", "stackedBar"])(
    "glows only the listed dimensions on %s and resets the shadow after",
    async chartType => {
      const { u, teardown } = await mountBars(chartType, {
        barFillStyle: "gradient",
        barGlowDimensionIds: ["a"],
      })
      const calls = record(u.ctx)
      await redraw(u)

      const glows = calls.fills.filter(f => f.shadowBlur > 0)
      expect(glows).toHaveLength(rows.length)
      glows.forEach(glow => {
        expect(glow.shadowBlur).toBe(8 * (uPlot.pxRatio || 1))
        expect(glow.shadowColor).toBe(normalize("shadowColor", "rgba(51,102,204,0.4)"))
      })
      calls.gradientFills().forEach(f => expect(f.shadowBlur).toBe(0))
      expect(u.ctx.shadowBlur).toBe(0)

      calls.restore()
      teardown()
    }
  )

  it("glows listed dimensions with solid bars too", async () => {
    const { u, teardown } = await mountBars("stackedBar", { barGlowDimensionIds: ["b"] })
    const calls = record(u.ctx)
    await redraw(u)

    const glows = calls.fills.filter(f => f.shadowBlur > 0)
    expect(glows).toHaveLength(rows.length)
    glows.forEach(glow =>
      expect(glow.shadowColor).toBe(normalize("shadowColor", "rgba(220,57,18,0.4)"))
    )
    expect(u.ctx.shadowBlur).toBe(0)

    calls.restore()
    teardown()
  })

  it("creates one gradient per distinct bar geometry within a draw", async () => {
    const identical = Array.from({ length: 8 }, (_, index) => [1617946860000 + index * 5000, 10, 5])
    const { chart, u, teardown } = await mountBars("multiBar", {}, identical)
    const calls = record(u.ctx)
    chart.updateAttribute("barFillStyle", "gradient")
    await Promise.resolve()

    expect(calls.gradientFills()).toHaveLength(identical.length * 2)
    expect(calls.gradients).toHaveLength(2)

    calls.restore()
    teardown()
  })

  describe("gradient cache keeps output in step with the bars", () => {
    const xs = [1617946860000, 1617946865000, 1617946870000]
    const setBars = async (u, a, b) => {
      u.setData([xs, a, b])
      await Promise.resolve()
    }
    const signature = ({ args, gradient }) =>
      JSON.stringify([args, gradient.addColorStop.mock.calls])
    const gradientCount = async (u, change) => {
      const calls = record(u.ctx)
      await change()
      const signatures = new Set(calls.gradients.map(signature))
      const fills = calls.gradientFills().length
      calls.restore()
      return { count: signatures.size, fills }
    }
    const mountGradient = (chartType = "multiBar") =>
      mountBars(
        chartType,
        { barFillStyle: "gradient", theme: "default" },
        xs.map(x => [x, 10, 5])
      )

    it("creates nothing for an identical redraw", async () => {
      const { u, teardown } = await mountGradient()
      await redraw(u)

      const { count, fills } = await gradientCount(u, () => redraw(u))

      expect(count).toBe(0)
      expect(fills).toBe(6)
      teardown()
    })

    it("creates new gradients when the series colour changes", async () => {
      const { chart, u, teardown } = await mountGradient()
      await redraw(u)
      chart.selectDimensionColor = id => ({ a: "#00AA00", b: "#DC3912" })[id]

      const { count } = await gradientCount(u, () => redraw(u))

      expect(count).toBe(1)
      teardown()
    })

    it("creates new gradients when the theme changes", async () => {
      const { chart, u, teardown } = await mountGradient()
      const proto = Object.getPrototypeOf(u.ctx)
      const created = []
      const original = proto.createLinearGradient
      proto.createLinearGradient = function (...args) {
        const gradient = original.apply(this, args)
        created.push({ args, gradient })
        return gradient
      }
      chart.updateAttribute("theme", "dark")
      await Promise.resolve()
      await Promise.resolve()
      proto.createLinearGradient = original

      const dark = new Set(created.map(signature))
      expect(dark.size).toBe(2)
      expect([...dark].every(entry => entry.includes("0.25"))).toBe(true)
      teardown()
    })

    it("creates new gradients when a value changes the bar geometry", async () => {
      const { u, teardown } = await mountGradient()
      await redraw(u)

      const { count } = await gradientCount(u, () => setBars(u, [10, 10, 20], [5, 5, 5]))

      expect(count).toBe(1)
      teardown()
    })

    it("drops gradients for geometry that left the frame", async () => {
      const { u, teardown } = await mountGradient()
      await redraw(u)
      await setBars(u, [20, 20, 20], [5, 5, 5])

      const { count } = await gradientCount(u, () => setBars(u, [10, 10, 10], [5, 5, 5]))

      expect(count).toBe(1)
      teardown()
    })
  })

  it("rounds only the top segment of each gradient stack with roundRect", async () => {
    const { u, teardown } = await mountBars("stackedBar", { barFillStyle: "gradient" })
    const radius = 2 * (uPlot.pxRatio || 1)
    u.ctx.roundRect = jest.fn()
    await redraw(u)

    expect(u.ctx.roundRect).toHaveBeenCalledTimes(rows.length)
    u.ctx.roundRect.mock.calls.forEach(call => expect(call[4]).toEqual([radius, radius, 0, 0]))

    delete u.ctx.roundRect
    teardown()
  })

  it("rounds the top segment with curves when roundRect is unavailable", async () => {
    const { u, teardown } = await mountBars("stackedBar", { barFillStyle: "gradient" })
    const calls = record(u.ctx)
    const quadratic = jest.fn()
    const quadraticCurveTo = u.ctx.quadraticCurveTo
    u.ctx.quadraticCurveTo = quadratic
    u.ctx.roundRect = undefined
    await redraw(u)

    expect(quadratic).toHaveBeenCalledTimes(rows.length * 2)
    expect(calls.gradientFills()).toHaveLength(rows.length * 2)

    delete u.ctx.roundRect
    u.ctx.quadraticCurveTo = quadraticCurveTo
    calls.restore()
    teardown()
  })

  it("does not round grouped or solid bars", async () => {
    const grouped = await mountBars("multiBar", { barFillStyle: "gradient" })
    grouped.u.ctx.roundRect = jest.fn()
    await redraw(grouped.u)
    expect(grouped.u.ctx.roundRect).not.toHaveBeenCalled()
    grouped.teardown()

    const solid = await mountBars("stackedBar")
    solid.u.ctx.roundRect = jest.fn()
    await redraw(solid.u)
    expect(solid.u.ctx.roundRect).not.toHaveBeenCalled()
    solid.teardown()
  })

  it("dims unfocused gradient bars in the modern design", async () => {
    const { u, teardown } = await mountBars("stackedBar", {
      barFillStyle: "gradient",
      designFlavour: "modern",
      focusedDimensionId: "b",
    })
    const calls = record(u.ctx)
    await redraw(u)

    const alphas = calls.gradientFills().map(f => f.globalAlpha)
    expect(alphas.filter(alpha => alpha < 1)).toHaveLength(rows.length)
    expect(alphas.filter(alpha => alpha === 1)).toHaveLength(rows.length)

    calls.restore()
    teardown()
  })

  it("redraws when the bar fill style changes", async () => {
    const { chart, u, teardown } = await mountBars("stackedBar")
    const calls = record(u.ctx)
    chart.updateAttribute("barFillStyle", "gradient")
    await Promise.resolve()

    expect(calls.gradientFills().length).toBeGreaterThan(0)

    calls.restore()
    teardown()
  })
})

describe("uplotChart modern anomaly badge clearance", () => {
  const mountModern = async anomalyRate => {
    const payload = makePayload({
      context: "anomaly.cpu",
      title: "CPU",
      unit: "percentage",
      dimensions: [
        {
          id: "user",
          values: makeWave({ center: 50, amplitude: 30 }),
          anomalyRates: Array.from({ length: 97 }, (_, index) => (index === 40 ? anomalyRate : 0)),
        },
      ],
    })
    const { after, before } = payload.view
    const { sdk, chart } = makeTestChart({
      attributes: {
        chartLibrary: "uplot",
        chartType: "line",
        designFlavour: "modern",
        showAnomalies: true,
        after,
        before,
      },
    })
    chart.doneFetch(payload)
    await new Promise(resolve => setTimeout(resolve, 0))

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)
    await Promise.resolve()
    await Promise.resolve()

    const topPad = instance.getUPlot()._padding[0]
    const labelHalf = Math.ceil(chart.getAttribute("axisLabelFontSize") / 2)
    instance.unmount()
    document.body.removeChild(element)

    return { topPad, labelHalf }
  }

  it("keeps the top tick label below the badge when the window has anomalies", async () => {
    const { topPad, labelHalf } = await mountModern(42)

    expect(topPad - labelHalf).toBeGreaterThanOrEqual(anomalyBadgeHeight)
  })

  it("keeps the plain top padding on a calm window", async () => {
    const { topPad, labelHalf } = await mountModern(0)

    expect(topPad).toBe(labelHalf)
  })
})

describe("uplotChart colorOverrides", () => {
  const mountLine = () => {
    const { sdk, chart } = makeTestChart({ attributes: { loaded: true, chartType: "line" } })
    const selectDimensionColor = chart.selectDimensionColor
    withLoadedPayload(chart)
    chart.selectDimensionColor = selectDimensionColor

    const instance = uplotChart(sdk, chart)
    const element = document.createElement("div")
    element.style.width = "800px"
    element.style.height = "300px"
    document.body.appendChild(element)
    instance.mount(element)

    return { chart, instance, element }
  }

  const strokeOf = (instance, index) => {
    const { stroke } = instance.getUPlot().series[index]
    return typeof stroke === "function" ? stroke() : stroke
  }

  it("repaints with the override when colorOverrides changes", () => {
    const { chart, instance, element } = mountLine()
    const defaultStroke = strokeOf(instance, 1)

    chart.updateAttribute("colorOverrides", { load1: "#FFD400" })

    expect(defaultStroke).not.toBe("#FFD400")
    expect(strokeOf(instance, 1)).toBe("#FFD400")
    expect(strokeOf(instance, 2)).not.toBe("#FFD400")

    instance.unmount()
    document.body.removeChild(element)
  })

  it("repaints back to the default when it is cleared", () => {
    const { chart, instance, element } = mountLine()
    const defaultStroke = strokeOf(instance, 1)

    chart.updateAttribute("colorOverrides", { load1: "#FFD400" })
    expect(strokeOf(instance, 1)).toBe("#FFD400")

    chart.updateAttribute("colorOverrides", {})

    expect(strokeOf(instance, 1)).toBe(defaultStroke)

    instance.unmount()
    document.body.removeChild(element)
  })
})
