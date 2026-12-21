import makeKeyboardListener from "@/helpers/makeKeyboardListener"
import makeExecuteLatest from "@/helpers/makeExecuteLatest"
import { timeRender } from "@/sdk/plugins/perfMonitor/registry"
import formatNumber from "@/helpers/formatNumber"
import convert from "@/helpers/units"
import unitConversion from "@/helpers/unitConversion"
import makeNode from "../makeNode"
import { fetchChartData } from "./api"
import makeDimensions from "./makeDimensions"
import makeFilterControllers from "./filters/makeControllers"
import makeDataFetch from "./makeDataFetch"
import makeGetUnitSign from "./makeGetUnitSign"
import getAggregateMethod from "./filters/getAggregateMethod"
import timeSeriesRenderer from "./timeSeriesRenderer"

const themeIndex = new Map([
  ["default", 0],
  ["dark", 1],
])

const maxBackoffMs = 30 * 1000
const defaultMakeTrack = () => value => value

export default ({
  sdk,
  parent,
  getChart = fetchChartData,
  getWeights,
  attributes = {},
  makeTrack = defaultMakeTrack,
} = {}) => {
  const executeLatest = makeExecuteLatest()

  let node = makeNode({
    sdk,
    parent,
    attributes,
  })

  node.getChart = getChart
  node.getWeights = getWeights

  let fetchTimeoutId = null

  node.getRoot = () => sdk.getRoot()

  node.backoffMs = null
  node.backoff = ms => {
    if (!node) return

    if (ms) {
      node.backoffMs = ms
      return
    }
    const tmpBackoffMs = node.backoffMs ? node.backoffMs * 2 : node.getUpdateEvery()
    node.backoffMs = tmpBackoffMs > maxBackoffMs ? maxBackoffMs : tmpBackoffMs
  }

  let uiInstances = {}
  let renderRevision = 0

  node.getRenderRevision = () => renderRevision
  node.invalidateRender = () => {
    renderRevision += 1
    return renderRevision
  }

  node.getUpdateEvery = () => {
    if (!node) return

    const { loaded, viewUpdateEvery, updateEvery } = node.getAttributes()
    if (viewUpdateEvery) return viewUpdateEvery * 1000

    return loaded ? updateEvery * 1000 || 1000 : 0
  }

  let cachedDateWindow = null
  let prevAfter = null
  let prevBefore = null
  let prevRenderedAt = null
  let prevLiveAnchor = null
  let prevNow = null
  node.getDateWindow = () => {
    if (!node) return cachedDateWindow

    const { after, before, renderedAt, liveAnchor } = node.getAttributes()
    const now = sdk.getRoot().getAttribute("fetchAt", Date.now())
    const anchor = liveAnchor ?? now

    if (
      prevAfter === after &&
      prevBefore === before &&
      prevRenderedAt === renderedAt &&
      prevLiveAnchor === liveAnchor &&
      prevNow === now
    )
      return cachedDateWindow

    prevAfter = after
    prevBefore = before
    prevRenderedAt = renderedAt
    prevLiveAnchor = liveAnchor
    prevNow = now

    cachedDateWindow =
      after > 0
        ? [after * 1000, before * 1000]
        : renderedAt
          ? [renderedAt + after * 1000, renderedAt]
          : [anchor + after * 1000, anchor]

    return cachedDateWindow
  }

  node.startAutofetch = () => {
    if (!node) return

    const { fetchStartedAt, loading, autofetch, active } = node.getAttributes()

    if (!autofetch || loading || !active) return

    if (node.getRoot().getAttribute("paused")) return

    if (fetchStartedAt === 0) {
      node.trigger("fetch")
      return
    }

    const fetchingPeriod = Date.now() - fetchStartedAt
    const updateEveryMs = node.getUpdateEvery()
    const div = fetchingPeriod / updateEveryMs
    const updateEveryMultiples = Math.floor(div)

    if (updateEveryMultiples >= 1 && !(node.backoffMs && fetchingPeriod < node.backoffMs)) {
      node.lastFetch = node.getDateWindow()
      node.trigger("fetch")
      return
    }

    const remaining =
      node.backoffMs || updateEveryMs - Math.round((div - Math.floor(div)) * updateEveryMs)

    clearTimeout(fetchTimeoutId)
    fetchTimeoutId = setTimeout(() => {
      node.startAutofetch()
    }, remaining)
  }

  node.getUI = (uiName = "default") => uiInstances?.[uiName]
  node.setUI = (newUi, uiName = "default") => {
    uiInstances[uiName] = newUi
  }

  const render = executeLatest.add(() => {
    if (!uiInstances) return

    Object.keys(uiInstances).forEach(uiName => {
      const chartUI = uiInstances[uiName]
      if (!chartUI?.render) return

      const timedRender = () =>
        timeRender(node.getId(), node.getAttribute("chartLibrary"), () => chartUI.render())

      if (chartUI.renderIfStale) {
        chartUI.renderIfStale(timedRender)
        return
      }

      timedRender()
    })
  })

  node.on("render", render)
  unitConversion(node)
  const offTimeSeriesRenderer = timeSeriesRenderer(node)

  node.getConvertedValue = (
    value,
    { fractionDigits, key = "units", dimensionId, unitAttributes } = {}
  ) => {
    if (!node) return

    if (value === null) return "-"

    const {
      method,
      fractionDigits: unitsConversionFractionDigits,
      divider,
    } = unitAttributes || node.getUnitAttributes(dimensionId, key)

    const converted = convert(node, method, value, divider)

    if (converted !== null && isNaN(converted)) return converted

    fractionDigits = fractionDigits ?? node.getAttribute("staticFractionDigits")

    return formatNumber(node, converted, fractionDigits, unitsConversionFractionDigits)
  }

  node.getConvertedValueWithUnit = (
    value,
    { fractionDigits, key = "units", dimensionId, unitAttributes } = {}
  ) => {
    const attrs = unitAttributes || node.getUnitAttributes(dimensionId, key)
    const convertedValue = node.getConvertedValue(value, {
      fractionDigits,
      key,
      dimensionId,
      unitAttributes: attrs,
    })
    const unit = node.getUnitSign({ key, dimensionId, unitAttributes: attrs })

    return unit ? `${convertedValue} ${unit}` : convertedValue
  }

  node.focus = event => {
    if (!node) return

    if (node.getAttribute("focused") && node.getAttribute("hovering")) return

    node.updateAttributes({ focused: true })
    sdk.trigger("hoverChart", node, event)
    node.trigger("hoverChart", event)
  }

  node.blur = event => {
    if (!node) return

    if (!node.getAttribute("focused") && !node.getAttribute("hovering")) return

    node.updateAttributes({ focused: false })
    sdk.trigger("blurChart", node, event)
    node.trigger("blurChart", event)
  }

  node.activate = () => {
    if (!node) return
    node.updateAttribute("active", true)
    sdk.trigger("active", node, true)
    node.trigger("active", true)
  }

  node.deactivate = () => {
    if (!node) return

    node.updateAttribute("active", false)
    if (node.getAttribute("focused")) node.blur()

    sdk.trigger("active", node, false)
    node.trigger("active", false)
  }

  node.getFirstEntry = () => node.getAttribute("firstEntry")

  node.getUnits = () => {
    if (!node) return

    const { units } = node.getAttributes()
    return units
  }

  node.getApplicableNodes = (attributes, options) => {
    if (!node) return []

    if (!node.match(attributes)) return [node]

    const ancestor = node.getAncestor(attributes)
    if (!ancestor) return [node]

    return ancestor.getNodes(attributes, options)
  }

  node.stopAutofetch = (force = true) => {
    clearTimeout(fetchTimeoutId)

    if (!node || !force) return

    if (
      !node.getAttribute("active") &&
      node.getAttribute("loaded") &&
      node.getAttribute("loading")
    ) {
      node.cancelFetch()
    }
  }

  makeDimensions(node, sdk)
  makeDataFetch(node, sdk)

  node.type = "chart"
  makeGetUnitSign(node)

  node.track = makeTrack(node)

  const { onKeyChange, initKeyboardListener, clearKeyboardListener } = makeKeyboardListener()

  onKeyChange(["Alt", "Shift", "KeyF"], () => {
    if (!node) return
    node.updateAttribute("fullscreen", !node.getAttribute("fullscreen"))
  })

  onKeyChange(["Alt", "Shift", "KeyR"], () => {
    if (!node) return
    node.resetNavigation()
  })

  node.onAttributeChange("autofetch", autofetch => {
    if (!node) return

    if (autofetch) {
      node.startAutofetch()
    } else {
      node.stopAutofetch(false)
    }
  })

  node.onAttributeChange("active", active => {
    if (!node) return

    if (!active) return node.stopAutofetch()
    if (node.getAttribute("autofetch")) return node.startAutofetch()
  })

  node.onAttributeChange("focused", focused => {
    if (!node) return

    focused ? initKeyboardListener() : clearKeyboardListener()
    node.invalidateClosestRowCache()
  })

  node.onAttributeChange("fullscreen", fullscreen => {
    if (!node) return

    sdk.trigger("fullscreen", node, fullscreen)
  })

  node.makeChartUI = (uiName, chartLibrary = node.getAttribute("chartLibrary"), force = false) => {
    if (!(chartLibrary in sdk.ui))
      console.error(
        `Chart library "${chartLibrary}" does not exist in ${Object.keys(sdk.ui).join(", ")}`
      )

    if (node.getUI(uiName) && !force) return

    const makeChartLibrary = sdk.ui[chartLibrary]

    const chartUi = makeChartLibrary(sdk, node)
    node.setUI(chartUi, uiName)
  }

  node.makeSubChart = (options = {}) => {
    const subChart = sdk.makeChartCore(options)
    const chartUi = sdk.makeChartUI(subChart)
    subChart.setUI(chartUi, "default")

    return subChart
  }

  node.getThemeIndex = () => {
    if (!node) return

    return themeIndex.get(node.getAttribute("theme")) ?? themeIndex.get("default")
  }

  node.getThemeAttribute = name => {
    if (!node) return

    const attributes = node.getAttributes()
    const index = node.getThemeIndex()
    return attributes[name]?.[index] || name
  }

  node.getNodeIdsForHostLabels = fallback => {
    const { selectedNodeLabelsFilter, nodesScope, nodes, nodesById } = node.getAttributes()

    const byLabel = (selectedNodeLabelsFilter || []).reduce((h, label) => {
      const [key, value] = label.split("|")
      if (!h[key]) h[key] = []
      h[key].push(value)
      return h
    }, {})

    const dbNodeIds = Object.keys(nodes)
    const nodeIds = dbNodeIds.length
      ? dbNodeIds
      : nodesScope.length
        ? nodesScope
        : nodesById
          ? Object.keys(nodesById)
          : []

    if (!nodesById) return fallback ?? nodeIds

    return nodeIds.filter(
      id =>
        !!nodesById[id] &&
        Object.keys(byLabel).every(label => {
          return byLabel[label].length
            ? byLabel[label].includes(nodesById[id].labels?.[label])
            : false
        })
    )
  }

  node.getFilteredNodeIds = () => {
    if (!node) return

    const { selectedNodeLabelsFilter, nodesById, selectedNodes } = node.getAttributes()

    if (!selectedNodeLabelsFilter?.length || !nodesById) return selectedNodes

    const nodeIdsForHostLabels = node.getNodeIdsForHostLabels()

    return [...new Set([...selectedNodes, ...nodeIdsForHostLabels])]
  }

  node.getFilteredAvailableNodeIds = () => {
    const selectedNodes = node.getFilteredNodeIds()
    const dataNodes = node.getAttribute("nodes") || {}
    const dataNodeIds = Object.keys(dataNodes)

    if (!selectedNodes?.length) return dataNodeIds.length ? dataNodeIds : undefined

    return selectedNodes.filter(nodeId => dataNodeIds.includes(nodeId))
  }

  node.markRange = range => sdk.trigger("markRange", node, range)

  const destroy = () => {
    if (!node) return

    node.updateAttribute("active", false)
    if (node.getAttribute("focused")) node.blur()
    if (executeLatest) executeLatest.clear()

    offTimeSeriesRenderer()
    node.cancelFetch()
    node.destroy()
    node.stopAutofetch()
    clearKeyboardListener()

    Object.keys(uiInstances).forEach(uiName => uiInstances[uiName].unmount())

    setTimeout(() => {
      uiInstances = null
      node = null
    }, 2000)
  }

  node.intl = (key, { count = 1, pluralize = true, fallback = "" } = {}) => {
    if (!node) return key

    const en = node.getAttribute("en")
    if (!en?.[key])
      return count === 1 ? fallback || key : pluralize ? `${fallback || key}s` : fallback || key

    if (typeof en[key] === "string") return en[key]

    return count === 1 ? en[key]?.one || key : en[key]?.other || (pluralize ? `${key}s` : key)
  }

  node.setAttribute("aggregationMethod", attributes.aggregationMethod || getAggregateMethod(node))

  return {
    ...node,
    ...makeFilterControllers(node),
    destroy,
    onKeyChange,
    sdk,
  }
}
