import { useEffect, useMemo, useRef } from "react"
import {
  useChart,
  useAttributeValue,
  useForceUpdate,
  useImmediateListener,
} from "@/components/provider"
import { fetchChartWeights } from "@/sdk/makeChart/api"
import { getWeightsRequestKey, weightsRequestAttributes } from "@/sdk/makeChart/api/weightsRequest"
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

const getTimeRange = (selection, onSelection, dateWindow) => {
  if (onSelection) {
    const [highlightAfter, highlightBefore] = selection
    return { highlightAfter, highlightBefore }
  }

  const [start, end] = dateWindow
  return { highlightAfter: Math.floor(start / 1000), highlightBefore: Math.ceil(end / 1000) }
}

export const correlationPoints = 500

export const getCorrelationRequest = (
  chart,
  { selection, onSelection, dateWindow = chart.getDateWindow() } = {}
) => {
  const method = chart.getAttribute("correlate.method", "volume")
  const attrs = {
    ...getCorrelationQueryAttributes({
      timeRange: getTimeRange(selection, onSelection, dateWindow),
      method,
      aggregation: chart.getAttribute("correlate.aggregation", "average"),
      dataType: chart.getAttribute("correlate.dataType", ""),
      nodesScope: chart.getFilteredAvailableNodeIds(),
    }),
    liveRequestBefore: Math.ceil(dateWindow[1] / 1000),
    ...(method !== "ks2" && { points: correlationPoints }),
  }
  const { highlightAfter, highlightBefore } = getTimeRange(selection, onSelection, dateWindow)
  return {
    attrs,
    window: [highlightAfter, highlightBefore],
    key: getWeightsRequestKey(chart, attrs),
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

  const fetchWeights = async (signal, { attrs, key, window }) => {
    try {
      const response = await fetchChartWeights(chart, { attrs, signal })

      if (!signal.aborted) {
        chart.updateAttributes({
          "correlate.data": response,
          "correlate.dataKey": key,
          "correlate.window": window,
        })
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
  useImmediateListener(
    () => chart.onAttributesChange(weightsRequestAttributes, forceUpdate),
    [chart]
  )

  const scanKey = JSON.stringify(scanDeps)
  const storedScan = useAttributeValue("correlate.scan")
  const freshWindow = useMemo(() => chart.getDateWindow(), scanDeps)
  const dateWindow = storedScan?.key === scanKey ? storedScan.dateWindow : freshWindow

  useEffect(() => {
    if (storedScan?.key !== scanKey)
      chart.updateAttribute("correlate.scan", { key: scanKey, dateWindow })
  }, [scanKey])
  const request = getCorrelationRequest(chart, { selection, onSelection, dateWindow })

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

    fetchWeights(signal, { attrs, key, window: request.window })

    return () => {
      abortControllerRef.current.abort()
    }
  }, [request.key])

  return { loading, error, data: transformedData }
}

export default useData
