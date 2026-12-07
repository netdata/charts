import { useCallback, useLayoutEffect, useContext, useMemo, useReducer, useState } from "react"
import { scaleLinear } from "d3-scale"
import { unregister } from "@/helpers/makeListeners"
import { enums, parts, check, colors } from "@/helpers/annotations"
import { calculatePercentile } from "@/helpers/statistics"
import chartTitleByContextMap from "../helpers/chartTitleByContextMap"
import context from "./context"

export const useChart = () => useContext(context)

const dispatch = s => s + 1

export const useForceUpdate = () => {
  const [, forceUpdate] = useReducer(dispatch, 0)
  return forceUpdate
}

export const useImmediateListener = (func, deps) => {
  const off = useMemo(func, deps)
  useLayoutEffect(() => off, [off])
}

export const useAttributeValue = (name, defaultValue) => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.onAttributeChange(name, forceUpdate), [chart])

  return chart.getAttribute(name, defaultValue)
}

export const useFilteredNodeIds = () => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => {
    chart.onAttributeChange("selectedNodeLabelsFilter", forceUpdate)
    chart.onAttributeChange("selectedNodes", forceUpdate)
  }, [chart])

  return chart.getFilteredNodeIds()
}

export const useInitialLoading = () => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.onAttributeChange("loaded", forceUpdate), [chart])

  return !chart.getAttribute("loaded")
}

export const useLoadingColor = (defaultColor = "themeNeutralBackground") => {
  const chart = useChart()
  const [color, setColor] = useState(defaultColor)
  const theme = useAttributeValue("theme")
  const fetchStartedAt = useAttributeValue("fetchStartedAt")
  const loading = useAttributeValue("loading")

  useLayoutEffect(() => {
    if (!loading) {
      setColor(defaultColor)
      return
    }

    const getColor = scaleLinear()
      .domain([0, 1000, 2000, 3000, 100000])
      .range([
        chart.getThemeAttribute(defaultColor),
        chart.getThemeAttribute(defaultColor),
        chart.getThemeAttribute("themeLoadingStart"),
        chart.getThemeAttribute("themeNetdata"),
        chart.getThemeAttribute("themeNetdata"),
      ])

    const id = setInterval(() => {
      setColor(getColor(Date.now() - fetchStartedAt))
    }, 500)

    return () => clearInterval(id)
  }, [loading, fetchStartedAt, chart, theme, defaultColor])

  return color
}

export const useColor = name => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.onAttributeChange("theme", forceUpdate), [chart])

  return chart.getThemeAttribute(name)
}

export const useIsFetching = () => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.onAttributeChange("loading", forceUpdate), [chart])

  return chart.getAttribute("loading")
}

export const useEmpty = () => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.on("finishFetch", forceUpdate), [chart])

  const { data } = chart.getPayload()

  return data.length === 0
}

export const useAttribute = name => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  const getValue = () => chart.getAttribute(name)

  useImmediateListener(() => chart.onAttributeChange(name, forceUpdate), [chart])

  const updateValue = useCallback(
    nextValue =>
      chart.updateAttribute(
        name,
        typeof nextValue === "function" ? nextValue(getValue()) : nextValue
      ),
    [chart]
  )

  return [getValue(), updateValue]
}

export const useTitle = () => {
  const title = useAttributeValue("title")
  const contextScope = useAttributeValue("contextScope")

  if (title) return title

  const titleByContext = contextScope.length === 1 && chartTitleByContextMap[contextScope[0]]
  if (titleByContext) return titleByContext

  return title
}

export const useName = () => {
  const name = useAttributeValue("name")
  const contextScope = useAttributeValue("contextScope")

  return name || (contextScope && contextScope.length ? contextScope.join(", ") : "")
}

export const useVisibleDimensionId = id => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(
    () =>
      unregister(
        chart.onAttributeChange("selectedDimensions", forceUpdate),
        chart.on("visibleDimensionsChanged", forceUpdate)
      ),
    [chart]
  )

  return chart.isDimensionVisible(id)
}

export const usePayload = () => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.on("payloadChanged", forceUpdate), [chart])

  return chart.getPayload()
}

export const useChartError = () => {
  const [error, setError] = useState(null)
  const chart = useChart()
  const forceUpdate = useForceUpdate()

  useImmediateListener(() => {
    const handleFetch = errorMessage => {
      setError(errorMessage)
      forceUpdate()
    }

    return chart
      .on("successFetch", () => handleFetch(chart.getAttribute("error")))
      .on("failFetch", () => handleFetch(chart.getAttribute("error")))
  }, [chart])

  return error
}

export const useFormatTime = value => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.onAttributeChange("timezone", forceUpdate), [chart])

  return useMemo(() => chart.formatTime(value), [value, chart.getAttribute("timezone")])
}

