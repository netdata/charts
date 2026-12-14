import { makeTestChart } from "@jest/testUtilities"
import uplotChart from "../index"
import highlight from "./highlight"

const after = 1617946860
const before = 1617947760

const withLoadedPayload = chart => {
  chart.getPayload = () => ({
    data: [
      [after * 1000, 10, 20, 30],
      [(after + 5) * 1000, 12, 18, 28],
      [(after + 10) * 1000, 11, 22, 31],
    ],
    labels: ["time", "load1", "load5", "load15"],
  })
  chart.getPayloadDimensionIds = () => ["load1", "load5", "load15"]
  chart.getVisibleDimensionIds = () => ["load1", "load5", "load15"]
  chart.isDimensionVisible = () => true
  chart.selectDimensionColor = () => "#3366CC"
  chart.getConvertedValueWithUnit = value => `${value}`
}

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

const mountUplot = async (overlays, attributes = {}) => {
  const { sdk, chart } = makeTestChart({
    attributes: {
      loaded: true,
      chartType: "line",
      chartLibrary: "uplot",
      after,
      before,
      staticValueRange: [5, 40],
      overlays,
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
    teardown: () => (instance.unmount(), document.body.removeChild(element)),
  }
}

describe("uplot highlight overlay", () => {
  it("emits a positioned {from,to,width} area for a selection within the window", async () => {
    const { instance, teardown } = await mountUplot({
      highlight: { type: "highlight", range: [after + 60, after + 300] },
    })

    let area
    instance.on("overlayedAreaChanged:highlight", next => (area = next))

    highlight(instance, "highlight")
    await nextFrame()

    expect(area).toEqual({
      from: expect.any(Number),
      to: expect.any(Number),
      width: expect.any(Number),
    })
    expect(area.width).toBeGreaterThan(0)

    teardown()
  })

  it("reports x coordinates in element space, including the axis gutter", async () => {
    const { instance, teardown } = await mountUplot({
      highlight: { type: "highlight", range: [after, after + 300] },
    })

    let area
    instance.on("overlayedAreaChanged:highlight", next => (area = next))

    highlight(instance, "highlight")
    await nextFrame()

    const { left: plotLeft, width: plotWidth } = instance.getPlotArea()
    expect(plotLeft).toBeGreaterThan(0)

    expect(area.from).toBeCloseTo(plotLeft, 0)
    expect(area.to).toBeGreaterThan(plotLeft)
    expect(area.to).toBeLessThanOrEqual(plotLeft + plotWidth + 1)

    teardown()
  })

  it("emits a null area when the selection is out of the visible window", async () => {
    const { instance, teardown } = await mountUplot({
      highlight: { type: "highlight", range: [after - 9000, after - 8000] },
    })

    let called = false
    let area = "unset"
    instance.on("overlayedAreaChanged:highlight", next => {
      called = true
      area = next
    })

    highlight(instance, "highlight")
    await nextFrame()

    expect(called).toBe(true)
    expect(area).toBeUndefined()

    teardown()
  })

  it("emits a zero-width area on the window edge for an out-of-window range when rangeActions is a function", async () => {
    const { instance, teardown } = await mountUplot(
      { highlight: { type: "highlight", range: [after - 9000, after - 8000] } },
      { rangeActions: () => [] }
    )

    let area
    instance.on("overlayedAreaChanged:highlight", next => (area = next))

    highlight(instance, "highlight")
    await nextFrame()

    const { left: plotLeft } = instance.getPlotArea()
    expect(area.width).toBe(0)
    expect(area.from).toBeCloseTo(plotLeft, 0)

    teardown()
  })

  it("does not emit or throw when the range is missing", async () => {
    const { instance, teardown } = await mountUplot({
      highlight: { type: "highlight" },
    })

    let called = false
    instance.on("overlayedAreaChanged:highlight", () => (called = true))

    expect(() => highlight(instance, "highlight")).not.toThrow()
    await nextFrame()

    expect(called).toBe(false)

    teardown()
  })
  it("uses the same overrideable neutral edge and translucent fill", async () => {
    const { instance, teardown } = await mountUplot(
      {
        highlight: { type: "highlight", range: [after + 60, after + 300] },
      },
      { themeHighlightColor: ["#123456", "#abcdef"] }
    )
    const ctx = instance.getUPlot().ctx
    ctx.__clearEvents()
    highlight(instance, "highlight")
    const events = ctx.__getEvents()
    expect(
      events.filter(event => event.type === "strokeStyle").map(event => event.props.value)
    ).toContain("#123456")
    expect(
      events.filter(event => event.type === "fillStyle").map(event => event.props.value)
    ).toContain("rgba(18, 52, 86, 0.12)")
    teardown()
  })

  const edgeStroke = events => ({
    lineWidths: events.filter(event => event.type === "lineWidth").map(event => event.props.value),
    dashes: events.filter(event => event.type === "setLineDash").map(event => event.props.segments),
  })

  it("draws both edges as solid 2px grips when markRange is on", async () => {
    const { instance, teardown } = await mountUplot(
      { highlight: { type: "highlight", range: [after + 60, after + 300] } },
      { markRange: true }
    )
    const ctx = instance.getUPlot().ctx
    ctx.__clearEvents()
    highlight(instance, "highlight")

    expect(edgeStroke(ctx.__getEvents())).toEqual({ lineWidths: [2], dashes: [[]] })
    teardown()
  })

  it("keeps the dashed 1px edges when markRange is off", async () => {
    const { instance, teardown } = await mountUplot({
      highlight: { type: "highlight", range: [after + 60, after + 300] },
    })
    const ctx = instance.getUPlot().ctx
    ctx.__clearEvents()
    highlight(instance, "highlight")

    expect(edgeStroke(ctx.__getEvents())).toEqual({ lineWidths: [1], dashes: [[2, 7]] })
    teardown()
  })
})
