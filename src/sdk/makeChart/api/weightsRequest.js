import { getChartWeightsPayload } from "./index"

export const weightsRequestAttributes = [
  "host",
  "agent",
  "after",
  "before",
  "highlightAfter",
  "highlightBefore",
  "baselineAfter",
  "baselineBefore",
  "points",
  "containerWidth",
  "pixelsPerPoint",
  "chartType",
  "chartLibrary",
  "groupingMethod",
  "groupingTime",
  "viewUpdateEvery",
  "context",
  "selectedContexts",
  "contextScope",
  "nodes",
  "nodesScope",
  "selectedNodes",
  "selectedNodeLabelsFilter",
  "selectedInstances",
  "selectedDimensions",
  "dimensionsScope",
  "selectedLabels",
  "labelsScope",
  "aggregationMethod",
  "groupBy",
  "groupByLabel",
  "method",
  "options",
  "urlOptions",
  "eliminateZeroDimensions",
  "nulls2zero",
  "groupByLabelDisplay",
]

export const getWeightsRequestKey = (chart, attrs = {}) => {
  const { host, agent } = chart.getAttributes()

  return JSON.stringify({
    host,
    agent: !!agent,
    payload: getChartWeightsPayload(chart, { liveRequestBefore: 0, ...attrs }),
  })
}
