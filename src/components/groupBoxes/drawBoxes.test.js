import { makeTestChart } from "@jest/testUtilities"
import drawBoxes from "./drawBoxes"

const runUpdate = update => {
  const steps = update(["a,b"], null)
  while (!steps.next().done);
}

const fillColors = boxes =>
  boxes
    .getElement()
    .getContext("2d")
    .__getEvents()
    .filter(event => event.type === "fillStyle")
    .map(event => String(event.props.value).toLowerCase())

describe("drawBoxes", () => {
  it("repaints with the colours of the current theme", () => {
    const { chart } = makeTestChart({ attributes: { min: 0, max: 100 } })
    chart.getRowDimensionValue = () => 0
    const boxes = drawBoxes(
      chart,
      document.createElement("canvas"),
      { onMouseenter: () => {}, onMouseout: () => {} },
      {}
    )

    runUpdate(boxes.update)
    chart.updateAttribute("theme", "dark")
    runUpdate(boxes.update)

    expect(fillColors(boxes).pop()).toBe("#000c18")
  })
})
