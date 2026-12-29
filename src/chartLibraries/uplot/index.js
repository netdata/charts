import uPlot from "uplot"
import { debounce } from "throttle-debounce"
import { getHoverArgs, getHoverRow } from "@/helpers/hoverRows"
import makeChartUI from "@/sdk/makeChartUI"
import { makeAxisTicks } from "@/helpers/ticks"
import convert from "@/helpers/units"
import { unregister } from "@/helpers/makeListeners"
import makeResizeObserver from "@/helpers/makeResizeObserver"
import limitRange from "@/helpers/limitRange"
import {
  isHeatmap,
  findHeatmapCell,
  getMarkedHeatmapCell,
  makeGetColor,
  withoutPrefix,
  getHeatmapRowsRange,
  snapHeatmapRange,
  getHeatmapLabelOffset,
} from "@/helpers/heatmap"
import { darkenColor, withAlpha } from "@/chartLibraries/helpers/color"
import { isVisibleDimension } from "@/chartLibraries/helpers/dimensionVisibility"
import { areAnnotationsDisabled } from "@/chartLibraries/helpers/annotations"
import { formatHeatmapLabel } from "@/helpers/heatmapScale"
import makeHeatmapCell from "./heatmapCell"
import {
  getSeriesStackBounds,
  getRowStackEnds,
  getStackBounds,
  getStackSegments,
  getStackValueRange,
  selectStackRows,
} from "./stacking"
import makeOverlays from "./overlays"
import { getThresholdExtent } from "./overlays/threshold"
import makeAnomaly, { makeAnomalyShade, makeAnomalySpotlight } from "./plotters/anomaly"
import makeAnomalyBadge from "./plotters/anomalyBadge"
import makeAnnotations from "./plotters/annotations"
import makeLiveEdge, { haloRadius, isLiveLayout } from "./plotters/liveEdge"
import makeGetHoverDimension from "./hover"
import getPxRatio from "./pxRatio"
import isInXRange from "@/helpers/isInXRange"
import { resolveXAxisTimeStyle } from "@/sdk/makeIntls"
import { anomalyBadgeHeight, getAnomalyBadgeSummary } from "@/components/modern/anomaly"

const barGroupWidth = 0.6
const barGradientTopAlpha = 0.8
const barGradientBaseAlpha = 0.4
const barGradientBaseAlphaByTheme = { dark: 0.25 }
const barGlowAlpha = 0.4
const barGlowBlur = 8
const barTopRadius = 2
const barEdgeWidth = 1

const doubleTapDelay = 300
const minDragPx = 5
const edgeHitPx = { mouse: 6, touch: 16 }

const axisFontFamily = "'IBM Plex Sans', sans-serif"
const defaultAxisFontSize = 11
const defaultYAxisSize = 60
const minPlotHeight = 20
const yPixelsPerLabel = 30
const rangeEpsilon = 1e-9

const isUnscaledTick = (chart, value, { method, divider, prefix } = {}) => {
  if (prefix) return false

  const converted = convert(chart, method, value, divider)
  if (typeof converted !== "number") return true

  return Math.abs(converted - value) <= Math.abs(value) * rangeEpsilon
}

const isWithinRange = (value, min, max) => {
  const epsilon = Math.abs(max - min) * rangeEpsilon
  return value >= min - epsilon && value <= max + epsilon
}
const tickSize = 4
const axisGap = 6
const xTickSize = 3
const xAxisGap = 3
const rightPad = 0
const xTickSpace = 80
const secondsPerMinute = 60
const heatmapPixelsPerLabel = 15
const markedCellLineWidth = 2
const hoverCellLineWidth = 1.5
const hoverCellLineDash = [3, 3]

const lineWidth = 2
const areaLineWidth = 2
const hoverDotRadius = 4
const sparklineHoverDotRadius = 3
const areaGradientTopAlpha = "73"
const areaGradientBottomAlpha = "00"
const stackedFillAlpha = "CC"
const stackedEdgeAlpha = "E6"

const yRangePadPx = 15
const yRangePadFallbackRatio = 0.05

const hiddenAxisSize = 0
const unfocusedAlpha = 0.15

const steppedPathBuilder = uPlot.paths.stepped && uPlot.paths.stepped({ align: 1 })
const splinePathBuilder = uPlot.paths.spline && uPlot.paths.spline()
const nullPathBuilder = () => null

const makeAxisFont = fontSize => `${fontSize}px ${axisFontFamily}`

const minModernYAxisSize = 24
const maxModernYAxisSize = 68
const shippedYAxisSize = 68

let measureContext = null
const measureLabel = (text, font) => {
  if (!measureContext) measureContext = document.createElement("canvas").getContext("2d")
  if (!measureContext) return 0

  measureContext.font = font
  return measureContext.measureText(text).width
}

const isConfiguredYAxisSize = size => !!size && size !== shippedYAxisSize

const getModernYAxisSize = (labels, font, gap) => {
  const widest = (labels || []).reduce(
    (max, label) =>
      label == null || label === "" ? max : Math.max(max, measureLabel(label, font)),
    0
  )

  return Math.min(maxModernYAxisSize, Math.max(minModernYAxisSize, Math.ceil(widest + gap)))
}

const getSplitGranularity = (splits, index) => {
  const value = splits[index]
  const previous = splits[index - 1]
  const next = splits[index + 1]
  const previousStep = typeof previous === "number" ? Math.abs(value - previous) : Infinity
  const nextStep = typeof next === "number" ? Math.abs(next - value) : Infinity
  const step = Math.min(previousStep, nextStep)

  return Number.isFinite(step) ? step : 0
}

const makeAreaFill = color => {
  let cached = null
  let cachedKey = ""

  return self => {
    const { ctx, bbox } = self
    const key = `${bbox.top}:${bbox.height}`
    if (cached && cachedKey === key) return cached

    const gradient = ctx.createLinearGradient(0, bbox.top, 0, bbox.top + bbox.height)
    gradient.addColorStop(0, `${color}${areaGradientTopAlpha}`)
    gradient.addColorStop(1, `${color}${areaGradientBottomAlpha}`)
    cached = gradient
    cachedKey = key
    return gradient
  }
}

const makeSolidFill = color => () => color

const makeBarGradient = (ctx, color, top, height, theme) => {
  const gradient = ctx.createLinearGradient(0, top, 0, top + height)
  gradient.addColorStop(0, withAlpha(color, barGradientTopAlpha))
  gradient.addColorStop(
    1,
    withAlpha(color, barGradientBaseAlphaByTheme[theme] ?? barGradientBaseAlpha)
  )
  return gradient
}

const traceBar = (ctx, { left, top, width, height, radius }, offset = 0) => {
  const x = left - offset
  ctx.beginPath()

  if (!radius) ctx.rect(x, top, width, height)
  else if (ctx.roundRect) ctx.roundRect(x, top, width, height, [radius, radius, 0, 0])
  else {
    ctx.moveTo(x, top + height)
    ctx.lineTo(x, top + radius)
    ctx.quadraticCurveTo(x, top, x + radius, top)
    ctx.lineTo(x + width - radius, top)
    ctx.quadraticCurveTo(x + width, top, x + width, top + radius)
    ctx.lineTo(x + width, top + height)
    ctx.closePath()
  }
}

const defaultRows = (start, end) => {
  const rows = new Array(end - start + 1)
  for (let i = 0; i < rows.length; i++) rows[i] = start + i
  return rows
}

const gapEdgeIndexes = (self, seriesIdx) => {
  const values = self.data[seriesIdx]
  if (!values) return null

  const last = values.length - 1
  const indexes = []

  for (let i = 0; i <= last; i++) {
    if (values[i] == null) continue
    if ((i > 0 && values[i - 1] == null) || (i < last && values[i + 1] == null)) indexes.push(i)
  }

  return indexes.length ? indexes : null
}

const traceStackTop = (self, ctx, xs, series, rows, stepped) => {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const x = self.valToPos(xs[row], "x", true)
    const y = self.valToPos(series[row][1], "y", true)

    if (i === 0) ctx.moveTo(x, y)
    else if (stepped) {
      ctx.lineTo(x, self.valToPos(series[rows[i - 1]][1], "y", true))
      ctx.lineTo(x, y)
    } else ctx.lineTo(x, y)
  }
}

const expandDegenerate = (min, max) => {
  if (min !== max) return [min, max]
  if (min === 0) return [0, 1]

  const delta = Math.abs(min / 10)
  return [min - delta, max + delta]
}

const padYRange = (self, rawMin, rawMax) => {
  if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) return [rawMin, rawMax]

  const [min, max] = expandDegenerate(rawMin, rawMax)

  const span = max - min
  if (span <= 0) return [min, max]

  const height = self && self.bbox ? self.bbox.height / getPxRatio() : 0
  const ratio = height > 0 ? yRangePadPx / height : yRangePadFallbackRatio
  const pad = span * ratio

  return [min - pad, max + pad]
}

