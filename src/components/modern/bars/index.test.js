import { act, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import { makePayload } from "../../../../fixtures/makeWavePayload"
import ModernBars from "./index"

const rows = (first, rest) => [first, ...Array.from({ length: 96 }, () => rest)]

const payload = makePayload({
  context: "test.apps.cpu",
  title: "Top processes by CPU",
  unit: "percentage",
  dimensions: [
    { id: "alpha", values: rows(100, 1) },
    { id: "beta", values: rows(1, 50) },
  ],
})

const renderBars = async closestRow => {
  const { chart } = makeTestChart({
    attributes: { chartLibrary: "bars", dimensionsSort: "valueDesc" },
  })
  chart.doneFetch(payload)
  await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  chart.getClosestRow = () => closestRow
  renderWithChart(<ModernBars />, { chart })
  return chart
}

const order = () => {
  const text = screen.getByTestId("modern-bars").textContent
  return text.indexOf("alpha") < text.indexOf("beta") ? ["alpha", "beta"] : ["beta", "alpha"]
}

describe("ModernBars hovered row", () => {
  it("ranks by the first row when it is the hovered one", async () => {
    await renderBars(0)

    expect(order()).toEqual(["alpha", "beta"])
  })

  it("falls back to the last row for a negative index", async () => {
    await renderBars(-1)

    expect(order()).toEqual(["beta", "alpha"])
  })
})
