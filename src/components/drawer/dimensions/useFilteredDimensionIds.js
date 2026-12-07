import { useMemo } from "react"
import { useAttributeValue, useChart, useDimensionIds } from "@/components/provider/selectors"
import { matchesSearch } from "@/components/drawer/search"

const useFilteredDimensionIds = search => {
  const chart = useChart()
  const dimensionIds = useDimensionIds()
  const viewDimensions = useAttributeValue("viewDimensions")
  const nodes = useAttributeValue("nodes")
  const nodesById = useAttributeValue("nodesById")
  const groupByLabelDisplay = useAttributeValue("groupByLabelDisplay")

  return useMemo(
    () =>
      dimensionIds.filter(id =>
        matchesSearch([chart.getDimensionName(id), chart.getRawDimensionName(id)], search)
      ),
    [chart, dimensionIds, search, viewDimensions, nodes, nodesById, groupByLabelDisplay]
  )
}

export default useFilteredDimensionIds
