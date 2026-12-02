import { useMemo } from "react"
import isEmpty from "lodash/isEmpty"
import { useChart, useDimensionIds, useAttributeValue } from "@/components/provider"

export const useTableMatrix = () => {
  const chart = useChart()
  const dimensionIds = useDimensionIds()
  const searchQuery = useAttributeValue("searchQuery")
  const hover = useAttributeValue("hoverX")

  const display = useAttributeValue("groupByLabelDisplay")
  const view = useAttributeValue("viewDimensions")
  const groupedView = !isEmpty(display) && view
  const groups = chart.getDimensionGroups()
  const tableColumns = chart.getAttribute("tableColumns")

  const [rowGroups, contextGroups, labels, groupedDisplay] = useMemo(() => {
    return chart.getTableMatrix()
  }, [chart, dimensionIds, groups, tableColumns, groupedView, display])

  const matcher = useMemo(() => {
    if (!searchQuery) return null
    try {
      const re = new RegExp(searchQuery)
      return value => re.test(value)
    } catch {
      return value => value.includes(searchQuery)
    }
  }, [searchQuery])

  const data = useMemo(() => {
    return Object.keys(rowGroups).reduce((h, g) => {
      const ids = rowGroups[g]
      if (matcher) {
        const matches = text =>
          typeof text === "string" && (text.includes(searchQuery) || matcher(text))
        const keep = groupedDisplay
          ? ids.some(matches) ||
            labels.some(label => matches(chart.getDimensionName(ids[0], groups.indexOf(label))))
          : matcher(g)
        if (!keep) return h
      }

      h.push({
        key: g,
        ids: matcher && !groupedDisplay ? ids.filter(matcher) : ids,
        contextGroups,
      })
      return h
    }, [])
  }, [chart, matcher, searchQuery, rowGroups, hover, contextGroups, groupedDisplay, groups, labels])

  return {
    rowGroups,
    contextGroups,
    labels,
    data,
    groups,
    tableColumns,
    dimensionIds,
  }
}

export default useTableMatrix
