import { Flex, TextMicro, TextSmall } from "@netdata/netdata-ui"
import Sparkline from "../../correlate/sparkline"
import { Explain, definitions } from "../explain"
import { useAttributeValue } from "@/components/provider"
import { formatChange, notAvailable } from "../../format"
import { formatScore } from "./format"
import { summarise } from "./summary"
import {
  ContextChange,
  ContextName,
  ContextTrend,
  ChangePill,
  ScoreCell,
  valueColumnSize,
} from "./cells"

const valueColumnMinSize = 120

const compareNumbers = (a, b) => (a === b ? 0 : a > b ? 1 : -1)

const sortByNumber = getNumber => (rowA, rowB) =>
  compareNumbers(getNumber(rowA.original) ?? -Infinity, getNumber(rowB.original) ?? -Infinity)

const methodDescriptions = {
  volume: "Volume method: relative change of the average, weighted by how consistent it was",
  ks2: "KS2 method: how unlikely it is that the window and the period before have the same distribution",
}

const CorrelationHeader = () => {
  const method = useAttributeValue("correlate.method", "volume")

  return (
    <Explain
      content={`Rank among all scanned metrics by how much they changed versus the period before (${
        methodDescriptions[method] || method
      }). 100% is the biggest change. It is a rank, not a correlation or a size: use Change for the size. A context shows the rank of its best dimension.`}
    >
      <TextSmall strong>Correlation</TextSmall>
    </Explain>
  )
}

const getMetricName = item =>
  item.kind === "context"
    ? item.contextName
    : `${item.dimensionName} (${item.nodeName} • ${item.context})`

const getCorrelationWeight = item =>
  item.kind === "context" ? item.minWeight : item.correlationWeight

const getSummary = item => item.summary || summarise(item)

const getPercentChange = item =>
  item.kind === "dimension"
    ? item.percentChange
    : (getSummary(item).strongest?.percentChange ?? null)

const getChangeString = (chart, item) => {
  const source = item.kind === "dimension" ? item : getSummary(item).strongest
  if (!source || source.baselineAvg === 0) return notAvailable

  return formatChange(chart, source.percentChange, { ascii: true })
}

const getScoreString = (chart, item) => `${formatScore(chart, getCorrelationWeight(item))}%`

export const nameColumn = () => ({
  id: "name",
  header: (
    <Explain content="The metric, with the node and context it belongs to.">
      <TextSmall strong>Metric</TextSmall>
    </Explain>
  ),
  headerString: () => "Metric",
  accessorFn: getMetricName,
  renderString: row => getMetricName(row.original),
  enableGlobalFilter: true,
  size: 300,
  minSize: 160,
  maxSize: 900,
  cell: ({ row }) => {
    const item = row.original

    if (item.kind === "context")
      return <ContextName row={row} item={item} summary={getSummary(item)} />

    return (
      <Flex
        column
        gap={1}
        padding={[0, 0, 0, (item.searchDepth ?? row.depth) * 3]}
        width={{ min: "0px", base: "100%" }}
      >
        <TextSmall
          title={`Metric: ${item.dimensionName}\nContext: ${item.context}\nNode: ${item.nodeName}`}
          whiteSpace="normal"
          wordBreak="break-word"
        >
          {item.dimensionName}
        </TextSmall>
        <TextMicro color="textDescription" whiteSpace="normal" wordBreak="break-word">
          {item.nodeName} • {item.context}
        </TextMicro>
      </Flex>
    )
  },
})

export const correlationColumn = chart => ({
  id: "correlation",
  header: <CorrelationHeader />,
  headerString: () => "Correlation",
  accessorFn: item => getScoreString(chart, item),
  renderString: row => getScoreString(chart, row.original),
  enableGlobalFilter: false,
  size: valueColumnSize,
  minSize: valueColumnMinSize,
  maxSize: 160,
  fullWidth: true,
  cell: ({ row }) => {
    const item = row.original

    return (
      <ScoreCell
        weight={getCorrelationWeight(item)}
        hint={item.kind === "dimension" ? item.correlationStrength : null}
      />
    )
  },
  sortingFn: sortByNumber(getCorrelationWeight),
})

export const changeColumn = chart => ({
  id: "change",
  header: (
    <Explain content={definitions.correlationChange}>
      <TextSmall strong>Change</TextSmall>
    </Explain>
  ),
  headerString: () => "Change",
  accessorFn: item => getChangeString(chart, item),
  renderString: row => getChangeString(chart, row.original),
  enableGlobalFilter: false,
  size: valueColumnSize,
  minSize: valueColumnMinSize,
  maxSize: 140,
  fullWidth: true,
  cell: ({ row }) => {
    if (row.original.kind !== "dimension")
      return <ContextChange summary={getSummary(row.original)} />

    return <ChangePill item={row.original} testId="drawer-correlate-change" />
  },
  sortingFn: sortByNumber(getPercentChange),
})

export const sparklineColumn = (latest = new Map()) => ({
  id: "sparkline",
  header: (
    <Flex alignItems="center" gap={1} width="100%">
      <Flex flex={false} basis={`${valueColumnSize}px`} width={`${valueColumnSize}px`}>
        <Explain content="The last point of the trend line, in the metric's unit. It comes from a separate query, so it is not the window average that Change uses.">
          <TextSmall strong>Latest</TextSmall>
        </Explain>
      </Flex>
      <Explain content="The metric's values across the selected window.">
        <TextSmall strong>Trend</TextSmall>
      </Explain>
    </Flex>
  ),
  headerString: () => "Latest",
  renderString: row =>
    row.original.kind === "dimension" ? (latest.get(row.original.rowId) ?? "-") : "",
  size: 300,
  minSize: 260,
  maxSize: 420,
  cell: ({ row }) => {
    if (row.original.kind !== "dimension")
      return <ContextTrend item={row.original} summary={getSummary(row.original)} />

    const dimensions = row.original.searchSiblings ||
      row.getParentRow()?.original.children || [row.original]

    return (
      <Flex width="100%" height="32px">
        <Sparkline dimension={row.original} dimensions={dimensions} />
      </Flex>
    )
  },
})
