import { useEffect, useMemo, useRef } from "react"
import {
  useChart,
  useAttributeValue,
  useForceUpdate,
  useImmediateListener,
} from "@/components/provider"
import { fetchChartWeights, getChartWeightsPayload } from "@/sdk/makeChart/api"
import useScope from "../modern/useScope"
import { transformCorrelationData, groupByContext } from "./dataTransformer"

export const getCorrelationQueryAttributes = ({
  timeRange,
  method,
  aggregation,
  dataType,
  nodesScope,
}) => ({
  ...timeRange,
  method,
  aggregationMethod: aggregation,
  options: dataType ? [dataType] : [],
  groupBy: ["node", "context", "dimension"],
  groupByLabel: [],
  contextScope: [],
  nodesScope,
  selectedContexts: [],
  selectedNodes: [],
  selectedInstances: [],
  selectedDimensions: [],
  selectedLabels: [],
  dimensionsScope: [],
})

const requestInputs = [
  "context",
  "labelsScope",
  "nodes",
  "selectedNodes",
  "selectedNodeLabelsFilter",
  "groupingMethod",
  "groupingTime",
  "points",
  "containerWidth",
  "pixelsPerPoint",
  "baselineAfter",
  "baselineBefore",
  "host",
  "agent",
]

const getLiveAnchor = chart => {
  const { renderedAt, fetchStartedAt } = chart.getAttributes()
  return Math.ceil((renderedAt || fetchStartedAt || Date.now()) / 1000)
}

const getTimeRange = (chart, { selection, onSelection, anchor }) => {
  if (onSelection) {
    const [highlightAfter, highlightBefore] = selection
    return { highlightAfter, highlightBefore }
  }

  const { after, before } = chart.getAttributes()

  if (after < 0) return { highlightAfter: anchor + after, highlightBefore: anchor + before }

  return { highlightAfter: after, highlightBefore: before }
}

export const correlationPoints = 500

export const getCorrelationRequest = (chart, { anchor = getLiveAnchor(chart), ...scope } = {}) => {
  const method = chart.getAttribute("correlate.method", "volume")
  const attrs = {
    ...getCorrelationQueryAttributes({
      timeRange: getTimeRange(chart, { ...scope, anchor }),
      method,
      aggregation: chart.getAttribute("correlate.aggregation", "average"),
      dataType: chart.getAttribute("correlate.dataType", ""),
      nodesScope: chart.getFilteredAvailableNodeIds(),
    }),
    liveRequestBefore: anchor,
    ...(method !== "ks2" && { points: correlationPoints }),
  }
  const { host, agent } = chart.getAttributes()
  return {
    attrs,
    key: JSON.stringify({ host, agent: !!agent, payload: getChartWeightsPayload(chart, attrs) }),
  }
}

const useData = () => {
  const chart = useChart()
  const abortControllerRef = useRef(null)
  const { selection, onSelection } = useScope()
  const after = useAttributeValue("after")
  const before = useAttributeValue("before")
  const loading = useAttributeValue("correlate.loading", false)
  const error = useAttributeValue("correlate.error")
  const data = useAttributeValue("correlate.data")
  const dataKey = useAttributeValue("correlate.dataKey")
  const method = useAttributeValue("correlate.method", "volume")
  const aggregation = useAttributeValue("correlate.aggregation", "average")
  const dataType = useAttributeValue("correlate.dataType", "")
  const threshold = useAttributeValue("correlate.threshold", 0.01)
  const nodesById = useAttributeValue("nodesById")
  const contextScope = useAttributeValue("contextScope", [])

  const fetchWeights = async (signal, { attrs, key }) => {
    try {
      const response = await fetchChartWeights(chart, { attrs, signal })

      if (!signal.aborted) {
        chart.updateAttributes({ "correlate.data": response, "correlate.dataKey": key })
        chart.updateAttribute("correlate.loading", false)
      }
    } catch (err) {
      if (!signal.aborted) {
        chart.updateAttribute("correlate.error", err.message || "Failed to fetch correlations")
        chart.updateAttribute("correlate.loading", false)
      }
    }
  }

  const scanDeps = [
    onSelection,
    method,
    aggregation,
    dataType,
    after,
    before,
    ...(onSelection ? selection : [null, null]),
  ]

  const forceUpdate = useForceUpdate()
  useImmediateListener(() => chart.onAttributesChange(requestInputs, forceUpdate), [chart])

  const anchor = useMemo(() => getLiveAnchor(chart), scanDeps)
  const request = getCorrelationRequest(chart, { selection, onSelection, anchor })

  const activeData = dataKey === request.key ? data : null

  const transformedData = useMemo(() => {
    if (!activeData) return []

    const correlationData = transformCorrelationData(activeData, threshold, contextScope, chart)
    return groupByContext(correlationData)
  }, [activeData, threshold, chart, nodesById, contextScope])

  useEffect(() => {
    const { attrs, key } = request

    chart.updateAttribute("correlate.requested", true)
    chart.updateAttribute("correlate.error", null)

    if (chart.getAttribute("correlate.data") && chart.getAttribute("correlate.dataKey") === key) {
      chart.updateAttribute("correlate.loading", false)
      return
    }

    abortControllerRef.current = new AbortController()
    const signal = abortControllerRef.current.signal

    chart.updateAttribute("correlate.loading", true)

    fetchWeights(signal, { attrs, key })

    return () => {
      abortControllerRef.current.abort()
    }
  }, [request.key])

  return { loading, error, data: transformedData }
}

export default useData
