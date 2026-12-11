import { makeTestChart } from "@jest/testUtilities"
import makeChartUI from "@/sdk/makeChartUI"
import makeDygraphWithoutLegend from "../makeDygraph"
import selectVerticalNavigation from "./selectVertical"

describe("selectVertical navigation with a real dygraph", () => {
  let dygraph
  let chartUI
  let sdk
  let context

  beforeEach(() => {
    const element = document.createElement("div")
    Object.defineProperties(element, {
      clientWidth: { value: 800 },
      clientHeight: { value: 400 },
    })
    element.style.padding = "0px"
    document.body.appendChild(element)

    const made = makeTestChart({ attributes: { navigation: "selectVertical" } })
    sdk = made.sdk
    chartUI = makeChartUI(sdk, made.chart)
    selectVerticalNavigation(chartUI)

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
          mouseup: (...args) => chartUI.trigger("mouseup", ...args),
        },
      }
    )
  })

  afterEach(() => {
    dygraph.destroy()
    document.body.replaceChildren()
  })

  it("ends the highlight when the mouse is released outside the canvas", () => {
    const ended = []
    sdk.on("highlightVerticalEnd", () => ended.push(true))

    dygraph.mouseEventElement_.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    document.body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }))

    expect(ended).toHaveLength(1)
  })

  it("compares viewport rect with client coordinates when the page is scrolled", () => {
    dygraph.canvas_.getBoundingClientRect = () => ({
      left: 0,
      right: 800,
      top: 0,
      bottom: 400,
    })

    dygraph.mouseEventElement_.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    chartUI.trigger(
      "mousemove",
      { clientX: 10, clientY: 50, pageX: 10, pageY: 1050 },
      dygraph,
      context
    )

    expect(context.zoomMoved).toBe(true)
  })
})
