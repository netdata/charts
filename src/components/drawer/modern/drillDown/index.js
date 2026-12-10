import { useCallback, useMemo, useRef } from "react"
import { Flex } from "@netdata/netdata-ui"
import { useChart, useAttribute, useAttributeValue } from "@/components/provider/selectors"
import useData from "../../drillDown/useData"
import DrawerTable, { makeCsvBulkActions } from "../table"
import { Bones, Note } from "../parts"
import GroupByChips from "./groupByChips"
import withShares from "./shares"
import withTotals from "./totals"
import { flattenTree, matchesSearch, normalizeSearch } from "@/components/drawer/search"
import useSearchFocus from "@/components/drawer/useSearchFocus"
import {
  labelColumn,
  contributionColumn,
  anomalyRateColumn,
  minColumn,
  avgColumn,
  maxColumn,
} from "./columns"

const noop = () => {}
const getRowId = row => row.id

const meta = () => ({
  bulkActionsStyles: {
    padding: [1, 0],
  },
})

const DrillDown = () => {
  const chart = useChart()
  const { hierarchicalData: unsharedData, loading, error, groupedBy } = useData()
  const hierarchicalData = useMemo(() => withShares(withTotals(unsharedData || [])), [unsharedData])

  const [expanded, onExpandedChange] = useAttribute("drilldown.expanded")
  const sortBy = useAttributeValue("drilldown.sortBy", [])
  const search = useAttributeValue("drilldown.search", "")
  const tableRef = useRef(null)

  const columns = useMemo(
    () => [
      labelColumn(groupedBy),
      contributionColumn(chart),
      anomalyRateColumn(chart),
      minColumn(chart),
      avgColumn(chart),
      maxColumn(chart),
    ],
    [chart, groupedBy]
  )

  const bulkActions = useMemo(() => makeCsvBulkActions(chart, { suffix: "drill-down" }), [chart])

  const onSortByChange = useCallback(
    sortState => chart.updateAttribute("drilldown.sortBy", sortState),
    [chart]
  )
  const searching = Boolean(normalizeSearch(search))
  const { containerRef, preserveSearchFocus } = useSearchFocus(searching)
  const onSearch = useCallback(
    query => {
      preserveSearchFocus()
      chart.updateAttribute("drilldown.search", query)
    },
    [chart, preserveSearchFocus]
  )
  const searchableData = useMemo(() => flattenTree(hierarchicalData), [hierarchicalData])
  const displayData = useMemo(
    () =>
      searching
        ? searchableData.filter(row => matchesSearch([row.label, row.rawLabel], search))
        : hierarchicalData,
    [hierarchicalData, search, searchableData, searching]
  )
  const getItemKey = useCallback(
    index => tableRef.current?.getRowModel().rows[index]?.id || displayData[index]?.id || index,
    [displayData]
  )
  const virtualizeOptions = useMemo(() => ({ overscan: 1, getItemKey }), [getItemKey])

  if (error)
    return (
      <Flex column gap={2}>
        <Note>Error loading drilldown data: {error}</Note>
        <GroupByChips levels={groupedBy} />
      </Flex>
    )

  const empty = !hierarchicalData || hierarchicalData.length === 0

  if (loading && empty)
    return (
      <Flex aria-label="Loading drill down" aria-busy="true">
        <Bones />
      </Flex>
    )

  if (!loading && empty) return <Note>No data available for the selected time range</Note>

  return (
    <Flex
      flex
      column
      height={{ min: "0px", base: "100%" }}
      overflow="hidden"
      data-testid="chart-drilldown-table-container"
      ref={containerRef}
    >
      <DrawerTable
        surface="cardBackground"
        key={searching ? "search" : "browse"}
        enableSorting
        enableCustomSearch
        dataColumns={columns}
        data={displayData}
        meta={meta}
        sortBy={sortBy}
        globalFilter={search}
        onSearch={onSearch}
        onSortingChange={onSortByChange}
        expanded={searching ? {} : expanded}
        onExpandedChange={searching ? noop : onExpandedChange}
        getRowId={getRowId}
        virtualizeOptions={virtualizeOptions}
        tableRef={tableRef}
        width="100%"
        bulkActions={bulkActions}
        headerChildren={<GroupByChips levels={groupedBy} />}
      />
    </Flex>
  )
}

export default DrillDown
