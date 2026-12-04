import { useEffect, useMemo } from "react"
import {
  useChart,
  useAttributeValue,
  useDrawerAction,
  useForceUpdate,
  useImmediateListener,
} from "@/components/provider"
import { fetchChartWeights, getChartWeightsPayload } from "@/sdk/makeChart/api"
import { transformWeightsData, buildHierarchicalTree } from "./dataTransformer"

const requestInputs = [
  "drilldown.groupByLabel",
  "drawer.tab",
  "overlays",
  "after",
  "before",
  "context",
  "labelsScope",
  "nodes",
  "selectedNodes",
  "selectedInstances",
  "selectedDimensions",
  "selectedLabels",
  "selectedNodeLabelsFilter",
  "aggregationMethod",
  "groupingMethod",
  "groupingTime",
  "points",
  "containerWidth",
  "pixelsPerPoint",
  "host",
  "agent",
]

const getRequest = chart => {
  const groupBy = chart.getAttribute("drilldown.groupBy", ["node", "instance", "dimension"])
  const groupByLabel = chart.getAttribute("drilldown.groupByLabel", [])
  const drawerTab = chart.getAttribute("drawer.tab")
  const overlays = chart.getAttribute("overlays")

  const attrs = {
    groupBy,
    groupByLabel,
    method: "value",
    nodesScope: chart.getFilteredAvailableNodeIds(),
  }

  if (drawerTab === "selectedArea" && overlays?.highlight?.range) {
    const [highlightAfter, highlightBefore] = overlays.highlight.range
    attrs.highlightAfter = highlightAfter
    attrs.highlightBefore = highlightBefore
    attrs.baselineAfter = highlightAfter
    attrs.baselineBefore = highlightBefore
  }

  const { host, agent } = chart.getAttributes()
  return {
    attrs,
    key: JSON.stringify({ host, agent: !!agent, payload: getChartWeightsPayload(chart, attrs) }),
  }
}

const fetch = async (chart, { attrs, signal }) => {
  chart.updateAttribute("drilldown.loading", true)
  chart.updateAttribute("drilldown.error", null)

  const weightsResponse = await fetchChartWeights(chart, { attrs, signal })

  if (!signal.aborted) {
    chart.updateAttribute("drilldown.data", weightsResponse)
    chart.updateAttribute("drilldown.loading", false)
  }

  return weightsResponse
}

export default () => {
  const chart = useChart()
  const rawData = useAttributeValue("drilldown.data")
  const loading = useAttributeValue("drilldown.loading", false)
  const error = useAttributeValue("drilldown.error")
  const groupBy = useAttributeValue("drilldown.groupBy", ["node", "instance", "dimension"])
  const drawerAction = useDrawerAction()
  const nodesById = useAttributeValue("nodesById")
  const abs = useAttributeValue("abs")

  const forceUpdate = useForceUpdate()
  useImmediateListener(() => chart.onAttributesChange(requestInputs, forceUpdate), [chart])

  const requestKey = chart ? getRequest(chart).key : null

  const { hierarchicalData, groupedBy } = useMemo(() => {
    if (!rawData?.result) return { hierarchicalData: [], groupedBy: groupBy }

    const responseGroupBy = rawData.request?.aggregations?.metrics?.[0]?.group_by || groupBy
    const groupedBy = [...responseGroupBy].reverse()

    const flatData = transformWeightsData(rawData, responseGroupBy, chart)
    const hierarchicalData = buildHierarchicalTree(flatData, groupedBy)
    return { hierarchicalData, groupedBy }
  }, [rawData, groupBy, chart, nodesById, abs])

  useEffect(() => {
    if (drawerAction !== "drillDown" && drawerAction !== "overview") return
    if (!chart) return

    const abortController = new AbortController()

    const fetchData = async () => {
      try {
        await fetch(chart, { attrs: getRequest(chart).attrs, signal: abortController.signal })
      } catch (err) {
        if (err.name === "AbortError" || abortController.signal.aborted) return
        chart.updateAttribute(
          "drilldown.error",
          err.errorMessage || "Failed to fetch drilldown data"
        )
        chart.updateAttribute("drilldown.loading", false)
      }
    }

    fetchData()

    return () => {
      abortController.abort()
    }
  }, [drawerAction, requestKey])

  return { hierarchicalData, loading, error, groupedBy }
}
