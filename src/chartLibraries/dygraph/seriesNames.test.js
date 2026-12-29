import { loadHeatmapPayload, makeTestChart } from "@jest/testUtilities"
import { getDivergingStackBounds } from "./divergingStack"
import { toLabel, toSeriesName } from "./seriesNames"

it("keeps literal escaped names distinct from prototype members", () => {
  const members = Object.getOwnPropertyNames(Object.prototype)
  const labels = [...members, "\u0000constructor", "series:constructor", "series:sales", "sales"]
  const names = labels.map(toSeriesName)

  expect(new Set(names).size).toBe(labels.length)
  expect(names.map(toLabel)).toEqual(labels)
  expect(names.every(name => !(name in Object.prototype))).toBe(true)
  expect(toSeriesName("constructor")).toBe("series:constructor")
  expect(names.at(-1)).toBe("sales")
})

it("keeps data series separate from overlays on mount and update", async () => {
  const { chart } = makeTestChart({
    attributes: { chartLibrary: "dygraph", chartType: "heatmap", after: 1, before: 2 },
  })
  const ids = ["ANOMALY_RATE", "ANNOTATIONS", "__proto__"]
  const element = document.createElement("div")
  document.body.appendChild(element)

  try {
    await loadHeatmapPayload(chart, ids, [[1, 2, 3]])
    const ui = chart.getUI()
    ui.mount(element)
    const graph = ui.getDygraph()
    expect(graph.getPropertiesForSeries("ANOMALY_RATE").column).toBe(4)
    expect(graph.getPropertiesForSeries("ANNOTATIONS").column).toBe(5)
    expect(graph.layout_.setNames.map(toLabel)).toEqual([...ids, null, null])

    const reversed = [...ids].reverse()
    chart.updateAttribute("chartType", "stackedBar")
    await loadHeatmapPayload(chart, reversed, [[3, 2, 1]])
    ui.render()
    const names = graph.getLabels().slice(1)
    expect(names.map(toLabel)).toEqual([...reversed, null, null])
    expect(chart.getPayload().labels).toEqual(["time", ...reversed, "ANOMALY_RATE", "ANNOTATIONS"])

    const { points } = graph.gatherDatasets_(graph.rolledSeries_, null)
    expect(points.slice(1).map(series => getDivergingStackBounds(series[0]))).toEqual([
      { base: 3, end: 6 },
      { base: 1, end: 3 },
      { base: 0, end: 1 },
      null,
      null,
    ])
  } finally {
    chart.destroy()
    element.remove()
  }
})
