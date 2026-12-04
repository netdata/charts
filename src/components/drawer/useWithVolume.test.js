import { act, renderHook } from "@testing-library/react"
import { makeTestChart } from "@jest/testUtilities"
import ChartProvider from "@/components/provider"
import useWithVolume from "./useWithVolume"

const viewDimensionsOf = units => ({
  ids: ["a", "b"],
  names: ["a", "b"],
  units,
  contexts: ["test.a", "test.b"],
})

const renderVolume = (attributes = {}) => {
  const { chart } = makeTestChart({
    attributes: {
      dimensionIds: ["a", "b"],
      viewDimensions: viewDimensionsOf(["By/s", "By/s"]),
      drawer: { showAdvancedStats: true },
      ...attributes,
    },
  })
  chart.updateDimensions()
  const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
  return { chart, ...renderHook(() => useWithVolume(), { wrapper }) }
}

describe("useWithVolume", () => {
  it("offers volume when a visible dimension has a rate unit", () => {
    const { result } = renderVolume()

    expect(result.current).toBe(true)
  })

  it("does not offer volume without a rate unit", () => {
    const { result } = renderVolume({ viewDimensions: viewDimensionsOf(["%", "%"]) })

    expect(result.current).toBe(false)
  })

  it("does not offer volume while advanced statistics are closed", () => {
    const { chart, result } = renderVolume({ drawer: { showAdvancedStats: false } })

    expect(result.current).toBe(false)

    act(() => chart.updateAttribute("drawer.showAdvancedStats", true))

    expect(result.current).toBe(true)
  })

  it("follows unit changes", () => {
    const { chart, result } = renderVolume()

    act(() => chart.updateAttribute("viewDimensions", viewDimensionsOf(["%", "%"])))
    expect(result.current).toBe(false)

    act(() => chart.updateAttribute("viewDimensions", viewDimensionsOf(["%", "By/s"])))
    expect(result.current).toBe(true)
  })

  it("follows visibility changes", () => {
    const { chart, result } = renderVolume({ viewDimensions: viewDimensionsOf(["%", "By/s"]) })
    expect(result.current).toBe(true)

    act(() => chart.updateAttribute("selectedLegendDimensions", ["a"]))
    expect(result.current).toBe(false)

    act(() => chart.updateAttribute("selectedLegendDimensions", ["b"]))
    expect(result.current).toBe(true)
  })
})
