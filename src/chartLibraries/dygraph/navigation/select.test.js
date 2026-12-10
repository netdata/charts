import { makeTestChart } from "@jest/testUtilities"
import makeChartUI from "@/sdk/makeChartUI"
import makeDygraphWithoutLegend from "../makeDygraph"
import selectNavigation from "./select"

describe("select navigation", () => {
  let chartUI

  beforeEach(() => {
    chartUI = {
      sdk: {
        trigger: jest.fn(),
      },
      chart: {
        trigger: jest.fn(),
      },
      on: jest.fn(() => chartUI),
      off: jest.fn(() => chartUI),
    }
  })

  it("returns chartUI object from setup", () => {
    const result = selectNavigation(chartUI)
    expect(result).toBe(chartUI)
  })

  it("sets up mousedown event handler", () => {
    selectNavigation(chartUI)
    expect(chartUI.on).toHaveBeenCalledWith("mousedown", expect.any(Function))
  })
})

describe("select navigation with a real dygraph", () => {
  let dygraph
  let element

  beforeEach(() => {
    element = document.createElement("div")
    Object.defineProperties(element, {
      clientWidth: { value: 800 },
      clientHeight: { value: 400 },
    })
    element.style.padding = "0px"
    document.body.appendChild(element)
  })

  afterEach(() => {
    dygraph?.destroy()
    document.body.replaceChildren()
  })

  it("ends the highlight when the mouse is released outside the canvas", () => {
    const { sdk, chart } = makeTestChart({ attributes: { navigation: "select" } })
    const chartUI = makeChartUI(sdk, chart)
    selectNavigation(chartUI)
    const onEnd = []
    sdk.on("highlightEnd", () => onEnd.push(true))

    dygraph = makeDygraphWithoutLegend(
      element,
      [
        [0, 1],
        [1000, 2],
      ],
      {
        labels: ["time", "value"],
        legend: "never",
        interactionModel: {
          willDestroyContextMyself: true,
          mousedown: (...args) => chartUI.trigger("mousedown", ...args),
          mousemove: (...args) => chartUI.trigger("mousemove", ...args),
          mouseup: (...args) => chartUI.trigger("mouseup", ...args),
        },
      }
    )

    dygraph.mouseEventElement_.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    document.body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }))

    expect(onEnd).toHaveLength(1)
  })

  it("compares viewport rect with client coordinates when the page is scrolled", () => {
    const { sdk, chart } = makeTestChart({ attributes: { navigation: "select" } })
    const chartUI = makeChartUI(sdk, chart)
    selectNavigation(chartUI)
    let context

    dygraph = makeDygraphWithoutLegend(
      element,
      [
        [0, 1],
        [1000, 2],
      ],
      {
        labels: ["time", "value"],
        legend: "never",
        interactionModel: {
          willDestroyContextMyself: true,
          mousedown: (event, g, ctx) => {
            context = ctx
            chartUI.trigger("mousedown", event, g, ctx)
          },
          mousemove: (...args) => chartUI.trigger("mousemove", ...args),
        },
      }
    )
    dygraph.canvas_.getBoundingClientRect = () => ({
      left: 0,
      right: 800,
      top: 0,
      bottom: 400,
    })

    dygraph.mouseEventElement_.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    chartUI.trigger(
      "mousemove",
      { clientX: dygraph.getArea().x + 10, clientY: 50, pageX: 5000, pageY: 50 },
      dygraph,
      context
    )

    expect(context.zoomMoved).toBe(true)
  })
})
