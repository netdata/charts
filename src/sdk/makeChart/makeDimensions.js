import dimensionColors from "./theme/dimensionColors"
import { expandShortHex } from "@/chartLibraries/helpers/color"
import deepEqual, { setsAreEqual } from "@/helpers/deepEqual"
import {
  cropHeatmapZeroEdges,
  heatmapTypes,
  isHeatmap,
  isIncremental,
  withoutPrefix,
} from "@/helpers/heatmap"
import {
  detectHeatmapScale,
  formatHeatmapLabel,
  resolveHeatmapScale,
  sortHeatmapValues,
} from "@/helpers/heatmapScale"
import { getConversionAttributes } from "@/helpers/unitConversion/getConversionUnits"
import groupBy from "lodash/groupBy"
import isEmpty from "lodash/isEmpty"
import { getNodeDisplayName, getNodeRawName, resolveNodeKey } from "@/helpers/nodeDisplayName"
import { makeGroupedTable } from "@/helpers/groupedTable"
import { getPointValue } from "./getPointValue"

const dimensionNameCollator = new Intl.Collator(undefined, {
  sensitivity: "accent",
  ignorePunctuation: true,
})
const defaultDimensionNameCollator = new Intl.Collator()
const nodeAddress = node => node?.labels?._net_default_iface_ip

