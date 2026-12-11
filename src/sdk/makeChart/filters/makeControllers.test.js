import makeControllers from "./makeControllers"
import { makeTestChart } from "@jest/testUtilities"

describe("makeControllers", () => {
  let chart
  let controllers

  beforeEach(() => {
    const { chart: testChart } = makeTestChart()
    chart = testChart
    controllers = makeControllers(chart)
  })

  it("returns controller functions", () => {
    expect(controllers).toHaveProperty("updateGroupByAttribute")
    expect(controllers).toHaveProperty("updatePostGroupByAttribute")
    expect(controllers).toHaveProperty("updateChartTypeAttribute")
    expect(controllers).toHaveProperty("updateNodesAttribute")
    expect(controllers).toHaveProperty("updateInstancesAttribute")
    expect(controllers).toHaveProperty("updateDimensionsAttribute")
    expect(controllers).toHaveProperty("updateLabelsAttribute")
    expect(controllers).toHaveProperty("updateAggregationMethodAttribute")
    expect(controllers).toHaveProperty("updatePostAggregationMethodAttribute")
    expect(controllers).toHaveProperty("updateTimeAggregationMethodAttribute")
    expect(controllers).toHaveProperty("updateContextScopeAttribute")
    expect(controllers).toHaveProperty("updateNodeLabelsFilter")
    expect(controllers).toHaveProperty("resetPristine")
    expect(controllers).toHaveProperty("removePristine")
    expect(controllers).toHaveProperty("toggleFullscreen")
  })

  it("updateAggregationMethodAttribute updates when value changes", () => {
    chart.updateAttribute("aggregationMethod", "avg")
    const spy = jest.spyOn(chart, "updateAttributes")
    const triggerSpy = jest.spyOn(chart, "trigger")

    controllers.updateAggregationMethodAttribute("sum")

    expect(spy).toHaveBeenCalledWith({
      aggregationMethod: "sum",
      processing: true,
    })
    expect(triggerSpy).toHaveBeenCalledWith("fetch", { processing: true })
  })

  it("updateAggregationMethodAttribute skips when value unchanged", () => {
    chart.updateAttribute("aggregationMethod", "avg")
    const spy = jest.spyOn(chart, "updateAttributes")

    controllers.updateAggregationMethodAttribute("avg")

    expect(spy).not.toHaveBeenCalled()
  })

  it("updatePostAggregationMethodAttribute updates when value changes", () => {
    const spy = jest.spyOn(chart, "updateAttributes")

    controllers.updatePostAggregationMethodAttribute("sum")

    expect(spy).toHaveBeenCalledWith({
      postAggregationMethod: "sum",
      processing: true,
    })
  })

  it("updateContextScopeAttribute updates when value changes", () => {
    const spy = jest.spyOn(chart, "updateAttributes")

    controllers.updateContextScopeAttribute("new-context")

    expect(spy).toHaveBeenCalledWith({
      contextScope: ["new-context"],
      processing: true,
    })
  })

  it("updateContextScopeAttribute skips when value unchanged", () => {
    chart.updateAttribute("contextScope", ["same-context"])
    const spy = jest.spyOn(chart, "updateAttributes")

    controllers.updateContextScopeAttribute("same-context")

    expect(spy).not.toHaveBeenCalled()
  })

  it("updateTimeAggregationMethodAttribute formats value with alias", () => {
    const spy = jest.spyOn(chart, "updateAttributes")

    controllers.updateTimeAggregationMethodAttribute({
      alias: "_avg",
      method: "time",
    })

    expect(spy).toHaveBeenCalledWith({
      groupingMethod: "time_avg",
      processing: true,
    })
  })

  it("updateTimeAggregationMethodAttribute uses method without alias", () => {
    const spy = jest.spyOn(chart, "updateAttributes")

    controllers.updateTimeAggregationMethodAttribute({
      method: "time",
    })

    expect(spy).toHaveBeenCalledWith({
      groupingMethod: "time",
      processing: true,
    })
  })

  it("toggleFullscreen toggles fullscreen state", () => {
    const spy = jest.spyOn(chart, "updateAttribute")

    controllers.toggleFullscreen()

    expect(spy).toHaveBeenCalledWith("fullscreen", true)
  })

  it("removePristine updates pristine attribute", () => {
    const spy = jest.spyOn(chart, "updateAttribute")

    controllers.removePristine()

    expect(spy).toHaveBeenCalledWith("pristine", {})
  })

  describe("pristine scope", () => {
    it("ignores layout toggles", () => {
      chart.updateAttribute("expanded", true)
      chart.updateAttribute("showingInfo", true)

      expect(chart.getAttribute("pristine")).toEqual({})
    })

    it("restores data attributes on reset and leaves layout as it is", () => {
      chart.updateAttribute("groupBy", ["node"])
      chart.updateAttribute("expanded", true)

      controllers.resetPristine()

      expect(chart.getAttribute("groupBy")).toEqual(["dimension"])
      expect(chart.getAttribute("expanded")).toBe(true)
    })

    it("restores an attribute that started undefined after repeated changes", () => {
      chart.updateAttribute("staticZones", [{ from: 0, to: 1 }])
      chart.updateAttribute("staticZones", [{ from: 0, to: 2 }])

      controllers.resetPristine()

      expect(chart.getAttribute("staticZones")).toBeUndefined()
    })
  })

  describe("updateGroupByAttribute", () => {
    beforeEach(() => {
      chart.fetch = jest.fn(() => Promise.resolve())
    })

    it("does not treat label rows as group-by values", () => {
      controllers.updateGroupByAttribute([{ value: "node", isLabel: true }])

      expect(chart.getAttribute("groupBy")).toEqual(["label"])
      expect(chart.getAttribute("groupByLabel")).toEqual(["node"])
    })

    it("updates groupBy with allowed values", () => {
      const selected = [
        { value: "node", isLabel: false },
        { value: "instance", isLabel: false },
      ]

      const spy = jest.spyOn(chart, "updateAttributes")
      const fetchSpy = jest.spyOn(chart, "fetch")

      controllers.updateGroupByAttribute(selected)

      expect(spy).toHaveBeenCalledWith({
        groupByLabel: [],
        groupBy: ["node", "instance"],
        processing: true,
      })
      expect(fetchSpy).toHaveBeenCalledWith({ processing: true })
    })

    it("handles label selections and adds label to groupBy", () => {
      const selected = [
        { value: "dimension", isLabel: false },
        { value: "custom_label", isLabel: true },
      ]

      const spy = jest.spyOn(chart, "updateAttributes")

      controllers.updateGroupByAttribute(selected)

      expect(spy).toHaveBeenCalledWith({
        groupByLabel: ["custom_label"],
        groupBy: ["dimension", "label"],
        processing: true,
      })
    })

    it("falls back to dimension when no valid groupBy selected", () => {
      chart.updateAttributes({ groupBy: ["node"] })

      const selected = [{ value: "invalid", isLabel: false }]

      const spy = jest.spyOn(chart, "updateAttributes")

      controllers.updateGroupByAttribute(selected)

      expect(spy).toHaveBeenCalledWith({
        groupByLabel: [],
        groupBy: ["dimension"],
        processing: true,
      })
    })

    it("skips update when values unchanged", () => {
      chart.updateAttributes({
        groupBy: ["node"],
        groupByLabel: [],
      })

      const selected = [{ value: "node", isLabel: false }]
      const spy = jest.spyOn(chart, "updateAttributes")
      const fetchSpy = jest.spyOn(chart, "fetch")

      controllers.updateGroupByAttribute(selected)

      expect(spy).not.toHaveBeenCalled()
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it("filters out non-allowed groupBy values", () => {
      const selected = [
        { value: "node", isLabel: false },
        { value: "invalid_value", isLabel: false },
        { value: "instance", isLabel: false },
      ]

      const spy = jest.spyOn(chart, "updateAttributes")

      controllers.updateGroupByAttribute(selected)

      expect(spy).toHaveBeenCalledWith({
        groupByLabel: [],
        groupBy: ["node", "instance"],
        processing: true,
      })
    })

    it("handles mixed labels and groupBy values", () => {
      const selected = [
        { value: "node", isLabel: false },
        { value: "label1", isLabel: true },
        { value: "label2", isLabel: true },
        { value: "instance", isLabel: false },
      ]

      const spy = jest.spyOn(chart, "updateAttributes")

      controllers.updateGroupByAttribute(selected)

      expect(spy).toHaveBeenCalledWith({
        groupByLabel: ["label1", "label2"],
        groupBy: ["node", "instance", "label"],
        processing: true,
      })
    })
  })

  describe("updateNodesAttribute", () => {
    it("updates selectedNodes", () => {
      const selected = [
        { value: "node1", isInstance: false },
        { value: "node2", isInstance: false },
      ]

      const spy = jest.spyOn(chart, "updateAttributes")
      const triggerSpy = jest.spyOn(chart, "trigger")

      controllers.updateNodesAttribute(selected)

      expect(spy).toHaveBeenCalledWith({
        selectedNodes: ["node1", "node2"],
        processing: true,
      })
      expect(triggerSpy).toHaveBeenCalledWith("fetch", { processing: true })
    })
  })

  describe("updateDimensionsAttribute", () => {
    it("updates selectedDimensions", () => {
      const selected = [{ value: "cpu" }, { value: "memory" }]

      const spy = jest.spyOn(chart, "updateAttributes")
      const triggerSpy = jest.spyOn(chart, "trigger")

      controllers.updateDimensionsAttribute(selected)

      expect(spy).toHaveBeenCalledWith({
        selectedDimensions: ["cpu", "memory"],
        processing: true,
      })
      expect(triggerSpy).toHaveBeenCalledWith("fetch", { processing: true })
    })
  })

  describe("renderer resolution", () => {
    it("resolves the configured renderer for a chart type, falling back to chartLibrary", () => {
      const { chart: c } = makeTestChart({
        attributes: {
          chartLibrary: "uplot",
          chartLibrariesByType: { line: "table", heatmap: "dygraph" },
        },
      })
      const ctrl = makeControllers(c)

      expect(ctrl.getRendererForChartType("line")).toBe("table")
      expect(ctrl.getRendererForChartType("heatmap")).toBe("dygraph")
      expect(ctrl.getRendererForChartType("area")).toBe("uplot")
    })

    it.each(["bars", "table", "gauge", "number", "d3pie", "easypiechart", "groupBoxes"])(
      "switches %s back to dygraph for a time-series chart type, like main",
      chartLibrary => {
        const { chart: c } = makeTestChart({ attributes: { chartLibrary } })
        c.getUI = () => ({ unmount: () => {} })
        c.setUI = () => {}
        c.sdk.makeChartUI = () => ({})

        makeControllers(c).updateChartTypeAttribute("line")

        expect(c.getAttribute("chartLibrary")).toBe("dygraph")
        expect(c.getAttribute("chartType")).toBe("line")
      }
    )

    it("switches to uPlot instead when the user opted into it", () => {
      const { chart: c } = makeTestChart({
        attributes: { chartLibrary: "bars", timeSeriesRenderer: "uplot" },
      })
      c.getUI = () => ({ unmount: () => {} })
      c.setUI = () => {}
      c.sdk.makeChartUI = () => ({})

      makeControllers(c).updateChartTypeAttribute("line")

      expect(c.getAttribute("chartLibrary")).toBe("uplot")
    })

    it("identifies which libraries are time-series renderers", () => {
      const { chart: c } = makeTestChart({
        attributes: { chartLibrariesByType: { line: "table" } },
      })
      const ctrl = makeControllers(c)

      expect(ctrl.isTimeSeriesRenderer("dygraph")).toBe(true)
      expect(ctrl.isTimeSeriesRenderer("table")).toBe(true)
      expect(ctrl.isTimeSeriesRenderer("gauge")).toBe(false)
    })

    it("ships an empty chartLibrariesByType map from makeDefaultSDK", () => {
      const { chart: c } = makeTestChart()

      expect(c.getAttribute("chartLibrariesByType")).toEqual({})
    })

    it("falls back to the chart's chartLibrary when a type is unmapped", () => {
      const { chart: c } = makeTestChart({
        attributes: { chartLibrary: "uplot", chartLibrariesByType: { heatmap: "dygraph" } },
      })
      const ctrl = makeControllers(c)

      expect(ctrl.getRendererForChartType("line")).toBe("uplot")
      expect(ctrl.getRendererForChartType("heatmap")).toBe("dygraph")
    })

    it("recognizes uplot as a time-series renderer with an empty map", () => {
      const { chart: c } = makeTestChart()
      const ctrl = makeControllers(c)

      expect(ctrl.isTimeSeriesRenderer("dygraph")).toBe(true)
      expect(ctrl.isTimeSeriesRenderer("uplot")).toBe(true)
      expect(ctrl.isTimeSeriesRenderer("gauge")).toBe(false)
    })
  })

  describe("updateChartTypeAttribute renderer resolution", () => {
    it("uses the configured renderer for a time-series chart type", () => {
      const { chart: c } = makeTestChart({
        attributes: { chartLibrariesByType: { line: "table" } },
      })
      const ctrl = makeControllers(c)

      ctrl.updateChartTypeAttribute("line")

      expect(c.getAttribute("chartLibrary")).toBe("table")
      expect(c.getAttribute("chartType")).toBe("line")
    })

    it("defaults an unmapped time-series type to the configured chartLibrary", () => {
      const { chart: c } = makeTestChart({ attributes: { chartLibrary: "uplot" } })
      const ctrl = makeControllers(c)

      ctrl.updateChartTypeAttribute("area")

      expect(c.getAttribute("chartLibrary")).toBe("uplot")
      expect(c.getAttribute("chartType")).toBe("area")
    })

    it("rebuilds the chart UI when the renderer changes", () => {
      const { chart: c } = makeTestChart({
        attributes: { chartLibrariesByType: { line: "table" } },
      })
      const ctrl = makeControllers(c)

      const before = c.getUI()
      ctrl.updateChartTypeAttribute("line")

      expect(c.getUI()).not.toBe(before)
    })

    it("keeps the same chart UI when switching types that share a renderer", () => {
      const { chart: c } = makeTestChart({ attributes: { chartType: "line" } })
      const ctrl = makeControllers(c)

      const before = c.getUI()
      ctrl.updateChartTypeAttribute("area")

      expect(c.getUI()).toBe(before)
    })
  })

  describe("data retention guard", () => {
    const flush = () => new Promise(resolve => setTimeout(resolve, 0))

    const makeChartBeforeRetention = async () => {
      let requests = 0
      const { sdk } = makeTestChart()
      const target = sdk.makeChart({
        getChart: () => {
          requests += 1
          return new Promise(() => {})
        },
      })
      sdk.appendChild(target)
      target.updateAttributes({ after: 1000, before: 2000, firstEntry: 5000 })

      target.fetch()
      await flush()

      expect(target.getAttribute("error")).toBe("Exceeds data retention")
      expect(requests).toBe(0)

      return { target, getRequests: () => requests }
    }

    it("keeps blocking a window before firstEntry when no filter changes", async () => {
      const { target, getRequests } = await makeChartBeforeRetention()

      target.fetch()
      await flush()

      expect(getRequests()).toBe(0)
    })

    it.each([
      ["nodes", c => makeControllers(c).updateNodesAttribute([{ value: "other-node" }])],
      ["group by", c => makeControllers(c).updateGroupByAttribute([{ value: "node" }])],
      ["context scope", c => makeControllers(c).updateContextScopeAttribute("system.ram")],
    ])("sends a request after the %s changes", async (_name, change) => {
      const { target, getRequests } = await makeChartBeforeRetention()

      change(target)
      await flush()

      expect(getRequests()).toBe(1)
    })
  })
})
