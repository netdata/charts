import Dygraph from "dygraphs"
import makeChartUI from "@/sdk/makeChartUI"
import makeResizeObserver from "@/helpers/makeResizeObserver"
import makeExecuteLatest from "@/helpers/makeExecuteLatest"
import {
  isHeatmap,
  getHeatmapRowsRange,
  snapHeatmapRange,
  getHeatmapLabelOffset,
} from "@/helpers/heatmap"
import {
  makeLinePlotter,
  makeStackedAreaPlotter,
  makeStackedBarPlotter,
  makeMultiColumnBarPlotter,
  makeHeatmapPlotter,
  makeAnomalyPlotter,
  makeAnnotationsPlotter,
} from "./plotters"
import { numericTicker, heatmapTicker } from "./tickers"
import makeNavigation from "./navigation"
import makeHoverX from "./hoverX"
import makeOverlays from "./overlays"
import crosshair, { drawCrosshairLine, clearInteractionLayer, drawHoverCell } from "./crosshair"
import { makeDivergingStackedDataHandler } from "./divergingStack"
import makeDygraphWithoutLegend from "./makeDygraph"
import { makeReusableLineDataHandler } from "./reusableLineDataHandler"
import { toSeriesName } from "./seriesNames"
import { getHoverRow } from "@/helpers/hoverRows"
import isInXRange from "@/helpers/isInXRange"
import { resolveXAxisTimeStyle } from "@/sdk/makeIntls"

const touchEvents = ["touchstart", "touchmove", "touchend"]

const preventTouch = event => event.preventDefault()

