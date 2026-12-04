import { Button, Flex, TextSmall, getColor } from "@netdata/netdata-ui"
import chevronDown from "@netdata/netdata-ui/dist/components/icon/assets/chevron_down.svg"
import Icon from "@/components/icon"
import { useTheme } from "styled-components"
import { SquareSwatch } from "@/components/modern/swatch"
import { SmallNumeral } from "@/components/modern/numerals"
import { getAnomalyColor } from "@/components/modern/anomaly"
import { ModernHeader } from "@/components/modern/table/columns"
import Meter from "@/components/modern/table/meter"
import { useChart, useAttributeValue } from "@/components/provider"
import RowAction from "@/components/modern/rowAction"
import ValueWithUnit from "@/components/line/dimensions/valueWithUnit"
import { Explain, definitions } from "../explain"
import { valueString } from "../../valueFormat"
import { formatAnomalyRate, formatShare } from "../../format"
import getRowTarget from "./rowTarget"
import { getSharedUnitDimensionId } from "../../drillDown/units"

const noLabels = []

const valueColumnSize = 120
const valueColumnMinSize = 96

const makeHeader =
  label =>
  ({ column }) => (
    <Flex width="100%" justifyContent="end">
      <ModernHeader label={label} sorted={column?.getIsSorted?.() || false} />
    </Flex>
  )

const nameExplanation =
  "The item at this level of the grouping, such as a node, instance or dimension."
const shareExplanation =
  "This item's average over the window as a part of all items at the same level, by absolute value. Shares add up to 100%."
const minExplanation =
  "Lowest value in the window. For a group: not available, as the lowest total needs every moment."
const maxExplanation =
  "Highest value in the window. For a group: not available, as the highest total needs every moment."
const mixedUnitsExplanation =
  "Not available for a group: its members have different units, so their averages can't be added."
const mixedUnitSharesExplanation =
  "Not available: these rows have different units, so their shares can't be compared."
const avgExplanation =
  "Average value over the window, in the chart's unit. For a group: the total across its members, the sum of their averages."
const noGroupExtremeExplanation =
  "Not available for a group: the lowest and highest total need every moment, which this view doesn't load."
const crossesZeroExplanation =
  "Not available: values cross zero, so the absolute figure can't be derived from this data."

const sortByNumber = getNumber => (rowA, rowB) => {
  const a = getNumber(rowA.original) ?? -Infinity
  const b = getNumber(rowB.original) ?? -Infinity

  return a === b ? 0 : a > b ? 1 : -1
}

const getShare = item => item.share
const getAnomalyRate = item => item.anomalyRate

const NameCell = ({ getValue, row, groupByOrder }) => {
  const chart = useChart()
  const swatchColor = chart.selectDimensionColor(row.original.id)
  const groupByLabel = useAttributeValue("drilldown.groupByLabel", noLabels)
  const target = getRowTarget(row.original, groupByOrder, groupByLabel)
  const nextGroupByType = groupByOrder[(row.original.level || 0) + 1]
  const expandLabel =
    {
      dimension: "dimensions",
      node: "nodes",
      instance: chart.intl("instance", { count: 2 }),
      label: "labels",
    }[nextGroupByType] || "values"

  const toggle = event => {
    event.preventDefault()
    event.stopPropagation()
    row.getToggleExpandedHandler?.()?.(event)
    setTimeout(() => event.target?.scrollIntoView?.({ behavior: "smooth", block: "nearest" }))
  }

  return (
    <Flex
      justifyContent="between"
      alignItems="center"
      gap={2}
      padding={[0, 0, 0, (row.original.searchDepth ?? row.depth) * 3]}
      width="100%"
    >
      <Flex alignItems="center" gap={2} flex="1 1 0" minWidth={0}>
        {swatchColor && (
          <SquareSwatch swatchColor={swatchColor} data-testid="drawer-drilldown-swatch" />
        )}
        <TextSmall
          onClick={toggle}
          cursor={row.original.disabled ? "default" : "pointer"}
          whiteSpace="normal"
          wordBreak="break-word"
        >
          {getValue()}
        </TextSmall>
        {target && <RowAction row={target} />}
      </Flex>
      {row.getCanExpand?.() && (
        <Button
          flavour="borderless"
          neutral
          compact
          flex={false}
          type="button"
          aria-expanded={Boolean(row.getIsExpanded?.())}
          onClick={toggle}
        >
          <TextSmall color="textLite">{expandLabel}</TextSmall>
          <Icon
            svg={chevronDown}
            size="12px"
            color="textNoFocus"
            rotate={row.getIsExpanded?.() ? 2 : null}
          />
        </Button>
      )}
    </Flex>
  )
}

