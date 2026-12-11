import deepEqual from "@/helpers/deepEqual"
import pristine, { pristineKey } from "@/sdk/pristine"
import getInitialFilterAttributes from "./getInitialAttributes"
import { isHeatmap } from "@/helpers/heatmap"
import makeLog from "@/sdk/makeLog"
import { applyTimeSeriesRenderer } from "@/sdk/makeChart/timeSeriesRenderer"

export default chart => {
  const log = ({ value, ...rest }) =>
    makeLog(chart)({
      ...rest,
      value: value && typeof value !== "string" ? JSON.stringify(value) : value,
    })

  const allowedGroupByValues = {
    node: true,
    instance: true,
    dimension: true,
    "percentage-of-instance": true,
    selected: true,
  }

  const baseUpdateGroupBy = (
    selected,
    {
      groupByKey = "groupBy",
      groupByLabelKey = "groupByLabel",
      fallbackGroupBy = ["dimension"],
      dataKey = null,
      loadingKey = null,
    }
  ) => {
    const selectedLabels = selected.filter(sel => sel.isLabel)
    const groupByLabel = selectedLabels.map(sel => sel.value)

    let groupBy = selected.reduce((h, sel) => {
      if (sel.isLabel || !allowedGroupByValues[sel.value]) return h
      h.push(sel.value)
      return h
    }, [])

    if (selectedLabels.length) groupBy.push("label")

    if (!groupBy.length) groupBy = fallbackGroupBy

    if (
      deepEqual(groupBy, chart.getAttribute(groupByKey)) &&
      deepEqual(groupByLabel, chart.getAttribute(groupByLabelKey))
    )
      return false

    const updates = {
      [groupByLabelKey]: groupByLabel,
      [groupByKey]: groupBy,
      processing: true,
    }

    if (dataKey) updates[dataKey] = null
    if (loadingKey) updates[loadingKey] = true

    chart.updateAttributes(updates)
    return true
  }

  const updateGroupByAttribute = selected => {
    const changed = baseUpdateGroupBy(selected, {})
    if (!changed) return

    chart.updateAttribute("selectedLegendDimensions", [])
    chart.updateAttributes(getInitialFilterAttributes(chart))
    chart.fetch({ processing: true })

    log({
      chartAction: "chart-groupby-change",
      value: selected,
    })
  }

  const updatePostGroupByAttribute = selected => {
    const selectedLabels = selected.filter(sel => sel.isLabel)
    const groupByLabel = selectedLabels.map(sel => sel.value)

    let groupBy = selected.reduce((h, sel) => {
      if (sel.isLabel || !allowedGroupByValues[sel.value]) return h
      h.push(sel.value)
      return h
    }, [])

    if (selectedLabels.length) groupBy.push("label")

    if (
      deepEqual(groupBy, chart.getAttribute("postGroupBy")) &&
      deepEqual(groupByLabel, chart.getAttribute("postGroupByLabel"))
    )
      return

    chart.updateAttributes({
      postGroupByLabel: groupByLabel,
      postGroupBy: groupBy,
      processing: true,
    })

    chart.updateAttributes(getInitialFilterAttributes(chart))
    chart.fetch({ processing: true })

    log({
      chartAction: "chart-postgroupby-change",
      value: selected,
    })
  }

  const chartLibraries = {
    dygraph: true,
    easypiechart: true,
    gauge: true,
    number: true,
    d3pie: true,
    bars: true,
    groupBoxes: true,
    table: true,
  }

  const timeSeriesRenderers = ["dygraph", "uplot"]

  const isTimeSeriesRenderer = chartLibrary =>
    timeSeriesRenderers.includes(chartLibrary) ||
    Object.values(chart.getAttribute("chartLibrariesByType") || {}).includes(chartLibrary)

  const getRendererForChartType = chartType => {
    const current = chart.getAttribute("chartLibrary")

    return (
      (chart.getAttribute("chartLibrariesByType") || {})[chartType] ||
      (isTimeSeriesRenderer(current) ? current : "dygraph")
    )
  }

  const updateChartTypeAttribute = selected => {
    const prevChartLibrary = chart.getAttribute("chartLibrary")
    const prevGroupBy = chart.getAttribute("groupBy")

    if (!chartLibraries[selected]) {
      chart.updateAttributes({
        chartLibrary: getRendererForChartType(selected),
        chartType: selected,
        processing: true,
      })
      applyTimeSeriesRenderer(chart)
      if (prevChartLibrary !== chart.getAttribute("chartLibrary")) {
        chart.getUI().unmount()
        chart.setUI({ ...chart.sdk.makeChartUI(chart), ...(chart.ui || {}) }, "default")
      }
    } else {
      chart.updateAttributes({
        chartLibrary: selected,
        processing: true,
        ...(isHeatmap(selected) && { dimensionsSort: "default" }),
      })
      chart.getUI().unmount()
      chart.setUI({ ...chart.sdk.makeChartUI(chart), ...(chart.ui || {}) }, "default")
    }
    chartLibraries[selected]

    if (isHeatmap(selected)) {
      updateGroupByAttribute(["dimension"])
      if (!deepEqual(prevGroupBy, chart.getAttribute("groupBy"))) return
    }

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-type-change",
      value: selected,
    })
  }

  const updateNodesAttribute = selected => {
    const { selectedNodes, selectedInstances } = selected.reduce(
      (h, sel) => {
        if (sel.isInstance) {
          h.selectedInstances.push(sel.value)
        } else {
          h.selectedNodes.push(sel.value)
        }
        return h
      },
      { selectedNodes: [], selectedInstances: [] }
    )

    const nodesHaveChanges = !deepEqual(selectedNodes, chart.getAttribute("selectedNodes"))
    if (nodesHaveChanges) {
      chart.updateAttributes({ selectedNodes: selectedNodes, processing: true })
      chart.updateAttribute("firstEntry", null)
    }

    const instancesHaveChanges = !deepEqual(
      selectedInstances,
      chart.getAttribute("selectedInstances")
    )
    if (instancesHaveChanges)
      chart.updateAttributes({ selectedInstances: selectedInstances, processing: true })

    if (instancesHaveChanges || nodesHaveChanges) chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-node-change",
      value: selected,
    })
  }

  const updateNodeLabelsFilter = selectedLabels => {
    if (typeof selectedLabels === "function") {
      const selected = chart.getAttribute("selectedNodeLabelsFilter")
      selectedLabels = selectedLabels(selected)
    }

    if (deepEqual(selectedLabels, chart.getAttribute("selectedNodeLabelsFilter"))) return

    chart.updateAttributes({
      selectedNodeLabelsFilter: selectedLabels,
      processing: true,
    })

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-host-labels-filter-change",
      value: selectedLabels,
    })
  }

  const updateInstancesAttribute = selected => {
    const selectedInstances = selected.map(sel => sel.value)

    if (deepEqual(selectedInstances, chart.getAttribute("selectedInstances"))) return

    chart.updateAttributes({ selectedInstances: selectedInstances, processing: true })

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-instance-change",
      value: selected,
    })
  }

  const updateDimensionsAttribute = selected => {
    const selectedDimensions = selected.map(sel => sel.value)

    if (deepEqual(selectedDimensions, chart.getAttribute("selectedDimensions"))) return

    chart.updateAttributes({ selectedDimensions: selectedDimensions, processing: true })

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-dimensions-change",
      value: selected,
    })
  }

  const updateLabelsAttribute = selected => {
    const selectedLabels = selected.map(sel => sel.value)

    if (deepEqual(selectedLabels, chart.getAttribute("selectedLabels"))) return

    chart.updateAttributes({ selectedLabels: selectedLabels, processing: true })

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-labels-change",
      value: selected,
    })
  }

  const updateAggregationMethodAttribute = value => {
    if (chart.getAttribute("aggregationMethod") === value) return

    chart.updateAttributes({ aggregationMethod: value, processing: true })

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-aggregation-method-change",
      value,
    })
  }

  const updatePostAggregationMethodAttribute = value => {
    if (chart.getAttribute("postAggregationMethod") === value) return

    chart.updateAttributes({ postAggregationMethod: value, processing: true })

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-aggregation-method-change",
      value,
    })
  }

  const updateContextScopeAttribute = value => {
    if (chart.getAttribute("contextScope")[0] === value) return

    chart.updateAttributes({ contextScope: [value], processing: true })
    chart.updateAttributes(getInitialFilterAttributes(chart))

    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-context-scope-change",
      value,
    })
  }

  const updateTimeAggregationMethodAttribute = ({ alias, method }) => {
    const value = alias ? `${method}${alias}` : method

    if (chart.getAttribute("groupingMethod") === value) return

    chart.updateAttributes({ groupingMethod: value, processing: true })
    chart.trigger("fetch", { processing: true })

    log({
      chartAction: "chart-time-aggregation-method-change",
      value,
    })
  }

  const resetPristine = () => {
    const attributes = chart.getAttributes()
    const prev = { ...attributes[pristineKey] }

    const hasChangedLibrary =
      "chartLibrary" in prev && attributes.chartLibrary !== prev.chartLibrary

    pristine.reset(attributes)
    chart.attributeListeners.trigger(pristineKey, attributes[pristineKey], prev)
    chart.sdk.trigger("pristineChanged", chart, pristineKey, attributes[pristineKey], prev)
    Object.keys(prev).forEach(key =>
      chart.attributeListeners.trigger(key, attributes[key], prev[key])
    )

    if (hasChangedLibrary) {
      chart.getUI().unmount()
      chart.setUI({ ...chart.sdk.makeChartUI(chart), ...(chart.ui || {}) }, "default")
    }
    chart.trigger("fetch", { processing: true })
  }

  const removePristine = () => {
    const prev = chart.getAttribute(pristineKey)
    const next = {}
    chart.updateAttribute(pristineKey, next)
    chart.sdk.trigger("pristineChanged", chart, pristineKey, next, prev)
  }

  const toggleFullscreen = () => {
    const fullscreen = chart.getAttribute("fullscreen")

    chart.updateAttribute("fullscreen", !fullscreen)
  }

  return {
    updateGroupByAttribute,
    updatePostGroupByAttribute,
    updateChartTypeAttribute,
    getRendererForChartType,
    isTimeSeriesRenderer,
    updateNodesAttribute,
    updateInstancesAttribute,
    updateDimensionsAttribute,
    updateLabelsAttribute,
    updateAggregationMethodAttribute,
    updatePostAggregationMethodAttribute,
    updateTimeAggregationMethodAttribute,
    updateContextScopeAttribute,
    updateNodeLabelsFilter,
    resetPristine,
    removePristine,
    toggleFullscreen,
    baseUpdateGroupBy,
  }
}
