import { useCallback, useMemo, useRef } from "react"
import { Button, Flex } from "@netdata/netdata-ui"
import { useAttribute, useAttributeValue, useChart } from "@/components/provider"
import { matchesSearch, normalizeSearch } from "@/components/drawer/search"
import useSearchFocus from "@/components/drawer/useSearchFocus"
import Controls from "./controls"
import { Note, actionProps } from "../parts"
import DrawerTable, { makeCsvBulkActions } from "../table"
import { nameColumn, correlationColumn, changeColumn, sparklineColumn } from "./columns"
import { rankedColumns } from "./rankedColumns"
import { rankDimensions, withSummaries } from "./summary"
import { loadLatest } from "./latest"
import { plural } from "../../format"

const noop = () => {}
const meta = { searchContainerStyles: { flex: false, width: "140px" } }
const cannotExpand = () => false

const getRowId = row => row.rowId
const getRowCanExpand = row => row.original.kind === "context"

const CorrelationTable = ({ data }) => {
  const tableRef = useRef(null)
  const [expanded = {}, setExpanded] = useAttribute("correlate.expanded")
  const [search = "", setSearch] = useAttribute("correlate.search")
  const chart = useChart()
  const latest = useMemo(() => new Map(), [])
  const ranked = useAttributeValue("correlate.view", "context") === "ranked"
  const contexts = useMemo(() => (ranked ? null : withSummaries(data)), [data, ranked])
  const rankedRows = useMemo(() => (ranked ? rankDimensions(data) : null), [data, ranked])
  const contextOrder = useMemo(() => data.map(context => context.context), [data])
  const columns = useMemo(
    () =>
      ranked
        ? rankedColumns(chart, contextOrder, latest)
        : [nameColumn(), correlationColumn(chart), changeColumn(chart), sparklineColumn(latest)],
    [chart, contextOrder, latest, ranked]
  )
  const bulkActions = useMemo(
    () =>
      makeCsvBulkActions(chart, {
        suffix: "correlate",
        prepare: (_, table) => loadLatest(chart, table.getRowModel().rows, latest),
      }),
    [chart, latest]
  )
  const searching = Boolean(normalizeSearch(search))
  const { containerRef, preserveSearchFocus } = useSearchFocus(searching)
  const searchableData = useMemo(
    () =>
      !searching
        ? null
        : ranked
          ? rankedRows
          : contexts.flatMap(context => [
              { ...context, children: undefined, searchDepth: 0 },
              ...(context.children || []).map(dimension => ({
                ...dimension,
                children: undefined,
                searchDepth: 1,
                searchSiblings: context.children,
              })),
            ]),
    [contexts, rankedRows, ranked, searching]
  )
  const displayData = useMemo(
    () =>
      searching
        ? searchableData.filter(row =>
            matchesSearch(
              row.kind === "context"
                ? [row.contextName, row.context]
                : [row.dimensionName, row.nodeName, row.nodeRawName, row.contextName, row.context],
              search
            )
          )
        : ranked
          ? rankedRows
          : contexts,
    [contexts, ranked, rankedRows, search, searchableData, searching]
  )
  const dimensionCount = useMemo(() => {
    const dimensionIds = new Set()
    const childrenByContext = new Map((contexts || []).map(context => [context.rowId, context]))

    displayData.forEach(row => {
      if (row.kind === "dimension") dimensionIds.add(row.rowId)
      else
        (row.children || childrenByContext.get(row.rowId)?.children || []).forEach(child =>
          dimensionIds.add(child.rowId)
        )
    })

    return dimensionIds.size
  }, [contexts, displayData])
  const contextCount = useMemo(
    () => new Set(displayData.map(row => row.context)).size,
    [displayData]
  )
  const allExpanded =
    searching || expanded === true || data.every(context => Boolean(expanded?.[context.rowId]))
  const getItemKey = useCallback(
    index => tableRef.current?.getRowModel().rows[index]?.id || displayData[index]?.rowId || index,
    [displayData]
  )
  const virtualizeOptions = useMemo(() => ({ overscan: 1, getItemKey }), [getItemKey])

  const onSearch = useCallback(
    query => {
      preserveSearchFocus()
      setSearch(query)
    },
    [preserveSearchFocus, setSearch]
  )

  return (
    <Flex flex column height={{ min: "0px", base: "100%" }} overflow="hidden" ref={containerRef}>
      <DrawerTable
        surface="cardBackground"
        headerActionsBeforeChildren
        headerChildren={
          <>
            <Flex alignItems="center" gap={2} flexWrap flex={false} width={{ max: "100%" }}>
              <Controls />
            </Flex>
            <Flex alignItems="center" gap={2} flex={false}>
              <Note whiteSpace="nowrap" data-testid="drawer-correlate-summary">
                {`${plural(dimensionCount, "dimension")} across ${plural(contextCount, "context")}`}
              </Note>
              {!ranked && (
                <Button
                  {...actionProps}
                  compact
                  label={allExpanded ? "Collapse all" : "Expand all"}
                  disabled={searching}
                  onClick={() => setExpanded(allExpanded ? {} : true)}
                />
              )}
            </Flex>
          </>
        }
        enableCustomSearch
        meta={meta}
        dataColumns={columns}
        data={displayData}
        expanded={searching ? {} : expanded}
        onExpandedChange={searching ? noop : setExpanded}
        globalFilter={search}
        onSearch={onSearch}
        getRowId={getRowId}
        getRowCanExpand={searching ? cannotExpand : getRowCanExpand}
        virtualizeOptions={virtualizeOptions}
        tableRef={tableRef}
        width="100%"
        bulkActions={bulkActions}
      />
    </Flex>
  )
}

export default CorrelationTable
