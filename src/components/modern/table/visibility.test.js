import { act, renderHook } from "@testing-library/react"
import { makeTestChart } from "@jest/testUtilities"
import ChartProvider from "@/components/provider"
import useModernColumnVisibility from "./visibility"

const columns = [{ columns: [{ id: "name" }, { id: "cpu" }, { id: "mem" }] }]

const renderVisibility = (chart, cols = columns) => {
  const wrapper = ({ children }) => <ChartProvider chart={chart}>{children}</ChartProvider>
  return renderHook(() => useModernColumnVisibility(cols), { wrapper })
}

describe("useModernColumnVisibility", () => {
  it("hides the merged columns by default", () => {
    const { chart } = makeTestChart()

    const { result } = renderVisibility(chart)

    expect(result.current[0]).toEqual({ cpu: false, mem: false })
  })

  it("keeps the chosen columns across a remount of the chart's table", () => {
    const { chart } = makeTestChart()
    const first = renderVisibility(chart)

    act(() => first.result.current[1](prev => ({ ...prev, cpu: true })))
    first.unmount()
    const second = renderVisibility(chart)

    expect(second.result.current[0]).toEqual({ cpu: true, mem: false })
  })

  it("resets when the merged columns change", () => {
    const { chart } = makeTestChart()
    const first = renderVisibility(chart)
    act(() => first.result.current[1](prev => ({ ...prev, cpu: true })))
    first.unmount()

    const second = renderVisibility(chart, [{ columns: [{ id: "name" }, { id: "disk" }] }])

    expect(second.result.current[0]).toEqual({ disk: false })
  })
})
