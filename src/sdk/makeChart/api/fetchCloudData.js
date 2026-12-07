import { fetchDataRequest } from "../../dataQuery/transport"
import { getChartDataRequest } from "./dataRequest"

export default (chart, { attrs, ...options } = {}) =>
  fetchDataRequest(getChartDataRequest(chart, attrs, false), options, {
    rejectHttpErrors: false,
    wrapJsonErrors: false,
  })
