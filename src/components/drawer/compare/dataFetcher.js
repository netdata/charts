import pick from "lodash/pick"
import { getPointValue } from "@/sdk/makeChart/getPointValue"
import { getPayloadDimensionIds } from "../payloadDimensionIds"

const comparisonRequests = new WeakMap()
const syntheticLabels = ["ANOMALY_RATE", "ANNOTATIONS"]

const fetchKeyAttributes = [
  "after",
  "before",
  "points",
  "selectedContexts",
  "context",
  "nodesScope",
  "contextScope",
  "labelsScope",
  "selectedInstances",
  "selectedDimensions",
  "selectedLabels",
  "aggregationMethod",
  "groupBy",
  "groupByLabel",
  "postGroupBy",
  "postGroupByLabel",
  "postAggregationMethod",
  "showPostAggregations",
  "agent",
  "host",
  "nulls2zero",
]

export const compareRequestAttributes = [
  ...fetchKeyAttributes,
  "selectedNodes",
  "selectedNodeLabelsFilter",
  "nodesById",
]

export const getCompareRequestKey = chart =>
  JSON.stringify({
    ...pick(chart.getAttributes(), fetchKeyAttributes),
    selectedNodes: chart.getFilteredNodeIds(),
  })

export const getCurrentTimeRange = chart => {
  const [after, before] = chart.getDateWindow()

  return {
    after: Math.floor(after / 1000),
    before: Math.floor(before / 1000),
  }
}

export const getComparisonPeriods = ({ after, before }, customPeriods = []) => {
  const basePeriod = {
    id: "selected",
    label: "Window",
    after,
    before,
    isBase: true,
  }

  const comparisonPeriods = customPeriods.map(period => ({
    ...period,
    after: after - period.offsetSeconds,
    before: before - period.offsetSeconds,
  }))

  return [basePeriod, ...comparisonPeriods]
}

const getComparisonValue = (cell, point) => {
  const value = getPointValue(cell, point)

  if (typeof value === "undefined") throw new Error("Invalid comparison data point")
  if (value !== null && typeof value !== "number") throw new Error("Invalid comparison data value")

  return value
}

export const normalizeComparisonPayload = rawPayload => {
  const result = rawPayload?.result
  const view = rawPayload?.view

  if (!result || !Array.isArray(result.labels) || !Array.isArray(result.data))
    throw new Error("Invalid comparison response")

  const labels = result.labels
  const dimensionIds = getPayloadDimensionIds(rawPayload)
  if (!dimensionIds) throw new Error("Invalid comparison response")

  const missingSyntheticLabels = syntheticLabels.filter(label => !labels.includes(label))
  const data = result.data.map(row => {
    if (!Array.isArray(row) || row.length !== labels.length || typeof row[0] !== "number")
      throw new Error("Invalid comparison data row")

    const normalizedRow = new Array(labels.length + missingSyntheticLabels.length)
    normalizedRow[0] = row[0]

    for (let index = 1; index < labels.length; index++)
      normalizedRow[index] = getComparisonValue(row[index], result.point)

    normalizedRow.fill(null, labels.length)
    return normalizedRow
  })

  return {
    labels: [...labels, ...missingSyntheticLabels],
    dimensionIds,
    data,
    viewUpdateEvery: view?.update_every,
  }
}

export const getMainPeriodPayload = chart => {
  if (!chart.getAttribute("loaded")) return null

  return {
    ...chart.getPayload(),
    dimensionIds: chart.getPayloadDimensionIds(),
    viewUpdateEvery: chart.getAttribute("viewUpdateEvery", 1),
  }
}

const isSameBatch = (request, { sourcePayload, viewUpdateEvery, periodsKey, requestKey }) =>
  request?.requestKey === requestKey &&
  request?.sourcePayload === sourcePayload &&
  request.viewUpdateEvery === viewUpdateEvery &&
  request.periodsKey === periodsKey

const fetchPeriod = async (chart, period, controller) => {
  try {
    const rawPayload = await chart.getChart(chart, {
      attrs: {
        after: period.after,
        before: period.before,
      },
      signal: controller.signal,
    })

    return {
      ...period,
      payload: normalizeComparisonPayload(rawPayload),
      error: null,
    }
  } catch (error) {
    if (error.name === "AbortError") throw error

    return {
      ...period,
      payload: null,
      error: error.message || "Failed to load comparison period",
    }
  }
}

export const fetchComparisonData = chart => {
  const mainPayload = getMainPeriodPayload(chart)
  if (!mainPayload) return Promise.resolve([])

  const sourcePayload = chart.getPayload()
  const viewUpdateEvery = chart.getAttribute("viewUpdateEvery", 1)
  const periods = getComparisonPeriods(
    getCurrentTimeRange(chart),
    chart.getAttribute("customPeriods", [])
  )
  const batch = {
    sourcePayload,
    viewUpdateEvery,
    periodsKey: JSON.stringify(periods),
    requestKey: getCompareRequestKey(chart),
  }
  const activeRequest = comparisonRequests.get(chart)

  if (isSameBatch(activeRequest, batch)) return activeRequest.promise
  activeRequest?.controller.abort()

  const controller = new AbortController()
  const request = { ...batch, controller, promise: null }

  chart.updateAttribute("compareLoading", true)
  chart.updateAttribute("compareError", null)

  request.promise = Promise.all(
    periods.slice(1).map(period => fetchPeriod(chart, period, controller))
  )
    .then(historicalPeriods => {
      const results = [
        {
          ...periods[0],
          payload: mainPayload,
          error: null,
        },
        ...historicalPeriods,
      ]

      if (comparisonRequests.get(chart) === request) {
        chart.updateAttributes({ comparePeriods: results, compareKey: request.requestKey })
        chart.updateAttribute("compareLoading", false)
      }

      return results
    })
    .catch(error => {
      if (error.name === "AbortError" || comparisonRequests.get(chart) !== request) return []

      chart.updateAttribute("compareError", error.message)
      chart.updateAttribute("compareLoading", false)
      throw error
    })
    .finally(() => {
      if (comparisonRequests.get(chart) === request) comparisonRequests.delete(chart)
    })

  comparisonRequests.set(chart, request)
  return request.promise
}