export default (chart, sdk) => {
  let prevDimensionIds = []
  let dimensionsById = Object.create(null)
  let sortedDimensionIds = []
  let visibleDimensionIds = []
  let visibleDimensionSet = new Set()
  let heatmapSortedIds = null
  let heatmapScale = null
  let heatmapVisiblePayload = null
  let heatmapVisibleKey = null
  let heatmapVisibleIds = null

  const sparklineDimensions = ["sum"]
  const noDimensions = []

  chart.isSparkline = () => chart.getAttribute("sparkline")
  chart.getHeatmapType = () => chart.getAttribute("heatmapType")

  chart.getPayloadDimensionIds = () => {
    if (chart.isSparkline()) return sparklineDimensions

    const viewDimensions = chart.getAttribute("viewDimensions")

    return viewDimensions?.ids || noDimensions
  }

  const sortDimensionIds = ({
    getIds = chart.getPayloadDimensionIds,
    getPrimary,
    getSecondary,
    descending = false,
    namesDescending = false,
  } = {}) => {
    const dimensions = getIds().map(id => ({
      id,
      name: chart.getDimensionName(id),
      primary: getPrimary?.(id),
      secondary: getSecondary?.(id),
    }))
    const direction = descending ? -1 : 1

    dimensions.sort((a, b) => {
      const primary = getPrimary ? direction * (a.primary - b.primary) : 0
      if (primary) return primary

      const secondary = getSecondary ? direction * (a.secondary - b.secondary) : 0
      if (secondary) return secondary

      return namesDescending
        ? defaultDimensionNameCollator.compare(b.name, a.name)
        : dimensionNameCollator.compare(a.name, b.name)
    })

    return dimensions.map(({ id }) => id)
  }

  const bySortMethod = {
    default: (getIds = chart.getPayloadDimensionIds) =>
      sortDimensionIds({ getIds, getPrimary: id => chart.getDimensionPriority(id) }),
    nameAsc: (getIds = chart.getPayloadDimensionIds) => sortDimensionIds({ getIds }),
    nameDesc: (getIds = chart.getPayloadDimensionIds) =>
      sortDimensionIds({ getIds, namesDescending: true }),
    valueDesc: (getIds = chart.getPayloadDimensionIds, x) => {
      const { data } = chart.getPayload()
      x = x ?? data.length - 1

      return sortDimensionIds({
        getIds,
        getPrimary: id => chart.getDimensionValue(id, x),
        descending: true,
      })
    },
    valueAsc: (getIds = chart.getPayloadDimensionIds, x) => {
      const { data } = chart.getPayload()
      x = x ?? data.length - 1

      return sortDimensionIds({
        getIds,
        getPrimary: id => chart.getDimensionValue(id, x),
      })
    },
    anomalyDesc: (getIds = chart.getPayloadDimensionIds, x) => {
      const { all } = chart.getPayload()
      x = x ?? all.length - 1

      return sortDimensionIds({
        getIds,
        getPrimary: id => chart.getDimensionValue(id, x, { valueKey: "arp" }),
        getSecondary: id => chart.getDimensionValue(id, x),
        descending: true,
      })
    },
    anomalyAsc: (getIds = chart.getPayloadDimensionIds, x) => {
      const { all } = chart.getPayload()
      x = x ?? all.length - 1

      return sortDimensionIds({
        getIds,
        getPrimary: id => chart.getDimensionValue(id, x, { valueKey: "arp" }),
        getSecondary: id => chart.getDimensionValue(id, x),
      })
    },
    annotationsDesc: (getIds = chart.getPayloadDimensionIds, x) => {
      const { all } = chart.getPayload()
      x = x ?? all.length - 1

      return sortDimensionIds({
        getIds,
        getPrimary: id => chart.getDimensionValue(id, x, { valueKey: "pa" }),
        getSecondary: id => chart.getDimensionValue(id, x),
        descending: true,
      })
    },
    annotationsAsc: (getIds = chart.getPayloadDimensionIds, x) => {
      const { all } = chart.getPayload()
      x = x ?? all.length - 1

      return sortDimensionIds({
        getIds,
        getPrimary: id => chart.getDimensionValue(id, x, { valueKey: "pa" }),
        getSecondary: id => chart.getDimensionValue(id, x),
      })
    },
  }

  const alwaysSort = {
    valueDesc: true,
    valueAsc: true,
    anomalyDesc: true,
    anomalyAsc: true,
    annotationsDesc: true,
    annotationsAsc: true,
  }

  const updateVisibleDimensions = () => {
    const selectedLegendDimensions = chart.getAttribute("selectedLegendDimensions")
    const matchesSelectedLegendDimension = id =>
      selectedLegendDimensions.includes(id) ||
      selectedLegendDimensions.includes(chart.getRawDimensionName(id)) ||
      (isHeatmap(chart) && selectedLegendDimensions.includes(withoutPrefix(id)))

    visibleDimensionIds = selectedLegendDimensions.length
      ? sortedDimensionIds.filter(matchesSelectedLegendDimension)
      : sortedDimensionIds

    const prevDimensionSet = visibleDimensionSet
    visibleDimensionSet = new Set(visibleDimensionIds)

    if (!setsAreEqual(visibleDimensionSet, prevDimensionSet))
      chart.trigger("visibleDimensionsChanged")
  }

  chart.sortDimensions = () => {
    const dimensionsSort = chart.getAttribute("dimensionsSort")
    const sort = bySortMethod[dimensionsSort] || bySortMethod.default
    sortedDimensionIds = sort()

    updateVisibleDimensions()

    if (!sortedDimensionIds) return

    chart.trigger("dimensionChanged")
  }

  chart.onHoverSortDimensions = (x, dimensionsSort = chart.getAttribute("dimensionsSort")) => {
    if (isHeatmap(chart)) return [...chart.getVisibleHeatmapIds()]

    const sort = bySortMethod[dimensionsSort] || bySortMethod.default

    return sort(() => [...chart.getVisibleDimensionIds()], x)
  }

  const getNextColor = cursor => {
    const colorsAttribute = chart.getAttribute("colors", [])
    const positional = Array.isArray(colorsAttribute) ? colorsAttribute : []
    const index = cursor % (positional.length + dimensionColors.length)

    const nextColor =
      index < positional.length
        ? typeof positional[index] === "number"
          ? dimensionColors[positional[index]]
          : !positional[index]
            ? dimensionColors[(cursor + 1) % dimensionColors.length]
            : positional[index]
        : dimensionColors[index - positional.length]

    return nextColor
  }

  chart.updateDimensions = () => {
    const dimensionIds = chart.getPayloadDimensionIds()

    if (deepEqual(prevDimensionIds, dimensionIds)) {
      if (alwaysSort[chart.getAttribute("dimensionsSort")]) chart.sortDimensions()
      return
    }

    prevDimensionIds = dimensionIds

    const groupedByDimension =
      chart.getAttribute("groupBy").length === 1 && chart.getAttribute("groupBy")[0] === "dimension"

    let prefix = null

    dimensionsById = dimensionIds.reduce((acc, id, index) => {
      if (groupedByDimension && !chart.getHeatmapType()) {
        const newPrefix = id.match(/(.+)_(\d+?\.?(\d+)?|\+[Ii]nf)$/)?.[1]
        chart.setAttribute(
          "heatmapType",
          (prefix && newPrefix !== prefix) || !newPrefix ? heatmapTypes.disabled : null
        )

        if (prefix === newPrefix)
          chart.setAttribute("heatmapType", heatmapTypes[prefix] || heatmapTypes.default)

        prefix = newPrefix
      }

      acc[id] = index

      return acc
    }, Object.create(null))

    if (!groupedByDimension) chart.setAttribute("heatmapType", null)
    else if (/latency/.test(chart.getAttribute("context")))
      chart.setAttribute("heatmapType", heatmapTypes.default)

    heatmapSortedIds = isHeatmap(chart) ? sortHeatmapValues(dimensionIds) : null
    heatmapScale = isHeatmap(chart) ? detectHeatmapScale(dimensionIds) : null

    chart.sortDimensions()
    chart.updateColors()
  }

  chart.getDimensionIndex = id => dimensionsById[id]

  chart.getDimensionIds = () => sortedDimensionIds

  chart.getVisibleDimensionIds = () => visibleDimensionIds

  chart.isDimensionVisible = id => visibleDimensionSet.has(id)

  chart.getHeatmapSortedIds = () => heatmapSortedIds

  const getBaseVisibleHeatmapIds = () =>
    heatmapSortedIds
      ? heatmapSortedIds.filter(id => visibleDimensionSet.has(id))
      : visibleDimensionIds

  const isZeroOnlyHeatmapBucket = id => {
    const { all = [] } = chart.getPayload()
    if (!all.length) return false

    return all.every(row => {
      const value = chart.getRowDimensionValue(id, row, { allowNull: true })
      return value === null || value === 0
    })
  }

  chart.getVisibleHeatmapIds = () => {
    const ids = getBaseVisibleHeatmapIds()
    if (!isHeatmap(chart) || chart.getAttribute("heatmapKeepEmptyRows")) return ids

    const payload = chart.getPayload()
    const key = ids.join("\u0000")

    if (payload === heatmapVisiblePayload && key === heatmapVisibleKey) return heatmapVisibleIds

    heatmapVisiblePayload = payload
    heatmapVisibleKey = key
    heatmapVisibleIds = cropHeatmapZeroEdges(ids, isZeroOnlyHeatmapBucket)

    return heatmapVisibleIds
  }

  chart.getHeatmapScale = () =>
    resolveHeatmapScale(heatmapScale, chart.getAttribute("heatmapBucketUnit"))

  chart.getHeatmapYIndex = id => {
    const visibleHeatmapIds = chart.getVisibleHeatmapIds()
    const heatmapIndex = visibleHeatmapIds.findIndex(visibleId => visibleId === id)

    if (heatmapIndex !== -1) return heatmapIndex
    if (isHeatmap(chart)) return -1

    const index = chart.getDimensionIndex(id)

    return index === undefined ? -1 : index
  }

  let memKey = null
  const getMemKey = () => {
    if (memKey) return memKey
    const { colors, contextScope, id } = chart.getAttributes()

    const keySource = String(id || (contextScope && contextScope[0]) || "default")
    memKey = colors.length ? chart.getAttribute("id") : keySource.split(/[._]/)[0]
    return memKey
  }

  chart.selectDefaultDimensionColor = (id = "selected", partIndex) => {
    const key = getMemKey()
    const colorsAttr = chart.getAttribute("colors")
    const sparkline = chart.isSparkline()
    if (sparkline && Array.isArray(colorsAttr)) return colorsAttr[0]

    const keyedColors = colorsAttr && !Array.isArray(colorsAttr) ? colorsAttr : null

    const isSelected = id === "selected"
    id = !id || isSelected ? chart.getAttribute("selectedDimensions")[0] || id : id

    if (!isNaN(partIndex)) id = id.split(",")?.[partIndex] || id

    let color
    if (keyedColors && Object.hasOwn(keyedColors, id)) {
      const value = keyedColors[id]
      color = typeof value === "number" ? dimensionColors[value] : value
    } else {
      color =
        isSelected && Array.isArray(colorsAttr) && colorsAttr.length
          ? colorsAttr[0]
          : sdk.getRoot().getNextColor(getNextColor, key, id)
    }

    const index = chart.getThemeIndex()
    return typeof color === "string" ? color : color[index]
  }

  chart.selectDimensionColor = (id = "selected", partIndex) => {
    const defaultColor = chart.selectDefaultDimensionColor(id, partIndex)
    const colorOverrides = chart.getAttribute("colorOverrides") || {}
    const seriesId =
      !id || id === "selected"
        ? "selected"
        : isNaN(partIndex)
          ? id
          : id.split(",")?.[partIndex] || id

    if (!Object.hasOwn(colorOverrides, seriesId)) return defaultColor

    return expandShortHex(colorOverrides[seriesId]) ?? defaultColor
  }

  const aliasNodePart = (grouping, idPart, namePart) => {
    if (grouping === "node") return getNodeDisplayName(chart, idPart, namePart)
    if (grouping !== "instance") return namePart

    const nodeId = idPart.slice(idPart.lastIndexOf("@") + 1)
    const rawNodeName = getNodeRawName(chart, nodeId)
    const suffix = `@${rawNodeName}`
    if (!rawNodeName || !namePart.endsWith(suffix)) return namePart

    return `${namePart.slice(0, -suffix.length)}@${getNodeDisplayName(chart, nodeId, rawNodeName)}`
  }

  const aliasGroupNames = (id, rawName, grouped, series, compact = false) => {
    if (!series) {
      if (!chart.getAttribute("nodesById")) return rawName
      if (!grouped?.some(group => group === "node" || group === "instance")) return rawName
    }

    const idParts = series?.parts ?? id.split(",")
    const nameParts = series?.nameParts ?? rawName.split(",")
    if (idParts.length !== grouped.length || nameParts.length !== grouped.length) return rawName

    const parts = nameParts.map((name, index) => {
      const entry = series?.names.get(index)
      if (entry) return compact ? entry.legend || entry.name : entry.name
      if (grouped[index] === "node" && series?.nodeDisplay) return series.nodeDisplay.name
      return aliasNodePart(grouped[index], idParts[index], name)
    })
    if (compact && series.nodePrefix) {
      parts.splice(grouped.indexOf("node"), 1)
      return `${series.nodePrefix} · ${parts.join(",")}`
    }
    return parts.join(",")
  }

  let previousView
  let previousDisplay
  let previousNodesById
  let previousNodes
  let groupedTable
  const getGroupedTable = () => {
    const {
      groupByLabelDisplay: display,
      viewDimensions: view,
      nodesById,
      nodes,
    } = chart.getAttributes()
    if (
      previousView !== view ||
      previousDisplay !== display ||
      previousNodesById !== nodesById ||
      previousNodes !== nodes
    ) {
      groupedTable = isEmpty(display)
        ? null
        : makeGroupedTable(
            view,
            display,
            (node, name) => getNodeDisplayName(chart, node, name),
            node => ({
              hostname: getNodeRawName(chart, node),
              ip:
                nodeAddress(nodesById?.[node]) ||
                nodeAddress(nodesById?.[resolveNodeKey(chart, node)]),
            })
          )
      previousView = view
      previousDisplay = display
      previousNodesById = nodesById
      previousNodes = nodes
    }
    return groupedTable
  }

  const resolveTargetNodeId = node => {
    const nodes = chart.getAttribute("nodes") || {}
    if (node) {
      const nodeId = resolveNodeKey(chart, node)
      return Object.hasOwn(nodes, nodeId) ? nodeId : null
    }
    const nodeIds = Object.keys(nodes)
    return nodeIds.length === 1 ? nodeIds[0] : null
  }

  chart.getTableCellTarget = id => {
    const target = getGroupedTable()?.target(id)
    const nodeId = target && resolveTargetNodeId(target.node)
    return nodeId ? { context: target.context, nodeId, labels: target.labels } : null
  }

  chart.getTableRowTarget = id => {
    const target = getGroupedTable()?.rowTarget(id)
    const nodeId = target && resolveTargetNodeId(target.node)
    return nodeId ? { nodeId, labels: target.labels } : null
  }

  const getName = (id, partIndex, alias) => {
    const viewDimensions = chart.getAttribute("viewDimensions")

    if (!viewDimensions?.names) return ""

    const rawName = viewDimensions.names[dimensionsById[id]] || id
    const grouped = viewDimensions.grouped
    const hasPart = !isNaN(partIndex)
    const series =
      hasPart || (alias && grouped?.some(group => group.startsWith("label:")))
        ? getGroupedTable()?.get(id)
        : null

    if (hasPart && series) {
      const entry = series.names.get(partIndex)
      if (entry) return alias ? entry.name : entry.raw
      const group = grouped[partIndex]
      if (group?.startsWith("label:")) return series.parts[partIndex]
      if (group === "node") {
        if (alias && series.nodeDisplay) return series.nodeDisplay.name
        return series.nodeDisplay?.hostname || series.nameParts?.[partIndex] || series.node
      }
      const name = series.nameParts?.[partIndex]
      if (name !== undefined)
        return alias ? aliasNodePart(group, series.parts[partIndex], name) : name
    }

    let dimName = alias ? aliasGroupNames(id, rawName, grouped, series) : rawName
    if (hasPart) dimName = dimName.split(",")[partIndex] ?? dimName

    if (isHeatmap(chart)) return formatHeatmapLabel(withoutPrefix(dimName), chart.getHeatmapScale())

    return dimName
  }

  chart.getRawDimensionName = (id, partIndex) => getName(id, partIndex, false)

  chart.getDimensionName = (id, partIndex) => getName(id, partIndex, true)

  chart.getGroupLabelMember = (id, partIndex) => {
    const series = getGroupedTable()?.get(id)
    const entry = series?.names.get(partIndex)
    if (!entry) return
    return {
      id: JSON.stringify([series.node, entry.raw]),
      name: entry.acrossNodes ? `${series.nodePrefix} · ${entry.name}` : entry.name,
    }
  }

  chart.getLegendLabel = id => {
    const series = getGroupedTable()?.get(id)
    if (!series?.nameParts || !series.hasCompactLabel) return
    return aliasGroupNames(id, "", chart.getDimensionGroups(), series, true)
  }

  chart.getDimensionPriority = id => {
    const viewDimensions = chart.getAttribute("viewDimensions")

    if (!viewDimensions?.priorities) return 0

    return viewDimensions.priorities[dimensionsById[id]]
  }

  chart.getDimensionUnit = id => {
    const viewDimensions = chart.getAttribute("viewDimensions")
    if (!viewDimensions?.units) return ""

    if (!id) return viewDimensions.units[0]

    return viewDimensions.units[dimensionsById[id]] || viewDimensions.units[0]
  }

  chart.getDimensionContext = id => {
    const viewDimensions = chart.getAttribute("viewDimensions")

    if (!viewDimensions?.contexts) return ""

    return viewDimensions.contexts[dimensionsById[id]] || viewDimensions.contexts[0]
  }

  chart.getUnitAttributes = (id, key = "units") => {
    const unitsByDimension = chart.getAttribute(`${key}ByDimension`) || {}

    if (id && unitsByDimension[id]) {
      return unitsByDimension[id]
    }

    const context = chart.getDimensionContext(id)

    if (context) {
      if (chart.getAttribute(`${key}ByContext`)[context]) {
        return chart.getAttribute(`${key}ByContext`)[context]
      }
    }

    const baseUnit = chart.getDimensionUnit(id)
    let unitIndex = chart.getAttribute(key).findIndex(u => u === baseUnit)
    unitIndex = unitIndex === -1 ? 0 : unitIndex

    const base = chart.getAttribute(`${key}ConversionBase`)[unitIndex]
    const prefix = chart.getAttribute(`${key}ConversionPrefix`)[unitIndex]
    const method = chart.getAttribute(`${key}ConversionMethod`)[unitIndex]
    const fractionDigits = chart.getAttribute(`${key}ConversionFractionDigits`)[unitIndex]
    const divider = chart.getAttribute(`${key}ConversionDivider`)[unitIndex]
    const labelMode = chart.getAttribute(`${key}ConversionLabelMode`)?.[unitIndex]
    const unit = chart.getAttribute(key)[unitIndex]

    return { method, fractionDigits, base, prefix, divider, labelMode, unit }
  }

  chart.getUnitAttributesForValue = (
    value,
    { dimensionId, key = "units", min = value, max = value } = {}
  ) => {
    const units = chart.getAttribute(key)
    const unit = dimensionId
      ? chart.getDimensionUnit(dimensionId)
      : Array.isArray(units)
        ? units[0]
        : units

    return getConversionAttributes(chart, unit, { min, max })
  }

  chart.getDimensionGroups = () => {
    const viewDimensions = chart.getAttribute("viewDimensions")

    if (!viewDimensions?.grouped?.length) return []

    return viewDimensions.grouped
  }

  chart.getRowDimensionValue = (
    id,
    pointData,
    { valueKey = "value", abs = true, incrementable = true, allowNull = false } = {}
  ) => {
    const cell = pointData?.[dimensionsById[id] + 1]
    let value = getPointValue(cell, chart.getPayload().point, valueKey)
    if (typeof value === "undefined") return null

    value = allowNull && value === null ? value : abs ? Math.abs(value) : value

    if (valueKey === "value" && incrementable && isIncremental(chart)) {
      let index = chart.getDimensionIds().findIndex(dimId => dimId === id)

      if (index === -1) return value

      let prevId = chart.getDimensionIds()[index - 1]
      while (prevId && !chart.isDimensionVisible(prevId))
        prevId = chart.getDimensionIds()[--index - 1]

      value =
        value -
        (chart.getRowDimensionValue(prevId, pointData, {
          valueKey,
          abs,
          incrementable: false,
          allowNull,
        }) || 0)

      if (value === 0) return null
    }

    return value
  }

  chart.getDimensionValue = (id, index, options = {}) => {
    const { all } = chart.getPayload()
    const pointData = all[index]

    return chart.getRowDimensionValue(id, pointData, options)
  }

  chart.getAggregatedDimensionValue = (
    dimensionIds,
    index,
    { aggregationMethod = "sum", ...options } = {}
  ) => {
    const { all } = chart.getPayload()
    const pointData = all[index]

    let targetDimensionIds = dimensionIds

    if (!Array.isArray(dimensionIds) || dimensionIds.length === 0) {
      const visibleIds = chart.getVisibleDimensionIds()
      targetDimensionIds = visibleIds.length > 0 ? visibleIds : chart.getDimensionIds()
    }

    const values = targetDimensionIds
      .map(id => chart.getRowDimensionValue(id, pointData, options))
      .filter(value => value !== null && value !== undefined && !isNaN(value))

    if (values.length === 0) {
      return 0
    }

    switch (aggregationMethod) {
      case "sum":
        return values.reduce((acc, val) => acc + val, 0)
      case "avg":
        return values.reduce((acc, val) => acc + val, 0) / values.length
      case "min":
        return Math.min(...values)
      case "max":
        return Math.max(...values)
      default:
        return values.reduce((acc, val) => acc + val, 0)
    }
  }

  const keepoutRegex = ".*"
  const keepRegex = "(" + keepoutRegex + ")"

  const applyGroupByRecursively = (obj, groupByRegex) => {
    if (Array.isArray(obj)) {
      return groupBy(obj, value => {
        if (value === "OTHERS") return value
        const [, ...matches] = value.match(groupByRegex)
        return matches.join(",")
      })
    }

    if (typeof obj === "object" && obj !== null) {
      const result = Object.create(null)
      Object.keys(obj).forEach(key => {
        result[key] = applyGroupByRecursively(obj[key], groupByRegex)
      })
      return result
    }

    return obj
  }

  const groupByColumn = (result, ids, groups, attrs) => {
    if (!attrs || !Array.isArray(attrs) || attrs.length === 0) {
      return result
    }
    const [attr, ...restAttrs] = attrs
    const groupByRegex = new RegExp(
      groups.reduce((s, g) => {
        s = s + (s ? "," : "")

        if (attr === g) {
          s = s + keepRegex
        } else {
          s = s + keepoutRegex
        }

        return s
      }, "")
    )

    if (isEmpty(result)) {
      result = groupBy(ids, value => {
        if (value === "OTHERS") return value
        const [, ...matches] = value.match(groupByRegex)
        return matches.join(",")
      })
    } else {
      Object.keys(result).forEach(key => {
        result[key] = applyGroupByRecursively(result[key], groupByRegex)
      })
    }

    if (!restAttrs.length) return result

    return groupByColumn(result, ids, groups, restAttrs)
  }

  chart.getTableMatrix = () => {
    const dimensionIds = chart.getDimensionIds()
    const groups = chart.getDimensionGroups()
    const tableColumns = chart.getAttribute("tableColumns")

    const table = getGroupedTable()
    if (table) return table.matrix(dimensionIds, tableColumns)

    let forRows = []

    let groupByRegex = new RegExp(
      groups.reduce((s, g) => {
        s = s + (s ? "," : "")

        if (tableColumns.includes(g)) {
          s = s + keepoutRegex
        } else {
          s = s + keepRegex
          forRows.push(g)
        }

        return s
      }, "")
    )

    const baseGroup = groupBy(dimensionIds, value => {
      if (value === "OTHERS") return value
      const [, ...matches] = value.match(groupByRegex)
      return matches.join(",")
    })

    let contextAndDimensionsGroup = groupByColumn({}, dimensionIds, groups, tableColumns)

    return [baseGroup, contextAndDimensionsGroup, forRows]
  }

  chart.toggleDimensionId = (id, { merge = false } = {}) => {
    const selectedLegendDimensions = chart.getAttribute("selectedLegendDimensions")

    if (!selectedLegendDimensions.length) {
      chart.updateAttribute(
        "selectedLegendDimensions",
        merge ? chart.getDimensionIds().filter(d => d !== id) : [id]
      )
      return
    }

    if (chart.isDimensionVisible(id)) {
      const newSelectedLegendDimensions = selectedLegendDimensions.filter(d => d !== id)
      chart.updateAttribute(
        "selectedLegendDimensions",
        newSelectedLegendDimensions.length ? (merge ? newSelectedLegendDimensions : [id]) : []
      )
      return
    }

    const newSelectedLegendDimensions = merge ? [...selectedLegendDimensions, id] : [id]
    chart.updateAttribute("selectedLegendDimensions", newSelectedLegendDimensions)
  }

  chart.onAttributeChange("dimensionsSort", chart.sortDimensions)
  chart.onAttributeChange("groupByLabelDisplay", chart.sortDimensions)
  chart.onAttributeChange("viewDimensions", (view, previous) => {
    if (!previous || !view || view.labels === previous.labels) return
    const display = chart.getAttribute("groupByLabelDisplay")
    if (isEmpty(display)) return
    const changed = Object.values(display).some(
      keys =>
        Array.isArray(keys) &&
        keys.some(key => !deepEqual(view.labels?.[key], previous.labels?.[key]))
    )
    if (changed && deepEqual(view.ids, previous.ids)) chart.sortDimensions()
  })
  chart.onAttributeChange("selectedLegendDimensions", updateVisibleDimensions)
  chart.onAttributeChange("nodesById", (nodesById, prevNodesById) => {
    const ids = new Set([...Object.keys(nodesById || {}), ...Object.keys(prevNodesById || {})])
    const usesLabelDisplay = !isEmpty(chart.getAttribute("groupByLabelDisplay"))
    const aliasesChanged = [...ids].some(
      id =>
        nodesById?.[id]?.name !== prevNodesById?.[id]?.name ||
        (usesLabelDisplay && nodeAddress(nodesById?.[id]) !== nodeAddress(prevNodesById?.[id]))
    )

    if (aliasesChanged) chart.sortDimensions()
  })
  chart.onAttributeChange("heatmapBucketUnit", chart.sortDimensions)

  chart.updateColors = () => {
    let dimensionIds = chart.getAttribute("dimensionIds")
    if (!dimensionIds.length) return

    const keys = chart.isSparkline() ? sparklineDimensions : [...dimensionIds].sort()

    keys.forEach(id => chart.selectDimensionColor(id))
  }
}
