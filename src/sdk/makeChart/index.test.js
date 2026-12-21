import { makeTestChart } from "@jest/testUtilities"

describe("makeChart", () => {
  let chart
  let sdk

  beforeEach(() => {
    const testChart = makeTestChart()
    chart = testChart.chart
    sdk = testChart.sdk
  })

  it("creates chart with required methods", () => {
    expect(chart).toHaveProperty("getUpdateEvery")
    expect(chart).toHaveProperty("getDateWindow")
    expect(chart).toHaveProperty("startAutofetch")
    expect(chart).toHaveProperty("getUI")
    expect(chart).toHaveProperty("setUI")
    expect(chart).toHaveProperty("focus")
    expect(chart).toHaveProperty("blur")
    expect(chart).toHaveProperty("activate")
    expect(chart).toHaveProperty("deactivate")
    expect(chart).toHaveProperty("getUnits")
    expect(chart).toHaveProperty("getThemeIndex")
    expect(chart).toHaveProperty("intl")
  })

  it("setUI and getUI work together", () => {
    const mockUI = { test: true }
    chart.setUI(mockUI)
    expect(chart.getUI()).toBe(mockUI)
  })

  it("makeSubChart creates new chart with UI", () => {
    const subChart = chart.makeSubChart({ test: true })
    expect(subChart).toBeDefined()
    expect(typeof subChart.getUI).toBe("function")
    expect(typeof subChart.setUI).toBe("function")
    expect(subChart.getUI()).toBeDefined()
  })

  it("getUpdateEvery returns correct value when loaded", () => {
    chart.updateAttributes({
      loaded: true,
      updateEvery: 5,
      viewUpdateEvery: null,
    })

    const result = chart.getUpdateEvery()
    expect(result).toBe(5000)
  })

  it("getUpdateEvery returns viewUpdateEvery when available", () => {
    chart.updateAttributes({
      loaded: true,
      updateEvery: 5,
      viewUpdateEvery: 10,
    })

    const result = chart.getUpdateEvery()
    expect(result).toBe(10000)
  })

  it("getUpdateEvery returns 0 when not loaded", () => {
    chart.updateAttributes({
      loaded: false,
      updateEvery: 5,
    })

    const result = chart.getUpdateEvery()
    expect(result).toBe(0)
  })

  it("keeps live relative date window anchored between payload updates", () => {
    chart.updateAttributes({
      after: -300,
      before: 0,
      renderedAt: null,
      liveAnchor: 1000000,
    })
    sdk.getRoot().setAttribute("fetchAt", 1000500)

    expect(chart.getDateWindow()).toEqual([700000, 1000000])

    sdk.getRoot().setAttribute("fetchAt", 1001500)

    expect(chart.getDateWindow()).toEqual([700000, 1000000])
  })

  it("getThemeIndex returns correct index for theme", () => {
    chart.updateAttribute("theme", "dark")
    const result = chart.getThemeIndex()
    expect(result).toBe(1)
  })

  it("getThemeIndex returns default for unknown theme", () => {
    chart.updateAttribute("theme", "unknown")
    const result = chart.getThemeIndex()
    expect(result).toBe(0)
  })

  it("focus does not update when already focused and hovering", () => {
    chart.updateAttributes({ focused: true, hovering: true })
    const spy = jest.spyOn(chart, "updateAttributes")

    chart.focus({ type: "focus" })

    expect(spy).not.toHaveBeenCalled()
  })

  it("focus updates attributes", () => {
    chart.updateAttribute("focused", false)
    chart.updateAttribute("hovering", false)

    chart.focus({ type: "focus" })

    expect(chart.getAttribute("focused")).toBe(true)
    expect(chart.getAttribute("hovering")).toBe(true)
  })

  it("blur does not update when not focused or hovering", () => {
    chart.updateAttributes({ focused: false, hovering: false })
    const spy = jest.spyOn(chart, "updateAttributes")

    chart.blur({ type: "blur" })

    expect(spy).not.toHaveBeenCalled()
  })

  it("blur updates attributes", () => {
    chart.updateAttribute("focused", true)
    chart.updateAttribute("hovering", true)

    chart.blur({ type: "blur" })

    expect(chart.getAttribute("focused")).toBe(false)
    expect(chart.getAttribute("hovering")).toBe(false)
  })

  it("activate sets active to true", () => {
    chart.updateAttribute("active", false)

    chart.activate()

    expect(chart.getAttribute("active")).toBe(true)
  })

  it("deactivate sets active to false", () => {
    chart.updateAttribute("active", true)

    chart.deactivate()

    expect(chart.getAttribute("active")).toBe(false)
  })

  it("deactivate releases an active hover", () => {
    chart.focus()

    chart.deactivate()

    expect(chart.getAttribute("focused")).toBe(false)
    expect(chart.getAttribute("hovering")).toBe(false)
    expect(sdk.getRoot().getAttribute("hovering")).toBe(false)
  })

  it("destroy releases an active hover", () => {
    jest.useFakeTimers()
    chart.focus()

    chart.destroy()

    expect(sdk.getRoot().getAttribute("hovering")).toBe(false)
    sdk.unregister("play")
    jest.clearAllTimers()
    jest.useRealTimers()
  })

  describe("after a destroyed chart is released", () => {
    beforeEach(() => {
      jest.useFakeTimers()
      chart.destroy()
      jest.advanceTimersByTime(2000)
    })

    afterEach(() => {
      jest.clearAllTimers()
      jest.useRealTimers()
    })

    it("reads the filtered node ids without throwing", () => {
      expect(() => chart.getFilteredNodeIds()).not.toThrow()
    })

    it("reads the ui without throwing", () => {
      expect(() => chart.getUI()).not.toThrow()
    })

    it("reads the date window without throwing", () => {
      expect(() => chart.getDateWindow()).not.toThrow()
    })  })

  it("getUnits returns units from attributes", () => {
    chart.updateAttribute("units", "GB")
    const units = chart.getUnits()
    expect(units).toBe("GB")
  })

  it("keeps grouped notation while raw values remain readable", () => {
    chart.updateAttribute("units", ["raw-events"])

    expect(chart.getConvertedValue(9999999999999)).toBe("9,999,999,999,999")
  })

  it("uses exponential notation for unreadably large raw values", () => {
    chart.updateAttributes({ units: ["raw-events"], desiredUnits: ["auto"] })
    const unitAttributes = chart.getUnitAttributesForValue(6.999e99)

    expect(unitAttributes.prefix).toBe("")
    expect(chart.getConvertedValue(6.999e99, { unitAttributes })).toBe("6.999e+99")
    expect(chart.getConvertedValueWithUnit(6.999e99, { unitAttributes })).toBe("6.999e+99")
  })

  it("normalizes pre-scaled units without adding a prefix to exponential values", () => {
    chart.updateAttributes({ units: ["KiBy"], desiredUnits: ["auto"] })
    const unitAttributes = chart.getUnitAttributesForValue(6.999e99)

    expect(unitAttributes).toMatchObject({ base: "By", prefix: "" })
    expect(chart.getConvertedValueWithUnit(6.999e99, { unitAttributes })).toBe("7.167e+102 B")
  })

  it("formats seconds below one microsecond as nanoseconds", () => {
    chart.updateAttributes({
      units: ["s"],
      desiredUnits: ["auto"],
      secondsAsTime: true,
    })

    const unitAttributes = chart.getUnitAttributesForValue(25e-9)

    expect(unitAttributes.method).toBe("s-ns")
    expect(chart.getConvertedValueWithUnit(25e-9, { unitAttributes })).toBe("25 ns")
  })

  it("formats seconds below one millisecond with the micro sign", () => {
    chart.updateAttributes({
      units: ["s"],
      desiredUnits: ["auto"],
      secondsAsTime: true,
    })

    const unitAttributes = chart.getUnitAttributesForValue(5e-6)

    expect(unitAttributes.method).toBe("s-us")
    expect(chart.getUnitSign({ unitAttributes })).toBe("\u00b5s")
    expect(chart.getConvertedValueWithUnit(5e-6, { unitAttributes })).toBe("5 \u00b5s")
  })

  it("formats hour-range seconds as compact duration without a unit suffix", () => {
    chart.updateAttributes({
      units: ["s"],
      desiredUnits: ["auto"],
      secondsAsTime: true,
    })

    const unitAttributes = chart.getUnitAttributesForValue(33820.22)

    expect(unitAttributes.method).toBe("s-h:mm:ss")
    expect(chart.getUnitSign({ unitAttributes })).toBe("")
    expect(chart.getConvertedValueWithUnit(33820.22, { unitAttributes })).toBe("9h23m40s.22")
  })

  it("keeps high-precision latency values distinguishable by using a smaller scale", () => {
    chart.updateAttributes({
      units: ["s"],
      desiredUnits: ["auto"],
      secondsAsTime: true,
    })

    const min = 0.00512000001
    const max = 0.00512000009
    const unitAttributes = chart.getUnitAttributesForValue(min, { min, max })

    expect(unitAttributes.method).toBe("s-us")
    expect(unitAttributes.fractionDigits).toBe(5)
    expect(chart.getConvertedValueWithUnit(min, { unitAttributes })).toBe("5,120.00001 \u00b5s")
    expect(chart.getConvertedValueWithUnit(max, { unitAttributes })).toBe("5,120.00009 \u00b5s")
  })

  it("intl returns fallback when no translation", () => {
    const result = chart.intl("test.key", { fallback: "Default Text" })
    expect(result).toBe("Default Text")
  })

  it("intl returns pluralized key when count > 1", () => {
    const result = chart.intl("item", { count: 2, pluralize: true })
    expect(result).toBe("items")
  })

  it("intl uses translation when available", () => {
    chart.updateAttribute("en", {
      "test.key": "Translated Text",
    })
    const result = chart.intl("test.key")
    expect(result).toBe("Translated Text")
  })

  it("getDateWindow follows before changes on an absolute window", () => {
    chart.updateAttributes({ after: 1000, before: 1002, renderedAt: 0, liveAnchor: 1 })
    expect(chart.getDateWindow()).toEqual([1000000, 1002000])

    chart.updateAttributes({ before: 1003 })
    expect(chart.getDateWindow()).toEqual([1000000, 1003000])
  })

  it("matches host labels exactly", () => {
    chart.updateAttributes({
      nodesById: {
        a: { labels: { env: "production" } },
        b: { labels: { env: "prod" } },
        c: { labels: { env: "" } },
        d: {},
      },
      nodes: {},
      nodesScope: [],
      selectedNodeLabelsFilter: ["env|production"],
    })

    expect(chart.getNodeIdsForHostLabels()).toEqual(["a"])
  })

  it("waits for backoff even when the update period already elapsed", () => {
    chart.updateAttributes({
      autofetch: true,
      active: true,
      loading: false,
      loaded: true,
      updateEvery: 1,
    })
    chart.stopAutofetch()
    chart.updateAttributes({ loading: false, fetchStartedAt: Date.now() - 3000 })
    let fetches = 0
    chart.on("fetch", () => {
      fetches += 1
    })
    chart.backoff(60000)

    chart.startAutofetch()
    chart.stopAutofetch()

    expect(fetches).toBe(0)
  })

  it("aborts the in-flight first fetch when the chart is destroyed", () => {
    let signal
    const pending = sdk.makeChart({
      getChart: (_chart, options) => {
        signal = options.signal
        return new Promise(() => {})
      },
    })
    sdk.appendChild(pending)

    pending.fetch()
    expect(pending.getAttribute("loaded")).toBe(false)
    expect(signal.aborted).toBe(false)

    pending.destroy()

    expect(signal.aborted).toBe(true)
  })
})
