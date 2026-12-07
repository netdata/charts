import { useEffect, useMemo } from "react"
import {
  useChart,
  useAttributeValue,
  useDrawerAction,
  useForceUpdate,
  useImmediateListener,
} from "@/components/provider"
import { fetchChartWeights } from "@/sdk/makeChart/api"
import { getWeightsRequestKey, weightsRequestAttributes } from "@/sdk/makeChart/api/weightsRequest"
import { transformWeightsData, buildHierarchicalTree } from "./dataTransformer"

const requestInputs = [
  ...weightsRequestAttributes,
  "drilldown.groupBy",
  "drilldown.groupByLabel",
  "drawer.tab",
  "overlays",
]

export const getDrillDownRequest = chart => {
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

  return { attrs, key: getWeightsRequestKey(chart, attrs) }
}

const fetch = async (chart, { attrs, key, signal }) => {
  chart.updateAttribute("drilldown.loading", true)
  chart.updateAttribute("drilldown.error", null)

  const weightsResponse = await fetchChartWeights(chart, { attrs, signal })

  if (!signal.aborted) {
    chart.updateAttributes({ "drilldown.data": weightsResponse, "drilldown.dataKey": key })
    chart.updateAttribute("drilldown.loading", false)
  }

  return weightsResponse
}

export default () => {
  const chart = useChart()
  const data = useAttributeValue("drilldown.data")
  const dataKey = useAttributeValue("drilldown.dataKey")
  const loading = useAttributeValue("drilldown.loading", false)
  const error = useAttributeValue("drilldown.error")
  const groupBy = useAttributeValue("drilldown.groupBy", ["node", "instance", "dimension"])
  const drawerAction = useDrawerAction()
  const nodesById = useAttributeValue("nodesById")
  const abs = useAttributeValue("abs")
  const viewDimensions = useAttributeValue("viewDimensions")
  const seriesUnits = useMemo(() => {
    const { ids, units, contexts, grouped } = viewDimensions || {}
    return JSON.stringify([ids, units, contexts, grouped])
  }, [viewDimensions])

  const forceUpdate = useForceUpdate()
  useImmediateListener(() => chart.onAttributesChange(requestInputs, forceUpdate), [chart])

  const request = chart ? getDrillDownRequest(chart) : null
  const requestKey = request?.key ?? null
  const rawData = dataKey === requestKey ? data : null

  const { hierarchicalData, groupedBy } = useMemo(() => {
    if (!rawData?.result) return { hierarchicalData: [], groupedBy: groupBy }

    const responseGroupBy = rawData.request?.aggregations?.metrics?.[0]?.group_by || groupBy
    const groupedBy = [...responseGroupBy].reverse()

    const flatData = transformWeightsData(rawData, responseGroupBy, chart)
    const hierarchicalData = buildHierarchicalTree(flatData, groupedBy)
    return { hierarchicalData, groupedBy }
  }, [rawData, groupBy, chart, nodesById, abs, seriesUnits])

  useEffect(() => {
    if (drawerAction !== "drillDown" && drawerAction !== "overview") return
    if (!chart) return

    const abortController = new AbortController()

    const fetchData = async () => {
      try {
        await fetch(chart, { ...request, signal: abortController.signal })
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

  return { hierarchicalData, loading: loading || (!!data && !rawData && !error), error, groupedBy }
}