export default (sdk, chart) => {
  const chartUI = makeChartUI(sdk, chart)
  let u = null
  let overlayCanvas = null
  let overlayCtx = null
  let element = null
  let listeners
  let resizeObserver
  let hovering = false
  let lastHoverTimestamp = null
  let lastHoverDimension = null
  let detachNavigation = null
  let overlays = null
  let xRangeOverride = null
  let selectEnded = false
  let edgeDownEvent = null
  let prevYMin
  let prevYMax

  const getData = () => {
    const { data } = chart.getPayload()
    const dimensionIds = chart.getPayloadDimensionIds()

    if (chart.getAttribute("outOfLimits") || !data?.length || !dimensionIds.length) return null

    const rows = data.length
    const x = new Array(rows)
    const series = dimensionIds.map(() => new Array(rows))

    for (let r = 0; r < rows; r++) {
      const row = data[r]
      x[r] = row[0] / 1000

      for (let d = 0; d < dimensionIds.length; d++) {
        const value = row[d + 1]
        series[d][r] = value == null ? null : value
      }
    }

    return [x, ...series]
  }

  const isVisible = id => isVisibleDimension(chart, id)

  const stackBounds = () =>
    getStackBounds(chart.getPayload().data, chart.getPayloadDimensionIds(), isVisible)

  const getPlottedDimensionIds = self => self.series.slice(1).map(series => series.label)

  const seriesStackBounds = self => {
    const dimensionIds = getPlottedDimensionIds(self)
    return getSeriesStackBounds(self.data, index => isVisible(dimensionIds[index]))
  }

  const isBarType = chartType => chartType === "multiBar" || chartType === "stackedBar"

  const isModern = () => chart.getAttribute("designFlavour") === "modern"
  const getSeriesAlpha = id => {
    const focused = chart.getAttribute("focusedDimensionId")
    return focused && focused !== id ? unfocusedAlpha : 1
  }

  const applyFocus = () => {
    if (!u || !isModern()) return

    chart.getPayloadDimensionIds().forEach((id, index) => {
      const series = u.series[index + 1]
      if (series) series.alpha = getSeriesAlpha(id)
    })
    u.redraw(false, false)
  }

  const getPaths = () => {
    const chartType = chart.getAttribute("chartType")
    if (chartType === "stacked" || chartType === "heatmap" || isBarType(chartType))
      return nullPathBuilder
    if (chart.getAttribute("stepPlot")) return steppedPathBuilder
    if (chartType === "line") return splinePathBuilder

    return undefined
  }

  const getSeries = () => {
    const chartType = chart.getAttribute("chartType")
    const sparkline = chart.isSparkline()
    const filled = chartType === "area"
    const heatmap = chartType === "heatmap"
    const bar = isBarType(chartType)
    const stacked = chartType === "stacked"
    const paths = getPaths()

    return [
      {},
      ...chart.getPayloadDimensionIds().map(id => {
        const color = chart.selectDimensionColor(id) || chart.getThemeAttribute("themeNetdata")

        if (sparkline)
          return {
            label: id,
            show: isVisible(id),
            stroke: color,
            width: 0,
            fill: makeSolidFill(color),
            points: { show: false },
            ...(paths && { paths }),
          }

        return {
          label: id,
          show: isVisible(id),
          stroke: color,
          width: filled ? areaLineWidth : lineWidth,
          ...(isModern() && { alpha: getSeriesAlpha(id) }),
          ...(paths && { paths }),
          ...(filled && { fill: makeAreaFill(color) }),
          points:
            heatmap || bar || stacked ? { show: false } : { show: false, filter: gapEdgeIndexes },
        }
      }),
    ]
  }

  const getHeatmapValueRange = () => {
    const staticValueRange = chart.getAttribute("staticValueRange")
    const count = chart.getVisibleHeatmapIds().length
    if (staticValueRange) return snapHeatmapRange(staticValueRange, count)

    return getHeatmapRowsRange(count)
  }

  const getEmptyValueRange = () => {
    const staticValueRange = chart.getAttribute("staticValueRange")
    if (staticValueRange) return staticValueRange

    if (chart.getAttribute("chartType") === "heatmap") return getHeatmapValueRange()

    const [min, max] = chart.getAttribute("getValueRange")(chart)
    if (Number.isFinite(min) && Number.isFinite(max) && min !== max) return [min, max]

    return [0, 1]
  }

  const padAwayFromZero = value => (value === 0 ? 0 : value * 1.05)

  const getBarValueRange = (self, chartType, dataMin, dataMax) => {
    if (chartType === "stackedBar") {
      const [stackMin, stackMax] = getStackValueRange(seriesStackBounds(self))

      return [
        padAwayFromZero(Math.min(0, stackMin == null ? dataMin : stackMin)),
        padAwayFromZero(Math.max(0, stackMax == null ? dataMax : stackMax)),
      ]
    }

    return [padAwayFromZero(Math.min(0, dataMin)), padAwayFromZero(Math.max(0, dataMax))]
  }

  const forceIncludesZero = () => {
    if (chart.getAttribute("includeZero")) return true

    const dimensionIds = chart.getPayloadDimensionIds()
    const selectedLegendDimensions = chart.getAttribute("selectedLegendDimensions")
    return dimensionIds.length > 1 && selectedLegendDimensions.length > 1
  }

  const getLevelsExtent = () =>
    isModern() && !chart.isSparkline() ? getThresholdExtent(chart.getAttribute("overlays")) : null

  const withLevels = (min, max, [fixedMin, fixedMax] = []) => {
    const extent = getLevelsExtent()
    if (!extent) return [min, max]

    return [
      fixedMin == null ? Math.min(min, extent[0]) : min,
      fixedMax == null ? Math.max(max, extent[1]) : max,
    ]
  }

  const getScales = () => ({
    x: {
      time: true,
      range: () => {
        if (xRangeOverride) return xRangeOverride
        const [after, before] = chart.getDateWindow()
        return [after / 1000, before / 1000]
      },
    },
    y: {
      range: (self, dataMin, dataMax) => {
        const chartType = chart.getAttribute("chartType")

        if (chartType === "heatmap") return getHeatmapValueRange()

        const staticValueRange = chart.getAttribute("staticValueRange")
        if (staticValueRange) return padYRange(self, staticValueRange[0], staticValueRange[1])

        const [rangeMin, rangeMax] = chart.getAttribute("getValueRange")(chart, { dygraph: true })

        if (isBarType(chartType)) {
          const [barMin, barMax] = getBarValueRange(self, chartType, dataMin, dataMax)
          const [low, high] = withLevels(
            rangeMin == null ? barMin : rangeMin,
            rangeMax == null ? barMax : rangeMax,
            [rangeMin, rangeMax]
          )
          return expandDegenerate(low, high)
        }

        let min
        let max

        if (chartType === "stacked") {
          const [stackMin, stackMax] = getStackValueRange(stackBounds())
          min = rangeMin == null ? stackMin : rangeMin
          max = rangeMax == null ? stackMax : rangeMax
        } else {
          min = rangeMin == null ? dataMin : rangeMin
          max = rangeMax == null ? dataMax : rangeMax
        }

        if (chartType === "area" ? forceIncludesZero() : chart.getAttribute("includeZero")) {
          min = Math.min(0, min)
          max = Math.max(0, max)
        }

        const [low, high] = withLevels(min, max, [rangeMin, rangeMax])
        const padded = padYRange(self, low, high)

        if (low >= 0 && padded[0] < 0) padded[0] = 0

        return padded
      },
    },
  })

  const getHeatmapYAxis = (gridColor, labelColor, font, size) => ({
    font,
    stroke: labelColor,
    grid: { stroke: gridColor, width: 1 },
    ticks: { stroke: gridColor, width: 1, size: tickSize },
    size,
    gap: axisGap,
    splits: self => {
      const count = chart.getVisibleHeatmapIds().length
      if (!count) return []

      const heightPx = self.bbox.height / getPxRatio()
      const maxTicks = Math.max(1, Math.floor(heightPx / heatmapPixelsPerLabel))
      const step = Math.max(1, Math.ceil(count / Math.max(1, maxTicks - 1)))

      const offset = getHeatmapLabelOffset(chart)
      const splits = []
      for (let i = 0; i < count; i++) if (i % step === 0) splits.push(i + offset)
      return splits
    },
    values: (self, splits) => {
      const ids = chart.getVisibleHeatmapIds()
      const scale = chart.getHeatmapScale()
      const offset = getHeatmapLabelOffset(chart)
      return splits.map(split =>
        formatHeatmapLabel(withoutPrefix(ids[Math.round(split - offset)]), scale)
      )
    },
  })

  const getVerticalBudget = () => {
    if (chart.isSparkline()) return { topPad: 0, xAxisSize: 0 }

    const height = chartUI.getChartHeight()
    const fontSize = chart.getAttribute("axisLabelFontSize") || defaultAxisFontSize
    const badgePad = isModern() && getAnomalyBadgeSummary(chart) ? anomalyBadgeHeight : 0
    const topPad = Math.min(Math.ceil(fontSize / 2) + badgePad, Math.max(0, height - minPlotHeight))
    const xAxisSize = Math.min(
      fontSize + xTickSize + xAxisGap,
      Math.max(0, height - topPad - minPlotHeight)
    )

    return { topPad, xAxisSize }
  }

  const getAxes = () => {
    if (chart.isSparkline()) return [{ show: false }, { show: false }]

    const enabledXAxis = chart.getAttribute("enabledXAxis") !== false
    const enabledYAxis = chart.getAttribute("enabledYAxis") !== false
    const gridColor = chart.getThemeAttribute("themeGridColor")
    const labelColor = chart.getThemeAttribute("themeAxisLabelColor")
    const visibleDimensionIds = chart.getVisibleDimensionIds() || []
    const dimensionId = visibleDimensionIds[0]

    const axisFont = makeAxisFont(chart.getAttribute("axisLabelFontSize") || defaultAxisFontSize)
    const configuredYAxisSize = chart.getAttribute("yAxisLabelWidth")
    const yAxisSize = configuredYAxisSize || defaultYAxisSize
    const yAxisGap = axisGap + tickSize
    const fitYAxisSize =
      isModern() && !isConfiguredYAxisSize(configuredYAxisSize)
        ? (self, values) => getModernYAxisSize(values, axisFont, yAxisGap)
        : null
    const secondsAsTime = chart.getAttribute("secondsAsTime")
    const units = visibleDimensionIds.map(id => chart.getDimensionUnit(id))

    const border = { show: false }

    const xAxis = {
      show: true,
      font: axisFont,
      stroke: labelColor,
      grid: { show: false },
      border,
      space: xTickSpace,
      gap: xAxisGap + xTickSize,
      ...(enabledXAxis
        ? {
            ticks: { show: false },
            size: () => getVerticalBudget().xAxisSize,
            values: (self, splits, axisIdx, space, incr) => {
              if (self !== u || getVerticalBudget().xAxisSize <= 0) return []

              const timeStyle = resolveXAxisTimeStyle(
                chart.getAttribute("xAxisTimeStyle"),
                incr < secondsPerMinute
              )
              return splits.map(value => chart.formatXAxis(new Date(value * 1000), timeStyle))
            },
          }
        : { ticks: { show: false }, values: () => [], size: hiddenAxisSize }),
    }

    if (chart.getAttribute("chartType") === "heatmap") {
      const heatmapYAxis = getHeatmapYAxis(gridColor, labelColor, axisFont, yAxisSize)
      return [
        xAxis,
        enabledYAxis
          ? { show: true, ...heatmapYAxis }
          : {
              show: true,
              ...heatmapYAxis,
              ticks: { show: false },
              values: () => [],
              size: hiddenAxisSize,
            },
      ]
    }

    const yAxis = {
      show: true,
      font: axisFont,
      stroke: labelColor,
      grid: { stroke: gridColor, width: 1 },
      border,
      gap: yAxisGap,
      ...(enabledYAxis
        ? {
            ticks: { show: false },
            size: fitYAxisSize || yAxisSize,
            splits: (self, axisIdx, scaleMin, scaleMax) =>
              makeAxisTicks({
                min: scaleMin,
                max: scaleMax,
                pixels: self.bbox.height / getPxRatio(),
                pixelsPerTick: yPixelsPerLabel,
                units,
                secondsAsTime,
              })
                .map(tick => tick.v)
                .filter(value => isWithinRange(value, scaleMin, scaleMax)),
            values: (self, splits) =>
              splits.map((value, index) => {
                const tickStep = getSplitGranularity(splits, index)
                const range = tickStep ? { min: value, max: value + tickStep } : {}
                const unitAttributes = chart.getUnitAttributesForValue(value, {
                  dimensionId,
                  ...range,
                })
                const options = { dimensionId, unitAttributes }
                return isModern() && isUnscaledTick(chart, value, unitAttributes)
                  ? chart.getConvertedValue(value, options)
                  : chart.getConvertedValueWithUnit(value, options)
              }),
          }
        : { ticks: { show: false }, values: () => [], size: hiddenAxisSize }),
    }

    return [xAxis, yAxis]
  }

  const getXRangeMs = self => {
    const { min, max } = self.scales.x
    return min == null || max == null ? null : [min * 1000, max * 1000]
  }

  const isInWindow = (self, timestamp) =>
    isInXRange(timestamp, getXRangeMs(self), chart.getAttribute("viewUpdateEvery"))

  const drawVerticalLine = (self, ctx, dimensions, color, dash) => {
    if (!Array.isArray(dimensions)) return

    const timestamp = dimensions[0]
    if (timestamp == null || !isInWindow(self, timestamp)) return

    const row = chart.getClosestRow(timestamp)
    const rowData = row === -1 ? null : chart.getPayload().data[row]
    if (!Array.isArray(rowData)) return

    const left = self.valToPos(rowData[0] / 1000, "x", true)
    const { top, height } = self.bbox

    ctx.save()
    ctx.beginPath()
    if (dash) ctx.setLineDash(dash)
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.moveTo(left, top)
    ctx.lineTo(left, top + height)
    ctx.stroke()
    ctx.restore()
  }

  const drawStackSegment = (self, ctx, xs, series, rows, color, edgeWidth, stepped) => {
    ctx.beginPath()

    traceStackTop(self, ctx, xs, series, rows, stepped)

    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i]
      ctx.lineTo(self.valToPos(xs[row], "x", true), self.valToPos(series[row][0], "y", true))
    }

    ctx.closePath()
    ctx.fillStyle = `${color}${stackedFillAlpha}`
    ctx.fill()

    ctx.beginPath()

    traceStackTop(self, ctx, xs, series, rows, stepped)

    ctx.lineWidth = edgeWidth
    ctx.strokeStyle = `${color}${stackedEdgeAlpha}`
    ctx.stroke()
  }

  const drawStacked = self => {
    if (chart.getAttribute("chartType") !== "stacked") return

    const dimensionIds = chart.getPayloadDimensionIds()
    const bounds = stackBounds()
    const xs = self.data[0]
    const { ctx } = self
    const stepped = chart.getAttribute("stepPlot")

    ctx.save()
    ctx.beginPath()
    ctx.rect(self.bbox.left, self.bbox.top, self.bbox.width, self.bbox.height)
    ctx.clip()

    const edgeWidth = window.devicePixelRatio || 1
    const plotWidth = self.bbox.width / getPxRatio()
    const visibleColumns = bounds.filter(Boolean)
    const xPositions = new Array(xs.length)
    const getX = row => {
      if (xPositions[row] === undefined) xPositions[row] = self.valToPos(xs[row], "x", true)
      return xPositions[row]
    }

    dimensionIds.forEach((id, index) => {
      const series = bounds[index]
      if (!series) return

      const color = chart.selectDimensionColor(id)
      if (isModern()) ctx.globalAlpha = getSeriesAlpha(id)

      getStackSegments(series, xs.length).forEach(([start, end]) => {
        const selected = selectStackRows(visibleColumns, getX, start, end, plotWidth)
        const rows = selected || defaultRows(start, end)

        drawStackSegment(self, ctx, xs, series, rows, color, edgeWidth, stepped)
      })
    })

    ctx.restore()
  }

  const drawHeatmap = self => {
    if (chart.getAttribute("chartType") !== "heatmap") return

    const dimensionIds = chart.getPayloadDimensionIds()
    const xs = self.data[0]
    if (!xs || !xs.length) return

    const { ctx } = self
    const getColor = makeGetColor(chart)
    const getCell = makeHeatmapCell(self, { gap: chart.getAttribute("heatmapCellGap") })
    const { all } = chart.getPayload()
    if (!all) return

    const { min: xMin, max: xMax } = self.scales.x
    const clipToWindow = Number.isFinite(xMin) && Number.isFinite(xMax)

    ctx.save()
    ctx.beginPath()
    ctx.rect(self.bbox.left, self.bbox.top, self.bbox.width, self.bbox.height)
    ctx.clip()

    dimensionIds.forEach(id => {
      const yIndex = chart.getHeatmapYIndex(id)
      if (yIndex === -1) return

      for (let row = 0; row < xs.length; row++) {
        const x = xs[row]
        if (clipToWindow && (x < xMin || x > xMax)) continue

        const value = chart.getRowDimensionValue(id, all[row], { allowNull: true })
        const color = getColor(value)
        if (color === "transparent") continue

        const cell = getCell(x, yIndex)
        ctx.fillStyle = color
        ctx.fillRect(cell.x, cell.y, cell.width, cell.height)
      }
    })

    ctx.restore()
  }

  const getBarSlotWidth = self => {
    const xs = self.data[0]

    let minSep = Infinity
    for (let i = 1; i < xs.length; i++) {
      const sep = self.valToPos(xs[i], "x", true) - self.valToPos(xs[i - 1], "x", true)
      if (sep < minSep) minSep = sep
    }

    return Number.isFinite(minSep) ? minSep : self.bbox.width
  }

  const getGroupedBars = (self, dimensionIds, groupWidth) => {
    const xs = self.data[0]
    const y0 = self.valToPos(0, "y", true)

    const visibleIds = dimensionIds.filter(isVisible)
    const barCount = visibleIds.length || 1
    const barWidth = groupWidth / barCount

    return visibleIds.map((id, barIndex) => {
      const values = self.data[dimensionIds.indexOf(id) + 1]
      const rects = []

      for (let row = 0; row < xs.length; row++) {
        const value = values[row]
        if (value == null) continue

        const valuePos = self.valToPos(value, "y", true)

        rects.push({
          left: self.valToPos(xs[row], "x", true) - groupWidth / 2 + barIndex * barWidth,
          top: Math.min(y0, valuePos),
          width: barWidth,
          height: Math.abs(valuePos - y0),
          radius: 0,
        })
      }

      return { id, rects }
    })
  }

  const getStackTopIndexes = (bounds, rows) => {
    const topIndexes = new Array(rows).fill(-1)

    for (let row = 0; row < rows; row++)
      topIndexes[row] = bounds.findIndex(
        columnBounds => columnBounds?.[row] && columnBounds[row][1] > columnBounds[row][0]
      )

    return topIndexes
  }

  const getStackedBars = (self, dimensionIds, groupWidth, rounded) => {
    const xs = self.data[0]
    const bounds = seriesStackBounds(self)
    const topIndexes = rounded ? getStackTopIndexes(bounds, xs.length) : []
    const maxRadius = barTopRadius * getPxRatio()

    return dimensionIds.reduce((bars, id, index) => {
      const columnBounds = bounds[index]
      if (!columnBounds) return bars

      const rects = []

      for (let row = 0; row < xs.length; row++) {
        const bound = columnBounds[row]
        if (!bound) continue

        const topPos = self.valToPos(bound[1], "y", true)
        const basePos = self.valToPos(bound[0], "y", true)
        const height = Math.abs(topPos - basePos)

        rects.push({
          left: self.valToPos(xs[row], "x", true) - groupWidth / 2,
          top: Math.min(topPos, basePos),
          width: groupWidth,
          height,
          radius: topIndexes[row] === index ? Math.min(maxRadius, height, groupWidth / 2) : 0,
        })
      }

      bars.push({ id, rects })
      return bars
    }, [])
  }

  const applyBarAlpha = (ctx, id) => {
    if (isModern()) ctx.globalAlpha = getSeriesAlpha(id)
  }

  const drawBarGlow = (ctx, { id, rects }) => {
    const color = chart.selectDimensionColor(id)
    const offset = ctx.canvas.width * 2

    ctx.save()
    applyBarAlpha(ctx, id)
    ctx.fillStyle = color
    ctx.shadowBlur = barGlowBlur * getPxRatio()
    ctx.shadowColor = withAlpha(color, barGlowAlpha)
    ctx.shadowOffsetX = offset

    rects.forEach(rect => {
      traceBar(ctx, rect, offset)
      ctx.fill()
    })

    ctx.restore()
  }

  const drawSolidBars = (ctx, { id, rects }) => {
    const color = chart.selectDimensionColor(id)
    ctx.fillStyle = color
    ctx.strokeStyle = darkenColor(color)
    ctx.lineWidth = getPxRatio()
    applyBarAlpha(ctx, id)

    rects.forEach(({ left, top, width, height }) => {
      ctx.fillRect(left, top, width, height)
      ctx.strokeRect(left, top, width, height)
    })
  }

  let barGradients = new Map()
  let nextBarGradients = new Map()

  const getBarGradient = (ctx, color, top, height) => {
    const theme = chart.getAttribute("theme")
    const key = `${color}:${top}:${height}:${theme}`
    const gradient =
      nextBarGradients.get(key) ||
      barGradients.get(key) ||
      makeBarGradient(ctx, color, top, height, theme)
    nextBarGradients.set(key, gradient)
    return gradient
  }

  const drawGradientBars = (ctx, { id, rects }) => {
    const color = chart.selectDimensionColor(id)
    applyBarAlpha(ctx, id)

    rects.forEach(rect => {
      const { left, top, width, height, radius } = rect
      if (!height) return

      ctx.fillStyle = getBarGradient(ctx, color, top, height)
      traceBar(ctx, rect)
      ctx.fill()

      ctx.fillStyle = color
      ctx.fillRect(left + radius, top, width - 2 * radius, barEdgeWidth)
    })
  }

  const drawBars = self => {
    const chartType = chart.getAttribute("chartType")
    if (!isBarType(chartType)) return

    const xs = self.data[0]
    if (!xs || !xs.length) return

    const dimensionIds = getPlottedDimensionIds(self)
    const groupWidth = Math.max(1, getBarSlotWidth(self) * barGroupWidth)
    const { ctx } = self

    ctx.save()
    ctx.beginPath()
    ctx.rect(self.bbox.left, self.bbox.top, self.bbox.width, self.bbox.height)
    ctx.clip()

    const gradient = chart.getAttribute("barFillStyle") === "gradient"
    const bars =
      chartType === "stackedBar"
        ? getStackedBars(self, dimensionIds, groupWidth, gradient)
        : getGroupedBars(self, dimensionIds, groupWidth)
    const glowIds = chart.getAttribute("barGlowDimensionIds") || []

    bars.filter(bar => glowIds.includes(bar.id)).forEach(bar => drawBarGlow(ctx, bar))
    bars.forEach(bar => (gradient ? drawGradientBars(ctx, bar) : drawSolidBars(ctx, bar)))

    barGradients = nextBarGradients
    nextBarGradients = new Map()

    ctx.restore()
  }

  const drawAnomaly = makeAnomaly(chartUI)
  const drawAnomalyShade = makeAnomalyShade(chartUI)
  const drawAnomalySpotlight = makeAnomalySpotlight(chartUI)
  const drawAnomalyBadge = makeAnomalyBadge(chartUI)
  const drawLiveEdge = makeLiveEdge(chartUI)
  const drawAnnotations = makeAnnotations(chartUI)
  const getHoverDimension = makeGetHoverDimension(chart)
  const getYAxisValueRange = () => {
    if (chart.getAttribute("chartType") === "heatmap")
      return [chart.getAttribute("min"), chart.getAttribute("max")]

    const [min, max] = chart.getAttribute("getValueRange")(chart, { dygraph: true })
    return [
      min === null ? chart.getAttribute("min") : min,
      max === null ? chart.getAttribute("max") : max,
    ]
  }

  const fireYAxisChange = () => {
    const [min, max] = getYAxisValueRange()
    if (min == null || max == null) return
    if (min === prevYMin && max === prevYMax) return

    prevYMin = min
    prevYMax = max
    chart.trigger("yAxisChange", min, max)
  }

  const drawHoverDots = (self, ctx, dimensions) => {
    if (!Array.isArray(dimensions)) return

    const timestamp = dimensions[0]
    if (timestamp == null || !isInWindow(self, timestamp)) return
    if (chart.getAttribute("chartType") === "heatmap") return

    const row = chart.getClosestRow(timestamp)
    if (row === -1) return

    const xs = self.data[0]
    if (!xs || xs[row] == null) return

    const x = self.valToPos(xs[row], "x", true)
    if (!Number.isFinite(x)) return

    const dpr = getPxRatio()
    const radius = (chart.isSparkline() ? sparklineHoverDotRadius : hoverDotRadius) * dpr
    const dimensionIds = chart.getPayloadDimensionIds()
    const chartType = chart.getAttribute("chartType")
    const stackEnds =
      chartType === "stacked" || chartType === "stackedBar"
        ? getRowStackEnds(self.data, row, index => isVisible(dimensionIds[index]))
        : null

    ctx.save()

    dimensionIds.forEach((id, index) => {
      if (!isVisible(id)) return

      const series = self.data[index + 1]
      const value = stackEnds ? stackEnds[index] : series && series[row]
      if (value == null) return

      const y = self.valToPos(value, "y", true)
      if (!Number.isFinite(y)) return

      ctx.beginPath()
      ctx.fillStyle = chart.selectDimensionColor(id)
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fill()
    })

    ctx.restore()
  }

  const strokeHeatmapCell = (self, ctx, x, yIndex, { color, lineWidth, dash = [] }) => {
    const pxRatio = getPxRatio()
    const cell = makeHeatmapCell(self, { gap: chart.getAttribute("heatmapCellGap") })(x, yIndex)
    const width = lineWidth * pxRatio

    ctx.save()
    ctx.beginPath()
    ctx.rect(self.bbox.left, self.bbox.top, self.bbox.width, self.bbox.height)
    ctx.clip()
    ctx.setLineDash(dash.map(length => length * pxRatio))
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.strokeRect(
      cell.x + width / 2,
      cell.y + width / 2,
      Math.max(0, cell.width - width),
      Math.max(0, cell.height - width)
    )
    ctx.restore()
  }

  const drawMarkedCell = (self, ctx) => {
    if (!isHeatmap(chart)) return

    const marked = getMarkedHeatmapCell(chart, () => getXRangeMs(self))
    const x = marked && self.data[0]?.[marked.row]
    if (x == null) return

    strokeHeatmapCell(self, ctx, x, marked.yIndex, {
      color: chart.getThemeAttribute("themeHeatmapMarkedCell"),
      lineWidth: markedCellLineWidth,
    })
  }

  const drawHoverCell = (self, ctx, hoverX) => {
    if (!isHeatmap(chart) || !chart.getAttribute("heatmapHoverCell")) return
    if (!Array.isArray(hoverX)) return

    const { x: timestamp, row: id } = getHoverRow(hoverX)
    const cell = findHeatmapCell(chart, timestamp, id, () => getXRangeMs(self))
    const x = cell && self.data[0]?.[cell.row]
    if (x == null) return

    strokeHeatmapCell(self, ctx, x, cell.yIndex, {
      color: chart.getAttribute("heatmapHoverColor") || chart.getThemeAttribute("themeCrosshair"),
      lineWidth: hoverCellLineWidth,
      dash: hoverCellLineDash,
    })
  }

  const renderCrosshair = () => {
    if (!u || !overlayCtx) return

    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height)

    const hoverX = chart.getAttribute("hoverX")
    const clickX = chart.getAttribute("clickX")

    drawMarkedCell(u, overlayCtx)
    drawHoverCell(u, overlayCtx, hoverX)
    drawVerticalLine(u, overlayCtx, hoverX, chart.getThemeAttribute("themeCrosshair"), [5, 5])
    drawVerticalLine(u, overlayCtx, clickX, chart.getThemeAttribute("themeNetdata"), [2, 2])
    drawHoverDots(u, overlayCtx, hoverX)
    drawHoverDots(u, overlayCtx, clickX)
  }

  const createOverlay = () => {
    if (!u) return

    const mainCanvas = u.ctx.canvas
    overlayCanvas = document.createElement("canvas")
    overlayCanvas.className = "netdata-crosshair-overlay"
    overlayCanvas.width = mainCanvas.width
    overlayCanvas.height = mainCanvas.height
    overlayCanvas.style.width = mainCanvas.style.width
    overlayCanvas.style.height = mainCanvas.style.height
    overlayCanvas.style.position = "absolute"
    overlayCanvas.style.top = mainCanvas.style.top || "0"
    overlayCanvas.style.left = mainCanvas.style.left || "0"
    overlayCanvas.style.pointerEvents = "none"
    overlayCtx = overlayCanvas.getContext("2d")
    mainCanvas.parentNode.appendChild(overlayCanvas)
  }

  const syncOverlaySize = () => {
    if (!u || !overlayCanvas) return

    const mainCanvas = u.ctx.canvas

    if (overlayCanvas.width !== mainCanvas.width) overlayCanvas.width = mainCanvas.width
    if (overlayCanvas.height !== mainCanvas.height) overlayCanvas.height = mainCanvas.height

    overlayCanvas.style.width = mainCanvas.style.width
    overlayCanvas.style.height = mainCanvas.style.height
  }

  const drawCrosshairLayer = () => {
    syncOverlaySize()
    renderCrosshair()
  }

  const destroyOverlay = () => {
    if (overlayCanvas && overlayCanvas.parentNode)
      overlayCanvas.parentNode.removeChild(overlayCanvas)
    overlayCanvas = null
    overlayCtx = null
  }

  const drawOverlays = self => overlays && overlays.draw(self)

  const afterUnderlay = self => {
    const dpr = getPxRatio()
    const { ctx, bbox } = self
    ctx.save()
    try {
      ctx.scale(dpr, dpr)
      chartUI.trigger(
        "afterUnderlayCallback",
        ctx,
        { x: bbox.left / dpr, y: bbox.top / dpr, w: bbox.width / dpr, h: bbox.height / dpr },
        self
      )
    } finally {
      ctx.restore()
    }
  }
  const drawOverlayLabels = self => overlays && overlays.drawLabels(self)

  const setCursor = self => {
    if (!chart.getAttribute("enabledHover")) return

    const { left, idx } = self.cursor
    const outside = left == null || left < 0 || idx == null

    if (outside) {
      lastHoverTimestamp = null
      lastHoverDimension = null

      if (!hovering) return

      hovering = false
      sdk.trigger("highlightBlur", chart)
      chart.trigger("highlightBlur")
      return
    }

    if (!hovering) hovering = true

    const timestamp = self.data[0][idx] * 1000
    const target = getHoverDimension(self)

    if (timestamp === lastHoverTimestamp && target === lastHoverDimension) return

    lastHoverTimestamp = timestamp
    lastHoverDimension = target

    const args = getHoverArgs(timestamp, target)
    sdk.trigger("highlightHover", chart, ...args)
    chart.trigger("highlightHover", ...args)
  }

  const emitNav = (name, ...args) => sdk.trigger(name, chart, ...args)

  const clearPanState = () =>
    chart
      .getApplicableNodes({ syncPanning: true }, { inherit: true })
      .forEach(node => node.updateAttributes({ enabledHover: true, panning: false }))

  const clearHighlightState = () =>
    chart
      .getApplicableNodes({ syncHighlight: true })
      .forEach(node => node.updateAttributes({ enabledHover: true, highlighting: false }))

  const isNearAnnotation = offsetX => {
    const overlays = chart.getAttribute("overlays")

    for (const overlayId in overlays) {
      const overlay = overlays[overlayId]
      if (overlay.type !== "annotation") continue

      const annotationX = u.valToPos(overlay.timestamp, "x")
      if (Math.abs(offsetX - annotationX) < 10) return true
    }

    return false
  }

  const snapToRow = rawMs => {
    const row = chart.getClosestRow(rawMs)
    const snappedX = row === -1 ? null : u.data[0]?.[row]
    return snappedX == null ? rawMs : snappedX * 1000
  }

  const annotate = (offsetX, xMs) => {
    if (isNearAnnotation(offsetX)) return

    const existingDraft = chart.getAttribute("draftAnnotation")
    if (existingDraft && existingDraft.status === "editing") return

    chart.updateAttribute("draftAnnotation", {
      timestamp: xMs / 1000,
      createdAt: new Date(),
      status: "draft",
    })

    emitNav("annotationCreate", xMs / 1000)
    chart.trigger("annotationCreate", xMs / 1000)
  }

  const getCursor = () => {
    const nav = chart.getAttribute("enabledNavigation") ? chart.getAttribute("navigation") : null
    const drag =
      nav === "selectVertical"
        ? { x: false, y: true, setScale: false }
        : nav === "select" || nav === "highlight"
          ? { x: true, y: false, setScale: false }
          : { x: false, y: false }

    return {
      focus: { prox: 16, alpha: 1 },
      drag,
      bind: {
        mousedown:
          (self, target, handler, onlyTarget = true) =>
          event => {
            if (event === edgeDownEvent || event.button !== 0) return
            if (!onlyTarget || event.target === target) handler(event)
          },
      },
      x: false,
      y: false,
      points: { show: false },
    }
  }

  const updateCursorDrag = () => {
    if (!u) return

    const { drag } = getCursor()
    u.cursor.drag.x = !!drag.x
    u.cursor.drag.y = !!drag.y
    u.cursor.drag.setScale = false
    u.redraw(false, false)
  }

  const onSetSelect = self => {
    if (!chart.getAttribute("enabledNavigation")) return

    const nav = chart.getAttribute("navigation")
    const vertical = nav === "selectVertical"
    if (nav !== "select" && nav !== "highlight" && !vertical) return
    if (selectEnded) return
    selectEnded = true

    const { select } = self

    if (vertical) {
      const range =
        select.height >= minDragPx
          ? [self.posToVal(select.top + select.height, "y"), self.posToVal(select.top, "y")]
          : null
      emitNav("highlightVerticalEnd", range)
    } else {
      const range =
        select.width >= minDragPx
          ? [
              Math.round(self.posToVal(select.left, "x")),
              Math.round(self.posToVal(select.left + select.width, "x")),
            ]
          : null
      emitNav("highlightEnd", range)
    }

    self.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
  }

  const moveXDebounced = debounce(300, (after, before) => {
    chart.moveX(after, before)
    xRangeOverride = null
  })

  const onWheel = event => {
    if (!chart.getAttribute("enabledNavigation")) return
    if (!event.shiftKey && !event.altKey) return
    if (event.deltaY === 0) return

    const left = u.cursor.left
    if (left == null || left < 0) return

    event.preventDefault()
    event.stopPropagation()

    const rect = u.over.getBoundingClientRect()
    const bias = rect.width === 0 ? 0 : left / rect.width

    const normalDef =
      typeof event.wheelDelta === "number" && !Number.isNaN(event.wheelDelta)
        ? event.wheelDelta / 40
        : event.deltaY * -1.2
    const normal = event.detail ? event.detail * -1 : normalDef
    const percentage = normal / 50

    const afterAxis = u.scales.x.min * 1000
    const beforeAxis = u.scales.x.max * 1000

    const delta = beforeAxis - afterAxis
    const increment = delta * percentage
    const afterIncrement = increment * bias
    const beforeIncrement = increment * (1 - bias)

    const afterSeconds = Math.round((afterAxis + afterIncrement) / 1000)
    const beforeSeconds = Math.round((beforeAxis - beforeIncrement) / 1000)

    const { fixedAfter, fixedBefore } = limitRange({ after: afterSeconds, before: beforeSeconds })

    if (fixedAfter * 1000 === afterAxis && fixedBefore * 1000 === beforeAxis) return

    xRangeOverride = [fixedAfter, fixedBefore]
    u.setScale("x", { min: fixedAfter, max: fixedBefore })
    moveXDebounced(fixedAfter, fixedBefore)
  }

  const emitPointer = name => event => {
    const rect = u.over.getBoundingClientRect()
    const dpr = getPxRatio()
    const offsetX = event.clientX - rect.left + u.bbox.left / dpr
    const offsetY = event.clientY - rect.top + u.bbox.top / dpr
    chartUI.trigger(name, {
      offsetX,
      offsetY,
      layerX: offsetX,
      layerY: offsetY,
      clientX: event.clientX,
      clientY: event.clientY,
      pageX: event.pageX,
      pageY: event.pageY,
    })
  }

  const attachNavigation = () => {
    const over = u.over
    let detachDoc = null

    const activeGestures = new Set()

    const finishActiveGestures = emit => {
      const gestures = [...activeGestures]
      activeGestures.clear()
      gestures.forEach(finish => finish(emit))
    }

    const onOverMove = emitPointer("mousemove")
    const onOverOut = emitPointer("mouseout")
    const onOverOver = emitPointer("mouseover")

    const getMarkedRange = () => {
      if (!chart.getAttribute("markRange") || !chart.getAttribute("enabledNavigation")) return null
      return chart.getAttribute("overlays")?.highlight?.range || null
    }

    const hasHighlight = () => !!chart.getAttribute("overlays")?.highlight

    const hitRangeEdge = (clientX, clientY, tolerancePx) => {
      const range = getMarkedRange()
      if (!range) return null

      const rect = over.getBoundingClientRect()
      const x = clientX - rect.left
      const y = clientY - rect.top
      if (x < 0 || x > rect.width || y < 0 || y > rect.height) return null

      const [leftDistance, rightDistance] = range.map(value => Math.abs(x - u.valToPos(value, "x")))
      const index = leftDistance <= rightDistance ? 0 : 1
      return Math.min(leftDistance, rightDistance) <= tolerancePx ? index : null
    }

    const setHighlightRange = range => {
      const overlays = chart.getAttribute("overlays")
      if (!overlays?.highlight) return

      chart.updateAttribute("overlays", {
        ...overlays,
        highlight: { ...overlays.highlight, range },
      })
    }

    const startEdgeDrag = (index, startX, onLost = () => {}) => {
      const range0 = getMarkedRange()
      const fixed = range0[1 - index]
      const edgeX0 = u.valToPos(range0[index], "x")
      let moved = false
      let lost = false

      const toRange = clientX => {
        const { min, max } = u.scales.x
        const value = Math.min(
          Math.max(Math.round(u.posToVal(edgeX0 + clientX - startX, "x")), Math.ceil(min)),
          Math.floor(max)
        )
        return value < fixed ? [value, fixed] : [fixed, value]
      }

      const move = clientX => {
        if (lost) return
        if (!hasHighlight()) {
          lost = true
          return onLost()
        }
        if (!moved && Math.abs(clientX - startX) < minDragPx) return
        moved = true
        setHighlightRange(toRange(clientX))
      }

      const end = (clientX, commit) => {
        if (!moved || lost || !hasHighlight()) return

        const range = toRange(clientX)
        const widthPx = u.valToPos(range[1], "x") - u.valToPos(range[0], "x")
        if (!commit || widthPx < minDragPx) return setHighlightRange(range0)

        chart.markRange(range)
      }

      return { move, end }
    }

    let edgeCursor = null

    const updateEdgeCursor = (clientX, clientY) => {
      const nearEdge = hitRangeEdge(clientX, clientY, edgeHitPx.mouse) !== null
      if (nearEdge && edgeCursor === null) {
        edgeCursor = over.style.cursor
        over.style.cursor = "ew-resize"
      } else if (!nearEdge && edgeCursor !== null) restoreEdgeCursor()
    }

    const restoreEdgeCursor = () => {
      if (edgeCursor === null) return
      over.style.cursor = edgeCursor
      edgeCursor = null
    }

    let mouseEdgeDragging = false

    const onEdgeHover = event => {
      if (mouseEdgeDragging) return
      if (event.buttons) restoreEdgeCursor()
      else updateEdgeCursor(event.clientX, event.clientY)
    }

    const onEdgeLeave = () => {
      if (!mouseEdgeDragging) restoreEdgeCursor()
    }

    const onEdgeDown = event => {
      if (event.button !== 0) return

      const index = hitRangeEdge(event.clientX, event.clientY, edgeHitPx.mouse)
      if (index === null) return

      event.preventDefault()
      edgeDownEvent = event

      let lastX = event.clientX
      let lastY = event.clientY
      mouseEdgeDragging = true

      const finish = commit => {
        document.removeEventListener("mousemove", onMove)
        document.removeEventListener("mouseup", onUp)
        activeGestures.delete(finish)
        mouseEdgeDragging = false
        drag.end(lastX, commit)
        updateEdgeCursor(lastX, lastY)
      }

      const drag = startEdgeDrag(index, event.clientX, () => finish(false))

      const onMove = ev => {
        lastX = ev.clientX
        lastY = ev.clientY
        drag.move(lastX)
      }

      const onUp = ev => {
        lastX = ev.clientX
        lastY = ev.clientY
        finish(true)
      }

      activeGestures.add(finish)
      document.addEventListener("mousemove", onMove)
      document.addEventListener("mouseup", onUp)
    }

    const onDown = event => {
      if (event.button !== 0 || event === edgeDownEvent) return
      if (!chart.getAttribute("enabledNavigation")) return
      if (chart.getAttribute("navigation") !== "pan") return

      event.preventDefault()

      moveXDebounced.cancel({ upcomingOnly: true })

      const left0 = event.clientX
      const min0 = u.scales.x.min
      const max0 = u.scales.x.max
      const unitsPerPx = u.posToVal(1, "x") - u.posToVal(0, "x")
      let moved = false

      emitNav("panStart")

      const onMove = ev => {
        if (!moved && Math.abs(ev.clientX - left0) < minDragPx) return
        moved = true
        const dx = unitsPerPx * (ev.clientX - left0)
        xRangeOverride = [min0 - dx, max0 - dx]
        u.setScale("x", { min: min0 - dx, max: max0 - dx })
      }

      const finish = emit => {
        document.removeEventListener("mousemove", onMove)
        document.removeEventListener("mouseup", onUp)
        detachDoc = null
        activeGestures.delete(finish)

        const [rangeMin, rangeMax] = xRangeOverride || [u.scales.x.min, u.scales.x.max]
        xRangeOverride = null

        if (emit && moved) emitNav("panEnd", [rangeMin * 1000, rangeMax * 1000])
        else clearPanState()
      }

      const onUp = () => finish(true)

      activeGestures.add(finish)
      document.addEventListener("mousemove", onMove)
      document.addEventListener("mouseup", onUp)
      detachDoc = () => {
        document.removeEventListener("mousemove", onMove)
        document.removeEventListener("mouseup", onUp)
      }
    }

    const onDblClick = () => {
      if (!chart.getAttribute("enabledNavigation")) return

      chart.resetNavigation()
    }

    let downX = null
    let downY = null
    let dragged = false
    let downedOnOver = false

    const onDownTrack = event => {
      if (event.button !== 0 || event === edgeDownEvent) return
      downX = event.clientX
      downY = event.clientY
      dragged = false
      downedOnOver = true
      document.addEventListener("mousemove", onMoveTrack)
      document.addEventListener("mouseup", onUpTrack)
    }

    const detachTrack = () => {
      document.removeEventListener("mousemove", onMoveTrack)
      document.removeEventListener("mouseup", onUpTrack)
    }

    const onMoveTrack = event => {
      if (!downedOnOver) return
      if (
        Math.abs(event.clientX - downX) >= minDragPx ||
        Math.abs(event.clientY - downY) >= minDragPx
      )
        dragged = true
    }

    const onUpTrack = event => {
      detachTrack()
      if (!downedOnOver) return

      const wasDrag = dragged
      downedOnOver = false
      dragged = false

      if (wasDrag) return
      if (!chart.getAttribute("enabledNavigation")) return
      if (chart.getAttribute("navigation") !== "pan") return

      const rect = over.getBoundingClientRect()
      const offsetX = event.clientX - rect.left
      if (offsetX < 0 || offsetX > rect.width) return

      const xMs = snapToRow(u.posToVal(offsetX, "x") * 1000)
      const target = getHoverDimension(u)
      const dimensionId = target?.band ?? target

      if (isHeatmap(chart) && chart.getAttribute("heatmapCellClick")) {
        if (target?.band || chart.getHeatmapYIndex(dimensionId) === -1) return

        emitNav("heatmapCellClick", xMs, dimensionId)
        chart.trigger("heatmapCellClick", xMs, dimensionId)
        return
      }

      chartUI.trigger("click", event, xMs, [])
      if (areAnnotationsDisabled(chart)) return

      if (isModern()) chart.updateAttribute("clickX", [xMs, null])
      annotate(offsetX, xMs)

      emitNav("highlightClick", xMs, dimensionId)
      chart.trigger("highlightClick", xMs, dimensionId)
    }

    let lastTouchEndTime = 0
    let touchMoved = false
    let touchPanning = false
    let touchStartX = 0
    let touchMin0 = 0
    let touchMax0 = 0
    let touchUnitsPerPx = 0
    let pinching = false
    let pinchStartDistance = 0
    let pinchAnchor = 0

    const touchSpread = touches => Math.abs(touches[1].clientX - touches[0].clientX)

    const setXRange = (after, before) => {
      const { fixedAfter, fixedBefore } = limitRange({
        after: Math.round(after),
        before: Math.round(before),
      })
      if (fixedBefore - fixedAfter < 1) return

      xRangeOverride = [fixedAfter, fixedBefore]
      u.setScale("x", { min: fixedAfter, max: fixedBefore })
      moveXDebounced(fixedAfter, fixedBefore)
    }

    const startPinch = touches => {
      pinching = true
      pinchStartDistance = touchSpread(touches)
      const rect = over.getBoundingClientRect()
      const midX = (touches[0].clientX + touches[1].clientX) / 2
      pinchAnchor = u.posToVal(midX - rect.left, "x")
      touchMin0 = u.scales.x.min
      touchMax0 = u.scales.x.max
    }

    const finishTouchPan = emit => {
      touchPanning = false
      activeGestures.delete(finishTouchPan)

      const [rangeMin, rangeMax] = xRangeOverride || [u.scales.x.min, u.scales.x.max]
      xRangeOverride = null

      if (emit) emitNav("panEnd", [rangeMin * 1000, rangeMax * 1000])
      else clearPanState()
    }

    let touchEdgeDrag = null
    let touchEdgeId = null
    let touchEdgeX = 0
    let touchEdgeSpent = false

    const findTouch = (touches, id) =>
      Array.from(touches || []).find(touch => touch.identifier === id)

    const isFreshGesture = event =>
      Array.from(event.touches).every(touch => findTouch(event.changedTouches, touch.identifier))

    const finishTouchEdgeDrag = commit => {
      activeGestures.delete(finishTouchEdgeDrag)
      const drag = touchEdgeDrag
      touchEdgeDrag = null
      drag.end(touchEdgeX, commit)
    }

    const onTouchCancel = event => {
      if (touchEdgeDrag) finishTouchEdgeDrag(false)
      touchEdgeSpent = !!event.touches?.length
    }

    const onTouchStart = event => {
      if (!chart.getAttribute("enabledNavigation")) return

      const touch = event.touches[0]
      if (!touch) return

      event.preventDefault()

      if (touchEdgeSpent && isFreshGesture(event)) touchEdgeSpent = false

      if (touchEdgeDrag || touchEdgeSpent) return

      const edgeIndex =
        event.touches.length === 1
          ? hitRangeEdge(touch.clientX, touch.clientY, edgeHitPx.touch)
          : null
      if (edgeIndex !== null) {
        touchEdgeId = touch.identifier
        touchEdgeX = touch.clientX
        touchEdgeDrag = startEdgeDrag(edgeIndex, touch.clientX)
        activeGestures.add(finishTouchEdgeDrag)
        return
      }

      moveXDebounced.cancel({ upcomingOnly: true })

      touchMoved = false
      touchPanning = false
      pinching = false

      if (event.touches.length > 1) {
        startPinch(event.touches)
        return
      }

      touchStartX = touch.clientX
      touchMin0 = u.scales.x.min
      touchMax0 = u.scales.x.max
      touchUnitsPerPx = u.posToVal(1, "x") - u.posToVal(0, "x")
    }

    const onTouchMove = event => {
      if (!chart.getAttribute("enabledNavigation")) return

      const touch = event.touches[0]
      if (!touch) return

      event.preventDefault()

      if (touchEdgeSpent) return

      if (touchEdgeDrag) {
        const edgeTouch = findTouch(event.touches, touchEdgeId)
        if (!edgeTouch) return

        touchEdgeX = edgeTouch.clientX
        touchEdgeDrag.move(touchEdgeX)
        return
      }

      if (event.touches.length > 1) {
        if (!pinching) startPinch(event.touches)

        touchMoved = true
        const spread = touchSpread(event.touches)
        if (!spread || !pinchStartDistance) return

        const scale = pinchStartDistance / spread
        setXRange(
          pinchAnchor - (pinchAnchor - touchMin0) * scale,
          pinchAnchor + (touchMax0 - pinchAnchor) * scale
        )
        return
      }

      if (pinching) return

      if (!touchMoved) {
        touchMoved = true
        touchPanning = true
        emitNav("panStart")
        activeGestures.add(finishTouchPan)
      }

      const dx = touchUnitsPerPx * (touch.clientX - touchStartX)
      xRangeOverride = [touchMin0 - dx, touchMax0 - dx]
      u.setScale("x", { min: touchMin0 - dx, max: touchMax0 - dx })
    }

    const onTouchEnd = event => {
      if (!chart.getAttribute("enabledNavigation")) return

      event.preventDefault()

      if (touchEdgeSpent) {
        touchEdgeSpent = event.touches.length > 0
        return
      }

      if (touchEdgeDrag) {
        if (!findTouch(event.changedTouches, touchEdgeId)) return

        touchEdgeSpent = event.touches.length > 0
        finishTouchEdgeDrag(true)
        return
      }

      if (pinching) {
        if (event.touches.length === 0) pinching = false
        lastTouchEndTime = Date.now()
        return
      }

      const now = Date.now()

      if (now - lastTouchEndTime < doubleTapDelay) {
        lastTouchEndTime = now
        xRangeOverride = null
        chart.resetNavigation()
        return
      }

      lastTouchEndTime = now

      if (!touchMoved) {
        const touch = event.changedTouches?.[0]
        if (!touch) return

        const rect = over.getBoundingClientRect()
        const offsetX = touch.clientX - rect.left
        if (offsetX < 0 || offsetX > rect.width) return
        const rawMs = u.posToVal(offsetX, "x") * 1000
        const xMs = chart.getAttribute("markRange") ? snapToRow(rawMs) : rawMs
        chartUI.trigger("click", touch, xMs, [])
        if (areAnnotationsDisabled(chart)) return

        chart.updateAttribute("clickX", [xMs, null])
        if (chart.getAttribute("markRange") && chart.getAttribute("navigation") === "pan")
          annotate(offsetX, xMs)
        return
      }

      if (touchPanning) finishTouchPan(true)
    }

    let detachSelectUp = null

    const onSelectDown = event => {
      if (event.button !== 0 || event === edgeDownEvent) return
      if (!chart.getAttribute("enabledNavigation")) return

      const nav = chart.getAttribute("navigation")
      const vertical = nav === "selectVertical"
      if (nav !== "select" && nav !== "highlight" && !vertical) return

      selectEnded = false
      emitNav(vertical ? "highlightVerticalStart" : "highlightStart")

      const finish = emit => {
        document.removeEventListener("mouseup", onSelectUp)
        detachSelectUp = null
        activeGestures.delete(finish)
        if (selectEnded) return
        selectEnded = true

        if (emit) emitNav(vertical ? "highlightVerticalEnd" : "highlightEnd", null)
        else clearHighlightState()
      }

      const onSelectUp = () => finish(true)

      activeGestures.add(finish)
      document.addEventListener("mouseup", onSelectUp)
      detachSelectUp = () => document.removeEventListener("mouseup", onSelectUp)
    }

    const modifierNavigation = event => {
      if (event.shiftKey && event.altKey) return "selectVertical"
      if (event.altKey) return "highlight"
      if (event.shiftKey) return "select"
      return null
    }

    const isSelectNavigation = navigation =>
      navigation === "select" || navigation === "highlight" || navigation === "selectVertical"

    const onModifierDown = event => {
      if (event.button !== 0 || event === edgeDownEvent) return
      if (!chart.getAttribute("enabledNavigation")) return

      const navigation = modifierNavigation(event)
      if (!navigation) return

      const current = chart.getAttribute("navigation")
      if (current === navigation) return

      const prevNavigation = chart.getAttribute("prevNavigation") ?? current
      if (isSelectNavigation(navigation)) selectEnded = false
      chart.updateAttributes({ navigation, prevNavigation })
      document.addEventListener("mouseup", onModifierUp)
    }

    const restoreNavigation = () => {
      const prevNavigation = chart.getAttribute("prevNavigation")
      if (typeof prevNavigation === "string")
        chart.updateAttributes({ navigation: prevNavigation, prevNavigation: null })
    }

    const onModifierUp = () => {
      document.removeEventListener("mouseup", onModifierUp)
      setTimeout(restoreNavigation)
    }

    const switchTarget = over.parentNode || over

    switchTarget.addEventListener("mousedown", onEdgeDown, true)
    switchTarget.addEventListener("mousedown", onModifierDown, true)
    over.addEventListener("mousedown", onDown)
    over.addEventListener("mousedown", onDownTrack)
    over.addEventListener("mousedown", onSelectDown)
    over.addEventListener("wheel", onWheel, { passive: false })
    over.addEventListener("dblclick", onDblClick)
    over.addEventListener("touchstart", onTouchStart, { passive: false })
    over.addEventListener("touchmove", onTouchMove, { passive: false })
    over.addEventListener("touchend", onTouchEnd)
    over.addEventListener("touchcancel", onTouchCancel)
    over.addEventListener("mousemove", onOverMove)
    over.addEventListener("mouseout", onOverOut)
    over.addEventListener("mouseover", onOverOver)
    over.addEventListener("mousemove", onEdgeHover)
    over.addEventListener("mouseleave", onEdgeLeave)

    return ({ emitGestureEnd = false } = {}) => {
      finishActiveGestures(emitGestureEnd)

      switchTarget.removeEventListener("mousedown", onEdgeDown, true)
      switchTarget.removeEventListener("mousedown", onModifierDown, true)
      over.removeEventListener("mousedown", onDown)
      over.removeEventListener("mousedown", onDownTrack)
      over.removeEventListener("mousedown", onSelectDown)
      detachTrack()
      document.removeEventListener("mouseup", onModifierUp)
      over.removeEventListener("touchstart", onTouchStart)
      over.removeEventListener("touchmove", onTouchMove)
      over.removeEventListener("touchend", onTouchEnd)
      over.removeEventListener("touchcancel", onTouchCancel)
      over.removeEventListener("wheel", onWheel)
      over.removeEventListener("dblclick", onDblClick)
      over.removeEventListener("mousemove", onOverMove)
      over.removeEventListener("mouseout", onOverOut)
      over.removeEventListener("mouseover", onOverOver)
      over.removeEventListener("mousemove", onEdgeHover)
      over.removeEventListener("mouseleave", onEdgeLeave)
      restoreEdgeCursor()
      if (detachDoc) detachDoc()
      if (detachSelectUp) detachSelectUp()
    }
  }

  const getLastXLabelOverflow = self => {
    const axis = self.axes[0]
    const splits = axis._splits || []
    const label = (axis._values || [])[splits.length - 1]
    if (label == null || label === "") return 0

    const { min, max } = self.scales.x
    if (min == null || max == null || max === min) return 0

    const plotWidth = self.bbox.width / getPxRatio()
    const distanceToEdge = ((max - splits[splits.length - 1]) / (max - min)) * plotWidth

    return Math.ceil(measureLabel(label, axis.font[0]) / 2 - distanceToEdge)
  }

  const getRightPad = self => {
    const pad = isLiveLayout(chart) ? haloRadius : rightPad
    if (!chart.getAttribute("xAxisFitLastLabel")) return pad

    return Math.max(pad, getLastXLabelOverflow(self))
  }

  const create = () => {
    if (!element) return

    const data = getData()
    const empty = !data
    if (empty && !chart.getAttribute("loaded")) return

    const scales = getScales()
    if (empty) scales.y = { range: () => getEmptyValueRange() }

    u = new uPlot(
      {
        width: chartUI.getChartWidth(),
        height: chartUI.getChartHeight(),
        padding: [() => getVerticalBudget().topPad, getRightPad, null, null],
        legend: { show: false },
        cursor: getCursor(),
        scales,
        series: empty ? [{}] : getSeries(),
        axes: getAxes(),
        hooks: whileLive({
          setCursor: [setCursor],
          drawClear: [drawOverlays, drawAnomalyShade, afterUnderlay],
          setSelect: [onSetSelect],
          draw: empty
            ? [fireYAxisChange]
            : [
                fireYAxisChange,
                drawStacked,
                drawHeatmap,
                drawBars,
                drawAnomalySpotlight,
                drawAnomaly,
                drawAnomalyBadge,
                drawAnnotations,
                drawLiveEdge,
                drawOverlayLabels,
                drawCrosshairLayer,
              ],
        }),
      },
      empty ? [[0]] : data,
      element
    )

    createOverlay()
    renderCrosshair()

    detachNavigation = attachNavigation()
  }

  const whileLive = hooks => {
    let destroyed = false

    return {
      ...Object.fromEntries(
        Object.entries(hooks).map(([name, fns]) => [
          name,
          fns.map(fn => (...args) => (destroyed ? undefined : fn(...args))),
        ])
      ),
      destroy: [
        () => {
          destroyed = true
        },
      ],
    }
  }

  const destroyChart = ({ emitGestureEnd = false } = {}) => {
    if (!u) return

    if (detachNavigation) {
      detachNavigation({ emitGestureEnd })
      detachNavigation = null
    }

    destroyOverlay()
    u.destroy()
    u = null
  }

  const matchesSeries = self =>
    chart.getPayloadDimensionIds().every((id, index) => self.series[index + 1]?.label === id)

  const rebuild = () => {
    destroyChart({ emitGestureEnd: true })
    create()
  }

  const onUnitsConversionChange = () => u && u.redraw(false, true)

  const onLegendModeChange = (next, prev) => {
    if (!u || !isModern() || (next !== "live" && prev !== "live")) return
    u.redraw(false, true)
  }

  const onPausedChange = () => {
    if (u && isLiveLayout(chart)) u.redraw(false, false)
  }

  const render = () => {
    if (!element) return false

    const { highlighting, panning, processing } = chart.getAttributes()
    if (highlighting || panning || processing) return false

    const data = getData()
    if (!data && !chart.getAttribute("loaded")) {
      destroyChart()
      return false
    }

    const frameData = data || [[0]]

    if (!u) create()
    else if (u.series.length !== frameData.length || (data && !matchesSeries(u))) rebuild()
    else u.setData(frameData)

    chartUI.render()
    renderCrosshair()
    chartUI.trigger("rendered")
    return true
  }

  const mount = el => {
    if (element) return

    element = el
    chartUI.mount(el)
    element.classList.add(chart.getAttribute("theme"))

    resizeObserver = makeResizeObserver(
      element,
      () => chartUI.trigger("resize"),
      () => chartUI.trigger("resize")
    )

    listeners = unregister(
      chartUI.on("resize", () => {
        if (!u) return
        u.setSize({ width: chartUI.getChartWidth(), height: chartUI.getChartHeight() })
        syncOverlaySize()
        renderCrosshair()
      }),
      chart.onAttributeChange("hoverX", () => renderCrosshair()),
      chart.onAttributeChange("clickX", () => renderCrosshair()),
      chart.onAttributeChange("focusedDimensionId", applyFocus),
      chart.onAttributeChange("legendMode", onLegendModeChange),
      chart.getRoot().onAttributeChange("paused", onPausedChange),
      chart.onAttributeChange("overlays", overlays.toggle),
      chart.onAttributeChange("draftAnnotation", overlays.toggle),
      chart.onAttributeChange("enabledAnnotations", overlays.toggle),
      chart.onAttributeChange("highlightOpacity", overlays.toggle),
      chart.onAttributeChange("selectedLegendDimensions", rebuild),
      chart.onAttributeChange("chartType", rebuild),
      chart.onAttributeChange("stepPlot", rebuild),
      chart.onAttributeChange("colorOverrides", rebuild),
      chart.onAttributeChange("navigation", updateCursorDrag),
      chart.onAttributeChange("enabledNavigation", rebuild),
      chart.onAttributeChange("enabledXAxis", rebuild),
      chart.onAttributeChange("enabledYAxis", rebuild),
      chart.onAttributeChange("staticValueRange", () => {
        if (!u) return
        u.setData(u.data, true)
        renderCrosshair()
      }),
      chart.onAttributeChange("heatmapKeepEmptyRows", () => {
        if (!u) return
        u.setData(u.data, true)
        renderCrosshair()
      }),
      chart.onAttributeChange("timezone", () => u && u.redraw(false, true)),
      chart.onAttributeChange("heatmapBucketUnit", () => u && u.redraw(false, true)),
      chart.onAttributeChange("heatmapCellGap", () => u && u.redraw(false, false)),
      chart.onAttributeChange("heatmapPalette", () => u && u.redraw(false, false)),
      chart.onAttributeChange("heatmapMarkedCell", () => renderCrosshair()),
      chart.onAttributeChange("heatmapHoverCell", () => renderCrosshair()),
      chart.onAttributeChange("heatmapHoverColor", () => renderCrosshair()),
      chart.onAttributeChange("heatmapColorScale", () => u && u.redraw(false, false)),
      chart.onAttributeChange("anomalySpotlight", () => u && u.redraw(false, false)),
      chart.onAttributeChange("barFillStyle", () => u && u.redraw(false, false)),
      chart.onAttributeChange("barGlowDimensionIds", () => u && u.redraw(false, false)),
      chart.onAttributeChange("unitsConversionPrefix", onUnitsConversionChange),
      chart.onAttributeChange("unitsConversionBase", onUnitsConversionChange),
      chart.onAttributeChange("theme", (next, prev) => {
        if (!element) return

        element.classList.remove(prev)
        element.classList.add(next)
        rebuild()
      })
    )

    render()
  }

  const unmount = () => {
    if (!element) return

    moveXDebounced.cancel()
    if (listeners) listeners()
    if (resizeObserver) resizeObserver()

    destroyChart()
    hovering = false
    lastHoverTimestamp = null
    lastHoverDimension = null
    element = null
    chartUI.unmount()
  }

  const getUPlot = () => u

  const getChartWidth = () => (u ? u.over.clientWidth : chartUI.getChartWidth())

  const getChartHeight = () => (u ? u.over.clientHeight : chartUI.getChartHeight())

  const getXAxisRange = () => (u ? [u.scales.x.min * 1000, u.scales.x.max * 1000] : null)

  const getPlotArea = () => {
    if (!u) return { left: 0, top: 0, width: 0, height: 0 }
    const dpr = getPxRatio()
    return {
      left: u.bbox.left / dpr,
      top: u.bbox.top / dpr,
      width: u.bbox.width / dpr,
      height: u.bbox.height / dpr,
    }
  }

  const getXCoord = timestampMs => {
    if (!u) return 0
    const dpr = getPxRatio()
    return u.bbox.left / dpr + u.valToPos(timestampMs / 1000, "x")
  }

  const getYCoord = value => (u ? u.bbox.top / getPxRatio() + u.valToPos(value, "y") : null)

  const instance = {
    ...chartUI,
    getChartWidth,
    getChartHeight,
    mount,
    unmount,
    render,
    getUPlot,
    getXAxisRange,
    getPlotArea,
    getXCoord,
    getYCoord,
  }

  overlays = makeOverlays(instance)

  return instance
}
