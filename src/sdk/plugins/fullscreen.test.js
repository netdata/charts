import { makeTestChart } from "@jest/testUtilities"

describe("fullscreen plugin", () => {
  it("reactivates the other charts when the fullscreen chart is destroyed", () => {
    const { sdk, chart: a } = makeTestChart()
    const b = sdk.makeChart()
    sdk.appendChild(b)
    a.activate()
    b.activate()

    a.updateAttribute("fullscreen", true)
    expect(b.getAttribute("active")).toBe(false)

    a.destroy()

    expect(b.getAttribute("active")).toBe(true)
  })

  it("reactivates the other charts when fullscreen is turned off", () => {
    const { sdk, chart: a } = makeTestChart()
    const b = sdk.makeChart()
    sdk.appendChild(b)
    a.activate()
    b.activate()

    a.updateAttribute("fullscreen", true)
    a.updateAttribute("fullscreen", false)

    expect(b.getAttribute("active")).toBe(true)
  })
})
