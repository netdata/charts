import { Flex, TextSmall } from "@netdata/netdata-ui"
import Color from "@/components/line/dimensions/color"
import Name from "@/components/line/dimensions/name"
import ValueWithUnit from "@/components/line/dimensions/valueWithUnit"
import {
  getValueByPeriod,
  useChart,
  useAttributeValue,
  useVisibleDimensionId,
  useLatestDisplayValue,
  useUnitSign,
} from "@/components/provider"
import Tooltip from "@/components/tooltip"
import sanitizeId from "@/helpers/sanitizeId"
import Label from "@/components/filterToolbox/label"
import MetricCellAction, { RowNameAction } from "./metricCellAction"

const metricsByValue = {
  dimension: "dimensions",
  node: "nodes",
  instance: "instances",
  label: "labels",
  value: "values",
  default: "values",
}

const emptyArray = []

export const labelColumn = (
  chart,
  { fallbackExpandKey, partIndex, header = "Name", title, tableRowDrilldown } = {}
) => ({
  id: `label${header || ""}${partIndex || ""}`,
  name: title || header,
  header: () => <TextSmall strong>{title || header}</TextSmall>,
  headerString: () => title || header,
  sortingFn: (rowA, rowB) => {
    return (chart.getDimensionName(rowA.original.ids?.[0], partIndex) || "-").localeCompare(
      chart.getDimensionName(rowB.original.ids?.[0], partIndex) || "-",
      undefined,
      {
        sensitivity: "accent",
        ignorePunctuation: true,
      }
    )
  },
  fullWidth: true,
  size: 50,
  minSize: 30,
  cell: ({
    row: {
      original: { ids },
      depth = 0,
      getCanExpand,
      getToggleExpandedHandler,
      getIsExpanded,
    },
  }) => {
    const [, row] = useAttributeValue("hoverX") || emptyArray

    const chart = useChart()
    const visible = ids.some(chart.isDimensionVisible)

    const [firstId] = ids

    return (
      <Flex
        justifyContent="between"
        alignItems="center"
        padding={[0, 0, 0, depth * 3]}
        opacity={visible ? null : "weak"}
      >
        <Flex alignItems="center" gap={1} position="relative" width="100%">
          {visible && <Color id={firstId} partIndex={partIndex} height="18px" />}
          <RowNameAction chart={chart} id={firstId} enabled={tableRowDrilldown}>
            <Name padding={[0.5, 1.5]} flex id={firstId} fallback="[empty]" partIndex={partIndex} />
          </RowNameAction>
        </Flex>
        {getCanExpand() && (
          <Label
            label={
              metricsByValue[row.original.value] ||
              metricsByValue[fallbackExpandKey] ||
              metricsByValue.default
            }
            onClick={e => {
              getToggleExpandedHandler()(e)
              setTimeout(() => e.target.scrollIntoView({ behavior: "smooth", block: "nearest" }))
            }}
            iconRotate={getIsExpanded() ? 2 : null}
            textProps={{ fontSize: "10px", color: "textLite" }}
          />
        )}
      </Flex>
    )
  },
})

export const compareBasic = (a, b) => {
  if (a == null || b == null) return a == null ? (b == null ? 0 : -1) : 1
  return a === b ? 0 : a > b ? 1 : -1
}

const getSortValue = (chart, id) => (id ? getValueByPeriod.latest({ chart, id }) : null)

export const findDimensionId = (value, key) => {
  const ids = Array.isArray(value) ? value : value == null ? [] : [value]

  return ids.find(id => typeof id === "string" && id.includes(key))
}

const columnMembers = new WeakMap()

export const getRowDimensionId = (context, dimension, { ids, contextGroups } = {}) => {
  const column = contextGroups?.[context]?.[dimension]
  if (!Array.isArray(column)) return ids?.find(id => id === column)

  let members = columnMembers.get(column)
  if (!members) {
    members = new Set(column)
    columnMembers.set(column, members)
  }
  return ids?.find(id => members.has(id))
}

const DisplayValue = ({ id, visible }) => {
  const value = useLatestDisplayValue(id, { allowNull: true })

  return <ValueWithUnit value={value} dimensionId={id} visible={visible} />
}

const TooltipValue = ({ id }) => {
  const units = useUnitSign({ long: true, dimensionId: id, withoutConversion: true })
  const value = useLatestDisplayValue(id)

  return `${value} ${units}`
}

export const valueColumn = (
  chart,
  { dimensionLabel = "Value", dimensionId, keys = [], tableCellDrilldown }
) => {
  const [context, dimension] = keys

  return {
    id: sanitizeId(`value${keys.join("|")}`),
    name: dimensionLabel,
    header: () => <TextSmall>{dimensionLabel}</TextSmall>,
    sortingFn: (rowA, rowB) => {
      return compareBasic(
        getSortValue(chart, getRowDimensionId(context, dimension, rowA.original)),
        getSortValue(chart, getRowDimensionId(context, dimension, rowB.original))
      )
    },
    fullWidth: true,
    size: 50,
    minSize: 30,
    meta: {
      tooltip: (
        <TextSmall>
          {dimensionLabel} in{" "}
          <TextSmall strong>
            {chart.getUnitSign({ key: "units", dimensionId, long: true })}
          </TextSmall>
        </TextSmall>
      ),
    },
    cell: ({ row: { original: row } }) => {
      const id = getRowDimensionId(context, dimension, row)
      const visible = useVisibleDimensionId(id)

      const value = (
        <Tooltip content={visible ? <TooltipValue id={id} /> : null}>
          <DisplayValue id={id} visible={visible} />
        </Tooltip>
      )
      return tableCellDrilldown && visible ? (
        <MetricCellAction chart={chart} id={id}>
          {value}
        </MetricCellAction>
      ) : (
        value
      )
    },
  }
}
