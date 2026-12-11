import { act } from "@testing-library/react"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import makeHeatPayload from "../../../fixtures/makeHeatPayload"
import GroupBox from "./groupBox"

const ids = count => Array.from({ length: count }, (_, index) => `g,box-${index}`)

const wait = ms =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms))
  })

const makeChart = async (attributes = {}) => {
  const { chart } = makeTestChart({
    mockData: makeHeatPayload(),
    attributes: {
      contextScope: ["modern.nodes.cpu"],
      chartLibrary: "groupBoxes",
      designFlavour: "default",
      ...attributes,
    },
  })
  await act(async () => {
    await chart.fetch()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  return chart
}

const pointerAt = (canvas, type, x, y) => {
  const event = new MouseEvent(type, { bubbles: true })
  Object.defineProperty(event, "offsetX", { value: x })
  Object.defineProperty(event, "offsetY", { value: y })
  act(() => {
    canvas.dispatchEvent(event)
  })
}

describe("GroupBox", () => {
  it("survives a refresh that delivers fewer dimensions than the hovered index", async () => {
    const chart = await makeChart()
    const { container, rerender } = renderWithChart(
      <GroupBox uiName="default" dimensions={ids(10)} groupLabel="g" />,
      { chart }
    )
    await wait(20)
    pointerAt(container.querySelector("canvas"), "mousemove", 4 * 17 + 1, 17 + 1)
    await wait(150)

    expect(() =>
      rerender(<GroupBox uiName="default" dimensions={ids(5)} groupLabel="g" />)
    ).not.toThrow()
  })
})
