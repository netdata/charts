import { useCallback } from "react"
import { useAttributeValue, useChart } from "@/components/provider"
import { getMergedLabelVisibility } from "./columns"

const emptyVisibility = {}

const getMergedKey = columns => Object.keys(getMergedLabelVisibility(columns) || {}).join("|")

const fromKey = key =>
  key
    ? key.split("|").reduce((visibility, id) => {
        visibility[id] = false
        return visibility
      }, {})
    : emptyVisibility

export const useModernColumnVisibility = (columns, enabled = true) => {
  const chart = useChart()
  const key = enabled ? getMergedKey(columns) : ""
  const stored = useAttributeValue("modernColumnVisibility")
  const current = stored?.key === key ? stored : { key, visibility: fromKey(key) }

  const setVisibility = useCallback(
    value => {
      const prev = chart.getAttribute("modernColumnVisibility")
      const visibility = prev?.key === key ? prev.visibility : fromKey(key)

      chart.updateAttribute("modernColumnVisibility", {
        key,
        visibility: typeof value === "function" ? value(visibility) : value,
      })
    },
    [chart, key]
  )

  return [current.visibility, setVisibility]
}

export default useModernColumnVisibility
