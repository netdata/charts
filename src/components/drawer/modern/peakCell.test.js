import { act, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import { PeakCell } from "./overview"

describe("Overview peak cell visibility", () => {
  it("recomputes the peak when only the heatmap bucket unit changes the visible dimensions", async () => {
    const { chart } = makeTestChart({
      attributes: {
        designFlavour: "modern",
        locale: "en-US",
        chartType: "heatmap",
        context: "prometheus.test.histogram",
        dimensionsSort: "default",
        groupBy: ["dimension"],
        selectedLegendDimensions: ["1.02 µs"],
      },
    })
    chart.doneFetch(
      makePayload({
        context: "prometheus.test.histogram",
        title: "Latency",
        unit: "percentage",
        dimensions: [
          { id: "duration_1024", values: makeWave({ center: 50, amplitude: 10 }) },
          { id: "duration_4194304", values: makeWave({ center: 20, amplitude: 5 }) },
        ],
      })
    )
    await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))
    expect(chart.getVisibleDimensionIds()).toEqual([])

    renderWithChart(<PeakCell range={null} scope="window" />, { chart })
    expect(screen.getByText("No data in this window yet.")).toBeInTheDocument()

    act(() => chart.updateAttribute("heatmapBucketUnit", "ns"))

    expect(chart.getVisibleDimensionIds()).toEqual(["duration_1024"])
    expect(screen.queryByText("No data in this window yet.")).not.toBeInTheDocument()
  })
})
