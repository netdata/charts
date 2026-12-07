import { buildDataRequest } from "../../dataQuery/request"
import { getChartDataRequestAttributes } from "./helpers"

export const getChartDataRequest = (chart, attrs, agent = !!chart.getAttribute("agent")) =>
  buildDataRequest({ ...getChartDataRequestAttributes(chart, attrs), agent })

export const getDataRequestKey = chart =>
  JSON.stringify(getChartDataRequest(chart, { liveRequestBefore: 0 }))
