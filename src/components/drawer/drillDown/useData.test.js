import { act } from "@testing-library/react"
import { renderHookWithChart } from "@jest/testUtilities"
import useData from "./useData"

const weights = {
  request: { aggregations: { metrics: [{ group_by: ["dimension"] }] } },
  result: [
    {
      id: "writes",
      nm: "writes",
      v: [
        [2.94, 2.94, 2.94, 2.94, 1],
        [-44.29, -2.94, 0, -2472, 840, 0],
      ],
    },
  ],
}

describe("drill down useData", () => {
  it("follows the chart's abs setting when it changes", () => {
    const { result, chart } = renderHookWithChart(() => useData(), {
      attributes: { abs: true, drilldown: { data: weights } },
    })

    expect(result.current.hierarchicalData[0].timeframe.avg).toBe(2.94)

    act(() => chart.updateAttribute("abs", false))

    expect(result.current.hierarchicalData[0].timeframe.avg).toBe(-2.94)
  })
})