export const useFormatDate = value => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.onAttributeChange("timezone", forceUpdate), [chart])

  return useMemo(() => chart.formatDate(value), [value, chart.getAttribute("timezone")])
}

export const useOnResize = uiName => {
  const chart = useChart()

  const [invalidated, invalidate] = useState(1)
  const forceUpdate = useForceUpdate()

  useImmediateListener(() => {
    let timer
    return unregister(
      chart.on("mountChartUI", () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          invalidate(prev => prev + 1)
          forceUpdate()
        }, 300)
      }),
      chart.getUI(uiName).on("rendered", forceUpdate).on("resize", forceUpdate),
      () => clearTimeout(timer)
    )
  }, [uiName, chart, invalidated])

  return {
    width: chart.getUI(uiName).getChartWidth(),
    height: chart.getUI(uiName).getChartHeight(),
    parentWidth: chart.getAttribute("containerWidth"),
  }
}

export const useDimensionIds = () => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => chart.on("dimensionChanged", forceUpdate), [chart])

  return chart.getDimensionIds()
}

export const useVisibleDimensionIds = () => {
  const chart = useChart()
  const forceUpdate = useForceUpdate()

  useImmediateListener(
    () =>
      unregister(
        chart.on("dimensionChanged", forceUpdate),
        chart.on("visibleDimensionsChanged", forceUpdate)
      ),
    [chart]
  )

  return chart.getVisibleDimensionIds()
}

export const useUnitSign = ({ key = "units", ...options } = {}) => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => {
    const offListeners = [
      chart.onAttributeChange(`${key}ConversionPrefix`, forceUpdate),
      chart.onAttributeChange(`${key}ConversionBase`, forceUpdate),
      chart.onAttributeChange(`${key}ByContext`, forceUpdate),
      chart.onAttributeChange(`${key}ByDimension`, forceUpdate),
    ]

    return () => offListeners.forEach(off => off())
  }, [chart, key])

  return chart.getUnitSign({ key, ...options })
}

export const useUnits = (key = "units") => {
  const chart = useChart()

  const forceUpdate = useForceUpdate()

  useImmediateListener(() => {
    const offListeners = [
      chart.onAttributeChange(`${key}ConversionPrefix`, forceUpdate),
      chart.onAttributeChange(`${key}ConversionBase`, forceUpdate),
    ]

    return () => offListeners.forEach(off => off())
  }, [chart, key])

  return chart.getUnits(key)
}

