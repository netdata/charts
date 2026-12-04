import { useCallback, useMemo } from "react"
import { Flex, TextSmall } from "@netdata/netdata-ui"
import { uppercase } from "@/helpers/objectTransform"
import {
  useChart,
  useDimensionIds,
  useVisibleDimensionIds,
  useAttributeValue,
} from "@/components/provider/selectors"
import {
  labelColumn,
  valueColumn,
  anomalyColumn,
  minColumn,
  avgColumn,
  maxColumn,
  medianColumn,
  stdDevColumn,
  p95Column,
  rangeColumn,
  volumeColumn,
} from "./columns"
import ValuePointControl, { ValuePointProvider, useResolvedValuePoint } from "./point"
import useDimensionValueCache from "../../dimensions/useDimensionValueCache"
import { matchesSearch } from "@/components/drawer/search"
import { hasVolume, getDimensionsUnits } from "@/helpers/statistics"
import useScope from "../useScope"
import { formatRange } from "../../format"
import DrawerTable, { makeCsvBulkActions } from "../table"

const useColumns = (period, selection, options = {}) => {
  const chart = useChart()
  const rangeLabel =
    period === "highlight" && selection ? ` · ${formatRange(chart, selection)}` : ""

  return useMemo(() => {
    const columnOptions = { period, ...options }

    return [
      {
        id: "Dimensions",
        header: () => <TextSmall>Dimensions</TextSmall>,
        headerString: () => "",
        fullWidth: true,
        columns: [labelColumn(chart), valueColumn(chart, columnOptions)],
      },
      {
        id: "visible",
        header: () => (
          <TextSmall>
            {`${period === "highlight" ? "Selected area" : uppercase(period)} points${rangeLabel}`}
          </TextSmall>
        ),
        headerString: () => "",
        fullWidth: true,
        columns: [
          minColumn(chart, columnOptions),
          avgColumn(chart, columnOptions),
          maxColumn(chart, columnOptions),
          anomalyColumn(chart, columnOptions),
          medianColumn(chart, columnOptions),
          stdDevColumn(chart, columnOptions),
          p95Column(chart, columnOptions),
          rangeColumn(chart, columnOptions),
          ...(options.withVolume ? [volumeColumn(chart, columnOptions)] : []),
        ],
      },
    ]
  }, [period, rangeLabel, options.valueCache, options.withVolume])
}

const meta = (row, cell, index) => ({
  cellStyles: {
    ...(row?.getIsExpanded?.() && { background: "columnHighlight", backgroundOpacity: 0.7 }),
    ...(row.depth > 0 && { backgroundOpacity: 0.4 }),
    ...(row.depth > 0 && index === 0 && { border: { side: "left", size: "4px" } }),
  },
  bulkActionsStyles: {
    padding: [1, 0],
  },
})

const Dimensions = () => {
  const dimensionIds = useDimensionIds()

  const { selection, onSelection } = useScope()
  const period = onSelection ? "highlight" : "window"

  const showAdvancedStats = useAttributeValue("drawer.showAdvancedStats", false)
  const chart = useChart()
  const withVolume = hasVolume(getDimensionsUnits(chart, useVisibleDimensionIds()))
  const valueCache = useDimensionValueCache(period, {
    includeAdvancedStats: showAdvancedStats,
    followHover: false,
  })
  const valuePoint = useResolvedValuePoint()
  const columns = useColumns(period, selection, { valueCache, withVolume })

  const search = useAttributeValue("drawer.valuesSearch", "")
  const sortBy = useAttributeValue("drawer.valuesSortBy", [])
  const onSortingChange = useCallback(
    sortState => chart.updateAttribute("drawer.valuesSortBy", sortState),
    [chart]
  )
  const onSearch = useCallback(
    query => chart.updateAttribute("drawer.valuesSearch", query),
    [chart]
  )
  const filteredDimensionIds = useMemo(
    () =>
      dimensionIds.filter(id =>
        matchesSearch([chart.getDimensionName(id), chart.getRawDimensionName(id)], search)
      ),
    [chart, dimensionIds, search]
  )

  const sortableDimensionIds = useMemo(
    () => [...filteredDimensionIds],
    [filteredDimensionIds, valuePoint.point, valuePoint.index]
  )

  const columnVisibility = useMemo(
    () => ({
      median: showAdvancedStats,
      stddev: showAdvancedStats,
      p95: showAdvancedStats,
      range: showAdvancedStats,
      volume: showAdvancedStats,
    }),
    [showAdvancedStats]
  )

  const bulkActions = useMemo(() => makeCsvBulkActions(chart), [chart])

  return (
    <ValuePointProvider value={valuePoint}>
      <Flex
        flex
        column
        gap={2}
        height={{ min: "0px", base: "100%" }}
        overflow="hidden"
        data-testid="chart-values-table-container"
      >
        <DrawerTable
          surface="cardBackground"
          key={period}
          enableSorting
          sortBy={sortBy}
          onSortingChange={onSortingChange}
          enableColumnVisibility
          columnVisibility={columnVisibility}
          enableCustomSearch
          headerChildren={<ValuePointControl {...valuePoint} />}
          dataColumns={columns}
          data={sortableDimensionIds}
          globalFilter={search}
          onSearch={onSearch}
          meta={meta}
          width="100%"
          bulkActions={bulkActions}
        />
      </Flex>
    </ValuePointProvider>
  )
}

export default Dimensions
