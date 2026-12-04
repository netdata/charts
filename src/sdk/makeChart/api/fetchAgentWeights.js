import {
  getChartURLOptions,
  getChartPayload,
  getWeightsWindow,
  parseWeightsResponse,
} from "./helpers"
import { getWeightsBaseline } from "@/sdk/correlationBaseline"
import { agentScopeParams } from "@/sdk/dataQuery/request"

const wildcard = "*"

export const getPayload = (chart, attrs = {}) => {
  const chartAttributes = chart.getAttributes()
  const chartPayload = getChartPayload(chart, attrs)
  const { after, before, points, time_group, time_resampling } = chartPayload
  const weightsWindow = getWeightsWindow(chart, attrs, chartPayload)

  const {
    selectedContexts,
    context,
    nodesScope,
    contextScope,
    dimensionsScope,
    labelsScope,
    selectedNodes = chart.getFilteredNodeIds(),
    selectedInstances,
    selectedDimensions,
    selectedLabels,
    aggregationMethod,
    groupBy,
    groupByLabel,
    options = getChartURLOptions(chart),
    method,
    baselineAfter,
    baselineBefore,
  } = { ...chartAttributes, ...attrs }

  const baseline = getWeightsBaseline({
    method,
    ...weightsWindow,
    baselineAfter: baselineAfter || after,
    baselineBefore: baselineBefore || before,
  })

  return {
    format: "json",
    options: Array.isArray(options) ? options.join("|") : "",
    contexts:
      (Array.isArray(selectedContexts) ? selectedContexts.join("|") : "") || context || wildcard,
    scope_contexts: (Array.isArray(contextScope) ? contextScope.join("|") : "") || wildcard,
    scope_nodes: (Array.isArray(nodesScope) ? nodesScope.join("|") : "") || wildcard,
    ...agentScopeParams({ dimensionsScope, labelsScope }),
    nodes: (Array.isArray(selectedNodes) ? selectedNodes.join("|") : "") || wildcard,
    instances: (Array.isArray(selectedInstances) ? selectedInstances.join("|") : "") || wildcard,
    dimensions: (Array.isArray(selectedDimensions) ? selectedDimensions.join("|") : "") || wildcard,
    labels: (Array.isArray(selectedLabels) ? selectedLabels.join("|") : "") || wildcard,
    group_by: Array.isArray(groupBy) ? groupBy.join("|") : "",
    ...(Array.isArray(groupByLabel) &&
      groupByLabel.length && { group_by_label: groupByLabel.join("|") }),
    aggregation: aggregationMethod,
    ...chartPayload,
    ...weightsWindow,
    baseline_after: baseline.after,
    baseline_before: baseline.before,
    method: method || "volume",
    points,
    time_group: time_group || "average",
    time_resampling,
  }
}

export default (chart, { attrs, ...options } = {}) => {
  const { host } = chart.getAttributes()

  const payload = getPayload(chart, attrs)

  const query = new URLSearchParams(payload).toString()
  const url = `${host}/weights?${query}`

  return fetch(url, options).then(parseWeightsResponse)
}