const formatPercentage = (value, { fractionDigits }) =>
  value === 0
    ? "-"
    : (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(fractionDigits || 2)

const formatPercentageWithSymbol = (value, { fractionDigits }) => {
  if (value == null || value === 0) return "-"
  return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(fractionDigits || 1) + "%"
}

const formatInteger = value => Math.round(value).toString()

const formatAnomalyParts = value =>
  parts.reduce((h, a) => (check(value, enums[a]) ? { ...h, [a]: colors[a] } : h), {})

const formatByType = {
  arp: formatPercentage,
  percent: formatPercentage,
  cv: formatPercentageWithSymbol,
  count: formatInteger,
  points: formatInteger,
  dimensions: formatInteger,
  pa: formatAnomalyParts,
}

export const convert = (
  chart,
  value,
  { valueKey, fractionDigits, dimensionId, unitsKey = "units", scaleByValue, unitAttributes } = {}
) => {
  if (value === null || value === "-") return "-"

  const formatter = formatByType[valueKey]
  if (formatter) {
    return formatter(value, { fractionDigits, dimensionId, unitsKey })
  }

  const attrs =
    unitAttributes ||
    (scaleByValue && typeof value !== "undefined"
      ? chart.getUnitAttributesForValue(value, { dimensionId, key: unitsKey })
      : undefined)

  return chart.getConvertedValue(value, {
    fractionDigits,
    key: unitsKey,
    dimensionId,
    unitAttributes: attrs,
  })
}

export const useValueUnitAttributes = (
  value,
  { valueKey, dimensionId, unitsKey = "units", scaleByValue } = {}
) => {
  const chart = useChart()
  const units = useAttributeValue(unitsKey)
  const desiredUnits = useAttributeValue("desiredUnits")
  const secondsAsTime = useAttributeValue("secondsAsTime")
  const temperature = useAttributeValue("temperature")
  const viewDimensions = useAttributeValue("viewDimensions")

  return useMemo(() => {
    if (!scaleByValue || value === null || value === "-" || typeof value === "undefined") {
      return undefined
    }

    if (formatByType[valueKey]) return undefined

    return chart.getUnitAttributesForValue(value, { dimensionId, key: unitsKey })
  }, [
    chart,
    value,
    valueKey,
    dimensionId,
    unitsKey,
    scaleByValue,
    units,
    desiredUnits,
    secondsAsTime,
    temperature,
    viewDimensions,
  ])
}

export const useConverted = (
  value,
  { valueKey, fractionDigits, dimensionId, unitsKey = "units", scaleByValue, unitAttributes } = {}
) => {
  const chart = useChart()
  const unitsConversionPrefix = useAttributeValue(`${unitsKey}ConversionPrefix`)
  const unitsConversionBase = useAttributeValue(`${unitsKey}ConversionBase`)
  const unitsByContext = useAttributeValue(`${unitsKey}ByContext`)
  const unitsByDimension = useAttributeValue(`${unitsKey}ByDimension`)
  const derivedUnitAttributes = useValueUnitAttributes(unitAttributes ? undefined : value, {
    valueKey,
    dimensionId,
    unitsKey,
    scaleByValue,
  })
  const attrs = unitAttributes || derivedUnitAttributes

  return useMemo(
    () =>
      convert(chart, value, {
        valueKey,
        fractionDigits,
        dimensionId,
        unitsKey,
        scaleByValue,
        unitAttributes: attrs,
      }),
    [
      chart,
      value,
      valueKey,
      fractionDigits,
      dimensionId,
      unitsKey,
      unitsConversionPrefix,
      unitsConversionBase,
      unitsByContext,
      unitsByDimension,
      scaleByValue,
      attrs,
    ]
  )
}

export const useValueWithUnit = (
  value,
  { valueKey, fractionDigits, dimensionId, unitsKey = "units", scaleByValue } = {}
) => {
  const unitAttributes = useValueUnitAttributes(value, {
    valueKey,
    dimensionId,
    unitsKey,
    scaleByValue,
  })
  const convertedValue = useConverted(value, {
    valueKey,
    fractionDigits,
    dimensionId,
    unitsKey,
    scaleByValue,
    unitAttributes,
  })
  const convertedUnit = useUnitSign({ key: unitsKey, dimensionId, unitAttributes })

  return { convertedValue, convertedUnit, unitAttributes }
}

export const useLatestRowValue = (options = {}) => {
  const chart = useChart()

  const [value, setState] = useState(null)

  useLayoutEffect(() => {
    const getValue = () => {
      const hover = chart.getAttribute("hoverX")
      const { all } = chart.getPayload()

      if (all.length === 0) return ""

      let index = hover ? chart.getClosestRow(hover[0]) : -1
      index = index === -1 ? all.length - 1 : index

      const dimensionIds = chart.getVisibleDimensionIds()

      return dimensionIds.map(id => ({
        label: id,
        value: chart.getDimensionValue(id, index, options),
        color: chart.selectDimensionColor(id),
      }))
    }

    return unregister(
      chart.onAttributeChange("hoverX", () => setState(getValue())),
      chart.onAttributeChange("colorOverrides", () => setState(getValue())),
      chart.on("dimensionChanged", () => setState(getValue())),
      chart.on("successFetch", () => setState(getValue()))
    )
  }, [chart])

  return value
}

const calculateStats = (chart, id, period, options = {}) => {
  const { data } = chart.getPayload()
  if (!data?.length) return null

  options.abs = typeof options.abs === "boolean" ? options.abs : chart.getAttribute("abs")

  let filteredData = data

  if (period === "highlight") {
    const { highlight } = chart.getAttribute("overlays")
    if (!highlight?.range) return null

    const [start, end] = highlight.range
    filteredData = data.filter(row => {
      const timestamp = row[0] / 1000
      return timestamp >= start && timestamp <= end
    })
  }

  if (!filteredData.length) return null

  id = chart.isDimensionVisible(id) ? id : chart.getVisibleDimensionIds()[0]

  if (!id) return null

  const dimensionIndex = chart.getDimensionIndex(id)
  if (dimensionIndex === -1) return null

  const values = []
  for (let i = 0; i < filteredData.length; i++) {
    const value = chart.getRowDimensionValue(id, filteredData[i], options)
    if (value !== null && !isNaN(value) && isFinite(value)) {
      values.push(value)
    }
  }

  if (!values.length) return null

  switch (options.valueKey) {
    case "min":
      return Math.min(...values)
    case "max":
      return Math.max(...values)
    case "avg":
      return values.reduce((a, b) => a + b, 0) / values.length
    case "value":
      return values[values.length - 1]
    case "arp":
      return 0
    case "median": {
      const sorted = [...values].sort((a, b) => a - b)
      const mid = Math.floor(sorted.length / 2)
      return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    }
    case "stddev": {
      const avg = values.reduce((a, b) => a + b, 0) / values.length
      const variance = values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length
      return Math.sqrt(variance)
    }
    case "cv": {
      const avg = values.reduce((a, b) => a + b, 0) / values.length
      const variance = values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length
      const stddev = Math.sqrt(variance)
      return avg ? (stddev / Math.abs(avg)) * 100 : null
    }
    case "count":
      return values.length
    case "volume":
      return values.reduce((sum, val) => sum + Math.abs(val), 0)
    case "range":
      return Math.max(...values) - Math.min(...values)
    case "p25":
      return calculatePercentile(values, 25)
    case "p75":
      return calculatePercentile(values, 75)
    case "p95":
      return calculatePercentile(values, 95)
    default:
      return null
  }
}

export const getValueByPeriod = {
  latest: ({ chart, id, ...options }) => {
    options.abs = typeof options.abs === "boolean" ? options.abs : chart.getAttribute("abs")
    const hover = chart.getAttribute("hoverX")
    const { all } = chart.getPayload()

    if (!all.length) return null

    let index = hover ? chart.getClosestRow(hover[0]) : -1
    index = index === -1 ? all.length - 1 : index

    id = chart.isDimensionVisible(id) ? id : chart.getVisibleDimensionIds()[0]

    if (!id) return null

    const dimValue = chart.getDimensionValue(id, index, options)

    return dimValue
  },
  window: ({ chart, id, ...options }) => calculateStats(chart, id, "window", options),
  highlight: ({ chart, id, ...options }) => calculateStats(chart, id, "highlight", options),
}

export const useValue = (
  id,
  period = "latest",
  { valueKey = "value", abs, unitsKey = "units", allowNull } = {}
) => {
  const chart = useChart()
  const [value, setState] = useState(null)

  useLayoutEffect(() => {
    const getValue = () =>
      (getValueByPeriod[period] || getValueByPeriod.latest)({
        chart,
        id,
        valueKey,
        abs,
        allowNull,
      })

    setState(getValue())

    return unregister(
      chart.onAttributeChange("hoverX", () => setState(getValue())),
      chart.on("dimensionChanged", () => setState(getValue())),
      chart.onAttributeChange(`${unitsKey}ConversionPrefix`, () => setState(getValue())),
      chart.onAttributeChange(`${unitsKey}ConversionBase`, () => setState(getValue())),
      chart.on("successFetch", () => setState(getValue()))
    )
  }, [chart, id, valueKey, period, unitsKey, abs, allowNull])

  return value
}

export const useLatestValue = (id, options = {}) => useValue(id, "latest", options)

export const useDisplayValue = (id, period = "latest", options = {}) =>
  useValue(id, period, { ...options, abs: false })

export const useLatestDisplayValue = (id, options = {}) => useDisplayValue(id, "latest", options)

export const useConvertedValue = (id, period = "latest", options = {}) => {
  const value = useValue(id, period, options)

  return useConverted(value, { ...options, dimensionId: id })
}

export const useDisplayConvertedValue = (id, period = "latest", options = {}) => {
  const value = useDisplayValue(id, period, options)

  return useConverted(value, { ...options, dimensionId: id })
}

export const useLatestConvertedValue = (id, options = {}) =>
  useConvertedValue(id, "latest", { allowNull: true, dimensionId: id, ...options })

export const useLatestDisplayConvertedValue = (id, options = {}) =>
  useDisplayConvertedValue(id, "latest", { allowNull: true, dimensionId: id, ...options })

export const useLatestDisplayValueWithUnit = (id, options = {}) => {
  const value = useLatestDisplayValue(id, { allowNull: true, ...options })
  const converted = useValueWithUnit(value, {
    ...options,
    dimensionId: id,
    scaleByValue: true,
  })

  return { value, ...converted }
}

export const useIsMinimal = () => useAttributeValue("designFlavour") === "minimal"

export const useIsModern = () => useAttributeValue("designFlavour") === "modern"

export const useDrawerAction = () => {
  const action = useAttributeValue("drawer.action", "overview")
  const isModern = useIsModern()

  return !isModern && action === "overview" ? "compare" : action
}

export const useChartUI = (uiName = "default") => {
  const chart = useChart()
  useAttributeValue("chartLibrary")
  return chart.getUI(uiName)
}

export const usePlotArea = (uiName = "default") => {
  const chart = useChart()
  const ui = useChartUI(uiName)
  const forceUpdate = useForceUpdate()

  useImmediateListener(() => {
    let timer
    return unregister(
      chart.on("mountChartUI", () => {
        clearTimeout(timer)
        timer = setTimeout(forceUpdate, 300)
      }),
      ui?.on("rendered", forceUpdate).on("resize", forceUpdate),
      () => clearTimeout(timer)
    )
  }, [chart, ui])

  const area = ui?.getPlotArea?.()

  return {
    left: area?.left ?? 0,
    top: area?.top ?? 0,
    width: area?.width ?? 0,
  }
}
