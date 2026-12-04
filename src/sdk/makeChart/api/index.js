import fetchAgentData from "./fetchAgentData"
import fetchAgentWeights, { getPayload as getAgentWeightsPayload } from "./fetchAgentWeights"
import fetchCloudData from "./fetchCloudData"
import fetchCloudWeights, { getPayload as getCloudWeightsPayload } from "./fetchCloudWeights"
import { withDataRequestAuth } from "../../dataQuery/request"

export * from "./helpers"
export { default as fetchInstanceLabels, parseInstanceLabels } from "./fetchInstanceLabels"

export const fetchChartData = (chart, options) => {
  const { agent } = chart.getAttributes()
  options = withDataRequestAuth(chart.getAttributes(), options)

  return agent ? fetchAgentData(chart, options) : fetchCloudData(chart, options)
}

export const getChartWeightsPayload = (chart, attrs) =>
  chart.getAttribute("agent")
    ? getAgentWeightsPayload(chart, attrs)
    : getCloudWeightsPayload(chart, attrs)

export const fetchChartWeights = (chart, options) => {
  const { agent } = chart.getAttributes()
  options = {
    ...options,
    ...((chart.getAttribute("bearer") || chart.getAttribute("xNetdataBearer")) && {
      headers: {
        ...(chart.getAttribute("bearer")
          ? { Authorization: `Bearer ${chart.getAttribute("bearer")}` }
          : {
              "X-Netdata-Auth": `Bearer ${chart.getAttribute("xNetdataBearer")}`,
            }),
      },
    }),
  }

  if (chart.getWeights) return chart.getWeights(chart, options)

  return agent ? fetchAgentWeights(chart, options) : fetchCloudWeights(chart, options)
}