export const labelColumn = (groupByOrder = []) => ({
  id: "label",
  header: ({ column }) => <ModernHeader label="Name" sorted={column?.getIsSorted?.() || false} />,
  headerString: () => "Name",
  meta: { tooltip: nameExplanation },
  accessorKey: "label",
  enableGlobalFilter: true,
  size: 200,
  minSize: 60,
  maxSize: 800,
  cell: props => <NameCell {...props} groupByOrder={groupByOrder} />,
})

const ShareCell = ({ value, color, text }) => (
  <Flex alignItems="center" justifyContent="end" gap={2} width="100%">
    <Meter value={value} color={color} />
    <SmallNumeral color="text">{text}</SmallNumeral>
    <SmallNumeral color="textLite">%</SmallNumeral>
  </Flex>
)

const Unavailable = ({ explanation }) => (
  <Flex width="100%" justifyContent="end">
    <Explain content={explanation}>
      <TextSmall color="textLite">-</TextSmall>
    </Explain>
  </Flex>
)

const SiblingShareCell = ({ row }) => {
  const chart = useChart()
  const theme = useTheme()
  const value = getShare(row.original) || 0

  if (row.original.mixedUnitSiblings)
    return <Unavailable explanation={mixedUnitSharesExplanation} />

  return (
    <ShareCell
      value={value}
      color={getColor("primary")({ theme })}
      text={formatShare(chart, value)}
    />
  )
}

const AnomalyCell = ({ row }) => {
  const chart = useChart()
  const value = getAnomalyRate(row.original) || 0

  return (
    <ShareCell
      value={value}
      color={getAnomalyColor(chart, value)}
      text={formatAnomalyRate(chart, value)}
    />
  )
}

const shareString = (chart, item) => (item.mixedUnitSiblings ? "-" : formatShare(chart, item.share))

export const contributionColumn = chart => ({
  id: "contribution",
  header: makeHeader("Share"),
  headerString: () => "Share (%)",
  meta: { tooltip: shareExplanation },
  accessorFn: item => shareString(chart, item),
  renderString: row => shareString(chart, row.original),
  enableGlobalFilter: false,
  size: valueColumnSize,
  minSize: valueColumnMinSize,
  maxSize: 300,
  fullWidth: true,
  cell: SiblingShareCell,
  sortingFn: sortByNumber(getShare),
})

export const anomalyRateColumn = chart => ({
  id: "anomalyRate",
  header: makeHeader("Anomaly"),
  headerString: () => "Anomaly (%)",
  meta: { tooltip: definitions.anomalyRate },
  accessorFn: item => formatAnomalyRate(chart, item.anomalyRate),
  renderString: row => formatAnomalyRate(chart, row.original.anomalyRate),
  enableGlobalFilter: false,
  size: valueColumnSize,
  minSize: valueColumnMinSize,
  maxSize: 300,
  fullWidth: true,
  cell: AnomalyCell,
  sortingFn: sortByNumber(getAnomalyRate),
})

const isGroup = item => Boolean(item.isGroupNode)

const statColumn = (chart, id, label, key, explanation, { groupHasNone = false } = {}) => {
  const getStat = item => item.timeframe?.[key]
  const getDimensionId = item =>
    (isGroup(item) ? item.unitDimensionId : getSharedUnitDimensionId(chart, [item])) ?? undefined
  const asString = item => valueString(chart, getStat(item), { dimensionId: getDimensionId(item) })

  return {
    id,
    header: makeHeader(label),
    headerString: () => label,
    meta: { tooltip: explanation },
    accessorFn: asString,
    renderString: row => asString(row.original),
    enableGlobalFilter: false,
    size: valueColumnSize,
    minSize: valueColumnMinSize,
    maxSize: 300,
    fullWidth: true,
    cell: ({ row }) => {
      const unavailable =
        groupHasNone && isGroup(row.original)
          ? noGroupExtremeExplanation
          : row.original.mixedUnits
            ? mixedUnitsExplanation
            : getStat(row.original) == null && row.original.timeframe?.crossesZero
              ? crossesZeroExplanation
              : null

      return unavailable ? (
        <Unavailable explanation={unavailable} />
      ) : (
        <ValueWithUnit
          value={getStat(row.original)}
          dimensionId={getDimensionId(row.original)}
          color="textLite"
        />
      )
    },
    sortingFn: sortByNumber(getStat),
  }
}

export const minColumn = chart =>
  statColumn(chart, "min", "Min", "min", minExplanation, { groupHasNone: true })
export const avgColumn = chart => statColumn(chart, "avg", "Avg", "avg", avgExplanation)
export const maxColumn = chart =>
  statColumn(chart, "max", "Max", "max", maxExplanation, { groupHasNone: true })