export default (sdk, chart) => {
  const chartUI = makeChartUI(sdk, chart)
  const DivergingStackedDataHandler = makeDivergingStackedDataHandler(chart)
  const ReusableLineDataHandler = makeReusableLineDataHandler()
  let dygraph = null
  let touchElement = null
  let listeners = []
  let navigation = null
  let hoverX = null
  let resizeObserver = null
  let overlays = null
  let executeLatest = null
  let applyingOptions = false

  const updateOptions = options => {
    const blockRedraw = applyingOptions
    applyingOptions = true

    try {
      return dygraph.updateOptions(options, blockRedraw)
    } finally {
      applyingOptions = blockRedraw
    }
  }

  const mount = element => {
    if (dygraph) return

    chartUI.mount(element)

    const theme = chart.getAttribute("theme")
    element.classList.add(theme)

    const attributes = chart.getAttributes()
    const { data } = chart.getPayload()

    executeLatest = makeExecuteLatest()

    const isEmpty = attributes.outOfLimits || data.length === 0

    dygraph = makeDygraphWithoutLegend(element, isEmpty ? [[0]] : data, {
      // timingName: chart.getId(),
      legend: "never",
      showLabelsOnHighlight: false,

      dateWindow: chart.getDateWindow(),
      clickCallback: executeLatest.add((...args) => chartUI.trigger("click", ...args)),
      highlightCallback: executeLatest.add((...args) =>
        chartUI.trigger("highlightCallback", ...args)
      ),
      unhighlightCallback: executeLatest.add(() => chartUI.trigger("unhighlightCallback")),
      drawCallback: (...args) => chartUI.trigger("drawCallback", ...args),
      underlayCallback: (...args) => {
        chartUI.trigger("underlayCallback", ...args)
        chartUI.trigger("afterUnderlayCallback", ...args)
      },
      interactionModel: {
        willDestroyContextMyself: true,
        mouseout: (...args) => chartUI.trigger("mouseout", ...args),
        mousedown: executeLatest.add((...args) => chartUI.trigger("mousedown", ...args)),
        mousemove: (...args) => chartUI.trigger("mousemove", ...args),
        mouseover: (...args) => chartUI.trigger("mouseover", ...args),
        mouseup: (...args) => chartUI.trigger("mouseup", ...args),
        touchstart: (...args) => chartUI.trigger("touchstart", ...args),
        touchmove: (...args) => chartUI.trigger("touchmove", ...args),
        touchend: (...args) => chartUI.trigger("touchend", ...args),
        dblclick: executeLatest.add((...args) => chartUI.trigger("dblclick", ...args)),
        wheel: (...args) => chartUI.trigger("wheel", ...args),
      },
      series: {
        ...(attributes.showAnomalies && {
          ANOMALY_RATE: {
            plotter: makeAnomalyPlotter(chartUI),
            drawPoints: false,
            pointSize: 0,
            highlightCircleSize: 0,
          },
        }),
        ...(attributes.showAnnotations && {
          ANNOTATIONS: {
            plotter: makeAnnotationsPlotter(chartUI),
            drawPoints: false,
            pointSize: 0,
            highlightCircleSize: 0,
          },
        }),
      },

      strokeBorderWidth: 0,
      axisLabelFontSize: attributes.axisLabelFontSize,
      axisLineWidth: 1,
      gridLineWidth: 1,
      maxNumberWidth: 8,
      highlightSeriesBackgroundAlpha: 1,
      drawGapEdgePoints: true,
      ylabel: undefined,
      digitsAfterDecimal:
        chart.getAttribute("unitsConversionFractionDigits")[0] < 0
          ? 0
          : chart.getAttribute("unitsConversionFractionDigits")[0],
      yLabelWidth: 0,
      yRangePad: 15,
      labelsSeparateLines: true,
      rightGap: -5,

      ...makeChartTypeOptions(),
      ...makeThemingOptions(),
      ...makeVisibilityOptions(),
      ...makeDataOptions(),
      ...makeSparklineOptions(),
      ...makeColorOptions(),
    })

    resizeObserver = makeResizeObserver(
      element,
      () => chartUI.trigger("resize"),
      () => chartUI.trigger("resize")
    )

    touchElement = element
    touchEvents.forEach(eventType => {
      element.addEventListener(eventType, preventTouch, { passive: false })
    })

    hoverX.toggle(attributes.enabledHover)
    navigation.toggle(attributes.enabledNavigation, attributes.navigation)

    const onUnitsConversionChange = () =>
      updateOptions({
        ...makeChartTypeOptions(),
        digitsAfterDecimal:
          chart.getAttribute("unitsConversionFractionDigits")[0] < 0
            ? 0
            : chart.getAttribute("unitsConversionFractionDigits")[0],
      })

    const getClickRow = dimensions =>
      Array.isArray(dimensions) &&
      isInXRange(dimensions[0], dygraph.xAxisRange(), chart.getAttribute("viewUpdateEvery"))
        ? chart.getClosestRow(dimensions[0])
        : -1

    const hasHoverCell = () => isHeatmap(chart) && !!chart.getAttribute("heatmapHoverCell")

    const redrawInteraction = () => {
      clearInteractionLayer(instance)

      const hoverX = chart.getAttribute("hoverX")
      const row = Array.isArray(hoverX) ? chart.getClosestRow(hoverX[0]) : -1

      if (row === -1) dygraph.setSelection()
      else crosshair(instance, row)

      const clickRow = getClickRow(chart.getAttribute("clickX"))
      if (clickRow !== -1) drawCrosshairLine(instance, clickRow, "click")
      if (row !== -1 && hasHoverCell()) drawHoverCell(instance, hoverX[0], getHoverRow(hoverX).row)
    }

    listeners = [
      chartUI.on("resize", () => dygraph.resize()),
      chart.onAttributeChange("hoverX", dimensions => {
        if (hasHoverCell()) return redrawInteraction()

        const row = Array.isArray(dimensions) ? chart.getClosestRow(dimensions[0]) : -1
        if (row === -1) return dygraph.setSelection()

        crosshair(instance, row)
      }),
      chart.onAttributeChange("clickX", dimensions => {
        if (hasHoverCell()) return redrawInteraction()

        const row = getClickRow(dimensions)

        if (row === -1) return dygraph.setSelection()

        crosshair(instance, row, "click")
      }),
      chart.onAttributeChange("enabledHover", hoverX.toggle),
      chart.onAttributeChange("enabledNavigation", navigation.toggle),
      chart.onAttributeChange("navigation", navigation.set),
      chart.onAttributeChange("overlays", overlays.toggle),
      chart.onAttributeChange("draftAnnotation", overlays.toggle),
      chart.onAttributeChange("enabledAnnotations", overlays.toggle),
      chart.onAttributeChange("highlightOpacity", overlays.toggle),
      chart.onAttributeChange("theme", (nextTheme, prevTheme) => {
        element.classList.remove(prevTheme)
        element.classList.add(nextTheme)
        updateOptions(makeThemingOptions())
      }),
      chart.onAttributeChange("colorOverrides", () => {
        if (chart.getAttribute("processing")) return

        updateOptions(makeColorOptions())
        redrawInteraction()
      }),
      chart.onAttributeChange("chartType", () => {
        if (chart.getAttribute("processing")) return

        updateOptions(makeChartTypeOptions())
      }),
      chart.onAttributeChange("heatmapBucketUnit", () => {
        if (chart.getAttribute("processing")) return

        updateOptions(makeChartTypeOptions())
      }),
      // scalable conversions move the prefix, conversable ones move the base
      chart.onAttributeChange("unitsConversionPrefix", onUnitsConversionChange),
      chart.onAttributeChange("unitsConversionBase", onUnitsConversionChange),
      chart.onAttributeChange("selectedLegendDimensions", () => {
        if (chart.getAttribute("processing")) return

        updateOptions({
          ...makeVisibilityOptions(),
          ...makeColorOptions(),
          ...makeChartTypeOptions(),
          digitsAfterDecimal:
            chart.getAttribute("unitsConversionFractionDigits")[0] < 0
              ? 0
              : chart.getAttribute("unitsConversionFractionDigits")[0],
        })
        chartUI.render()
      }),
      chart.onAttributeChange("staticValueRange", staticValueRange => {
        if (!staticValueRange) {
          updateOptions({
            valueRange: attributes.getValueRange(chart, { dygraph: true }),
          })
          return
        }

        const [min, max] = staticValueRange
        updateOptions({
          valueRange: isHeatmap(attributes.chartType)
            ? snapHeatmapRange([min, max], chart.getVisibleHeatmapIds().length)
            : attributes.getValueRange(chart, { dygraph: true }),
        })
      }),
      chart.onAttributeChange("timezone", () => updateOptions({})),
      chart.onAttributeChange("heatmapCellGap", () => updateOptions({})),
      chart.onAttributeChange("heatmapPalette", () => updateOptions({})),
      chart.onAttributeChange("heatmapMarkedCell", () => {
        updateOptions({})
        redrawInteraction()
      }),
      chart.onAttributeChange("heatmapHoverCell", redrawInteraction),
      chart.onAttributeChange("heatmapHoverColor", redrawInteraction),
      chart.onAttributeChange("heatmapColorScale", () => updateOptions({})),
      chart.onAttributeChange("heatmapKeepEmptyRows", () => {
        if (chart.getAttribute("processing")) return

        updateOptions({ ...makeDataOptions(), ...makeChartTypeOptions() })
      }),
    ].filter(Boolean)

    overlays.toggle()
    dygraph.renderGraph_(false)

    chartUI.render()
  }

  const plotterByChartType = {
    line: makeLinePlotter(chartUI),
    stacked: makeStackedAreaPlotter(chartUI),
    stackedBar: makeStackedBarPlotter(chartUI),
    multiBar: makeMultiColumnBarPlotter(chartUI),
    heatmap: makeHeatmapPlotter(chartUI),
    default: null,
  }

  let prevMin
  let prevMax

  const defaultOptions = {
    yRangePad: 15,
    strokeWidth: 0.7,
    fillAlpha: 0.2,
    fillGraph: false,
    stackedGraph: false,
    forceIncludeZero: false,
    errorBars: false,
    dataHandler: null,
    makeYAxisLabelFormatter: () => (y, granularity, opts, d) => {
      const dataMin = chart.getAttribute("min")
      const dataMax = chart.getAttribute("max")

      let [min, max] = d.axes_[0].valueRange || [null, null]
      min = min === null ? dataMin : min
      max = max === null ? dataMax : max

      if (min !== prevMin || max !== prevMax) {
        prevMin = min
        prevMax = max
        chart.trigger("yAxisChange", min, max)
      }
      const dimensionId = chart.getVisibleDimensionIds()?.[0]
      const tickStep = Math.abs(Number(granularity)) || 0
      const range = tickStep
        ? {
            min: Math.min(y, y + tickStep),
            max: Math.max(y, y + tickStep),
          }
        : {}
      const unitAttributes = chart.getUnitAttributesForValue(y, { dimensionId, ...range })

      return chart.getConvertedValueWithUnit(y, { dimensionId, unitAttributes })
    },
    makeYTicker:
      (options = {}) =>
      (a, b, pixels, opts, dygraph, vals) =>
        numericTicker(a, b, pixels, opts, dygraph, vals, options),
    highlightCircleSize: 4,
  }

  const optionsByChartType = {
    line: {
      ...defaultOptions,
      strokeWidth: 1.5,
      fillAlpha: 0.2,
      dataHandler: ReusableLineDataHandler,
    },
    stacked: {
      ...defaultOptions,
      strokeWidth: 0.1,
      fillAlpha: 0.8,
      fillGraph: false,
      stackedGraph: false,
      forceIncludeZero: true,
      dataHandler: DivergingStackedDataHandler,
    },
    area: {
      ...defaultOptions,
      fillGraph: true,
      forceIncludeZero: true,
    },
    stackedBar: {
      ...defaultOptions,
      stackedGraph: false,
      forceIncludeZero: true,
      dataHandler: DivergingStackedDataHandler,
    },
    heatmap: {
      ...defaultOptions,
      makeYAxisLabelFormatter: () => y => {
        const min = chart.getAttribute("min")
        const max = chart.getAttribute("max")

        if (min !== prevMin || max !== prevMax) {
          prevMin = min
          prevMax = max
          chart.trigger("yAxisChange", min, max)
        }
        const parsed = Number(y)
        const value = isFinite(parsed) ? parseFloat(parsed.toFixed(5)) : NaN
        return isNaN(value) ? y : value
      },
      makeYTicker:
        (options = {}) =>
        (a, b, pixels, opts, dygraph, vals) =>
          heatmapTicker(a, b, pixels, opts, dygraph, vals, options),
      highlightCircleSize: 0,
    },
    default: {
      ...defaultOptions,
    },
  }

  const makeChartTypeOptions = () => {
    const { labels } = chart.getPayload()
    const { chartType, includeZero, enabledXAxis, enabledYAxis, yAxisLabelWidth, stepPlot } =
      chart.getAttributes()

    const plotter =
      stepPlot && chartType === "line"
        ? plotterByChartType.default
        : plotterByChartType[chartType] || plotterByChartType.default

    const {
      strokeWidth,
      fillAlpha,
      fillGraph,
      stackedGraph,
      forceIncludeZero,
      makeYAxisLabelFormatter,
      errorBars,
      makeYTicker,
      highlightCircleSize,
      yRangePad,
      dataHandler,
    } = optionsByChartType[chartType] || optionsByChartType.default

    const yAxisLabelFormatter = makeYAxisLabelFormatter(labels)
    const yTicker = makeYTicker
      ? makeYTicker({
          labels: chart.getVisibleHeatmapIds?.() || chart.getVisibleDimensionIds(),
          scale: chart.getHeatmapScale?.(),
          labelOffset: getHeatmapLabelOffset(chart),
          secondsAsTime: chart.getAttribute("secondsAsTime"),
          units: chart.getVisibleDimensionIds().map(id => chart.getDimensionUnit(id)),
        })
      : null

    const { selectedLegendDimensions } = chart.getAttributes()
    const dimensionIds = chart.getPayloadDimensionIds()

    return {
      yRangePad,
      stackedGraph,
      fillGraph,
      fillAlpha,
      highlightCircleSize,
      strokeWidth,
      includeZero:
        includeZero ||
        (forceIncludeZero && dimensionIds.length > 1 && selectedLegendDimensions.length > 1),
      stackedGraphNaNFill: "none",
      plotter,
      stepPlot,
      errorBars,
      dataHandler,
      axes: {
        x: enabledXAxis
          ? {
              ticker: Dygraph.dateTicker,
              axisLabelFormatter: (date, granularity) =>
                chart.formatXAxis(
                  date,
                  resolveXAxisTimeStyle(
                    chart.getAttribute("xAxisTimeStyle"),
                    granularity < Dygraph.Granularity.MINUTELY
                  )
                ),
              axisLabelWidth: 60,
            }
          : { drawAxis: false },
        y: enabledYAxis
          ? {
              ...(yTicker && { ticker: yTicker }),
              axisLabelFormatter: yAxisLabelFormatter,
              ...(yAxisLabelWidth && { axisLabelWidth: yAxisLabelWidth }),
              pixelsPerLabel: 15,
            }
          : { drawAxis: false },
      },
      ylabel: undefined,
      yLabelWidth: 0,
    }
  }

  const makeThemingOptions = () => {
    const themeGridColor = chartUI.chart.getThemeAttribute("themeGridColor")
    return { axisLineColor: themeGridColor, gridLineColor: themeGridColor }
  }

  const makeVisibilityOptions = () => {
    const dimensionIds = chart.getPayloadDimensionIds()
    const payloadDimensions = chart.getPayload().labels
    if (!dimensionIds?.length || !payloadDimensions?.length) return { visibility: false }

    const arrayLength = payloadDimensions.length - dimensionIds.length

    const suffixLabels = Array(arrayLength > 0 ? arrayLength : 0).fill(true)
    const selectedLegendDimensions = chart.getAttribute("selectedLegendDimensions")

    const visibility = [
      ...dimensionIds.map(selectedLegendDimensions.length ? chart.isDimensionVisible : () => true),
      ...suffixLabels,
    ]

    return { visibility }
  }

  const makeDataOptions = () => {
    const { outOfLimits, getValueRange, staticValueRange, chartType } = chart.getAttributes()
    const { data, labels } = chart.getPayload()
    const dateWindow = chart.getDateWindow()
    const isEmpty = outOfLimits || data.length === 0
    const dimensionCount = chart.getPayloadDimensionIds().length
    const heatmapIds = isHeatmap(chartType) ? chart.getVisibleHeatmapIds() : null

    return {
      file: isEmpty ? [[0]] : data,
      labels: isEmpty
        ? ["X"]
        : labels.map((label, column) => (column > dimensionCount ? label : toSeriesName(label))),
      dateWindow,
      valueRange: isHeatmap(chartType)
        ? staticValueRange
          ? snapHeatmapRange(staticValueRange, heatmapIds.length)
          : getHeatmapRowsRange(heatmapIds.length)
        : staticValueRange || getValueRange(chart, { dygraph: true }),
    }
  }

  const makeSparklineOptions = () => {
    if (!chart.isSparkline()) return null

    return {
      drawGrid: false,
      drawAxis: false,
      ylabel: undefined,
      yLabelWidth: 0,
      highlightCircleSize: 3,
      fillAlpha: 1,
      strokeWidth: 0,
    }
  }

  const makeColorOptions = () => {
    const dimensionIds = chart.getPayloadDimensionIds()

    if (!dimensionIds.length) return {}
    const colors = dimensionIds.map(id => chart.selectDimensionColor(id))

    return { colors }
  }

  const unmount = () => {
    if (!dygraph) return

    if (executeLatest) executeLatest.clear()

    if (touchElement)
      touchEvents.forEach(eventType => touchElement.removeEventListener(eventType, preventTouch))
    touchElement = null

    resizeObserver()
    listeners.forEach(listener => listener())
    listeners = []
    chartUI.unmount()
    hoverX.destroy()
    navigation.destroy()
    dygraph.destroy()
    dygraph = null
    overlays.destroy()
  }

  const getDygraph = () => dygraph

  const render = () => {
    if (!dygraph) return false

    const { highlighting, panning, processing } = chart.getAttributes()
    if (highlighting || panning || processing) return false

    updateOptions({
      ...makeDataOptions(),
      ...makeVisibilityOptions(),
      ...makeColorOptions(),
      ...makeChartTypeOptions(),
      digitsAfterDecimal:
        chart.getAttribute("unitsConversionFractionDigits")[0] < 0
          ? 0
          : chart.getAttribute("unitsConversionFractionDigits")[0],
      ...makeSparklineOptions(),
    })

    chartUI.render()
    chartUI.trigger("rendered")
    return true
  }

  const getChartWidth = () => (dygraph ? dygraph.getArea().w : chartUI.getChartWidth())
  const getChartHeight = () => (dygraph ? dygraph.getArea().h : 100)

  const getXAxisRange = () => dygraph?.xAxisRange()

  const getPlotArea = () => {
    const area = dygraph?.getArea()
    return area
      ? { left: area.x, top: area.y, width: area.w, height: area.h }
      : { left: 0, top: 0, width: 0, height: 0 }
  }

  const getXCoord = timestampMs => (dygraph ? dygraph.toDomXCoord(timestampMs) : 0)

  const getYCoord = value => (dygraph ? dygraph.toDomYCoord(value) : null)

  const instance = {
    ...chartUI,
    getChartWidth,
    getChartHeight,
    mount,
    unmount,
    getDygraph,
    getXAxisRange,
    getPlotArea,
    getXCoord,
    getYCoord,
    render,
  }

  navigation = makeNavigation(instance)
  hoverX = makeHoverX(instance)
  overlays = makeOverlays(instance)

  return instance
}
