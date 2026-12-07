import { act, waitFor } from "@testing-library/react"
import { renderHookWithChart } from "@jest/testUtilities"
import useData, { getDrillDownRequest } from "./useData"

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
      attributes: { abs: true },
    })
    act(() =>
      chart.updateAttributes({
        "drilldown.data": weights,
        "drilldown.dataKey": getDrillDownRequest(chart).key,
      })
    )

    expect(result.current.hierarchicalData[0].timeframe.avg).toBe(2.94)

    act(() => chart.updateAttribute("abs", false))

    expect(result.current.hierarchicalData[0].timeframe.avg).toBe(-2.94)
  })

  it("gives each row its unit, resolved again when the chart's series change", () => {
    const view = units => ({
      grouped: ["dimension"],
      ids: ["writes", "reads"],
      names: ["writes", "reads"],
      units,
    })
    const { result, chart } = renderHookWithChart(() => useData(), {
      attributes: { units: ["MiB/s", "ms"], viewDimensions: view(["MiB/s", "ms"]) },
    })
    act(() =>
      chart.updateAttributes({
        "drilldown.data": weights,
        "drilldown.dataKey": getDrillDownRequest(chart).key,
      })
    )

    expect(result.current.hierarchicalData[0]).toMatchObject({
      unit: "MiB/s",
      unitDimensionId: "writes",
    })

    act(() => chart.updateAttribute("viewDimensions", view(["ms", "MiB/s"])))

    expect(result.current.hierarchicalData[0]).toMatchObject({
      unit: "ms",
      unitDimensionId: "writes",
    })
  })

  describe("requests", () => {
    const makeRequests = () => {
      const calls = []
      const getWeights = (chart, { signal }) =>
        new Promise((resolve, reject) => {
          const call = { signal, resolve, reject }
          calls.push(call)
          signal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }))
          )
        })
      return { calls, getWeights }
    }

    const setup = (attributes = {}) => {
      const requests = makeRequests()
      const view = renderHookWithChart(() => useData(), {
        getWeights: requests.getWeights,
        attributes: {
          designFlavour: "modern",
          drawer: { action: "drillDown" },
          ...attributes,
        },
      })
      return { ...view, ...requests }
    }

    it.each([
      ["selectedNodes", ["node-a"]],
      ["selectedInstances", ["inst-a"]],
      ["selectedDimensions", ["dim-a"]],
      ["selectedLabels", ["label:a"]],
      ["aggregationMethod", "max"],
      ["groupingMethod", "max"],
    ])("fetches again when %s changes", (name, value) => {
      const { calls, chart } = setup()

      expect(calls).toHaveLength(1)

      act(() => chart.updateAttribute(name, value))

      expect(calls).toHaveLength(2)
    })

    it.each([
      ["contextScope", ["disk.io"]],
      ["selectedContexts", ["disk.io"]],
      ["dimensionsScope", ["reads"]],
    ])("fetches again when %s changes", (name, value) => {
      const { calls, chart } = setup()

      act(() => chart.updateAttribute(name, value))

      expect(calls).toHaveLength(2)
    })

    it("shows none of the previous host's rows while the new host's request is pending", async () => {
      const { calls, chart, result } = setup({ host: "https://host-a" })

      await act(async () => calls[0].resolve(weights))
      expect(result.current.hierarchicalData).toHaveLength(1)

      act(() => chart.updateAttribute("host", "https://host-b"))

      expect(calls).toHaveLength(2)
      expect(result.current.hierarchicalData).toEqual([])
      expect(result.current.loading).toBe(true)

      await act(async () => calls[1].resolve(weights))
      expect(result.current.hierarchicalData).toHaveLength(1)
      expect(result.current.loading).toBe(false)
    })

    it("does not fetch again for a tab switch that sends the same request", () => {
      const { calls, chart } = setup()

      act(() => chart.updateAttribute("drawer.tab", "selectedArea"))

      expect(calls).toHaveLength(1)
    })

    it("keeps newer data when a superseded response arrives late", async () => {
      const { calls, chart } = setup()
      const stale = { result: [], request: { stale: true } }
      const fresh = { result: [], request: { fresh: true } }

      act(() => chart.updateAttribute("selectedNodes", ["node-a"]))
      expect(calls).toHaveLength(2)

      await act(async () => calls[1].resolve(fresh))
      await act(async () => calls[0].resolve(stale))

      await waitFor(() => expect(chart.getAttribute("drilldown.data")).toBe(fresh))
    })
  })
})
