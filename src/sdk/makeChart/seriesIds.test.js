import { act, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import {
  makeHeatmapPayload,
  makeTestChart,
  renderHookWithChart,
  renderWithChart,
} from "@jest/testUtilities"
import { Line } from "@/components/line"
import Dimensions from "@/components/line/popover/dimensions"
import { getContextScale } from "@/components/modern/table/scale"
import { useLegendRows } from "@/components/modern/legend/useLegendRows"

const start = 1697644200
const barWidth = 60

const objectMembers = Object.getOwnPropertyNames(Object.prototype)
const getLeakedMembers = () =>
  Object.getOwnPropertyNames(Object.prototype).filter(name => !objectMembers.includes(name))

const inheritedNames = ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]
const seriesIds = [...inheritedNames, "sales"]
const rows = [
  [1, 2, 3, 4, 5, 6],
  [10, 20, 30, 40, 50, 60],
]

const makeFunctionTimeChart = (ids, values, { names = ids, labels = ids } = {}) => ({
  db: { update_every: barWidth },
  view: {
    title: "Waiting requests",
    after: start,
    before: start + values.length * barWidth,
    update_every: barWidth,
    units: "requests",
    chart_type: "stackedBar",
    dimensions: {
      grouped_by: ["dimension"],
      ids,
      names,
      units: ids.map(() => "requests"),
      priorities: ids.map((_, index) => index),
    },
  },
  result: {
    labels: ["time", ...labels],
    point: { value: 0, arp: 1, pa: 2 },
    data: values.map((row, index) => [
      (start + index * barWidth) * 1000,
      ...row.map(value => (value === null ? [null, 0, 1] : [value, 0, 0])),
    ]),
  },
})

const makeLogHistogram = (names, values) => {
  const payload = makeFunctionTimeChart(
    names.map((_, index) => `value-${index}`),
    values,
    { names, labels: names }
  )
  delete payload.view.dimensions.priorities
  payload.view.min = 0
  payload.view.max = 60
  payload.db.dimensions = payload.view.dimensions

  return payload
}

const makeMetric = (ids, values, chartType) => {
  const payload = makeHeatmapPayload(ids, values, { timestamp: start * 1000 })
  payload.view.chart_type = chartType
  return payload
}

const load = async (payload, attributes = {}) => {
  const { chart } = makeTestChart({
    attributes: {
      groupBy: ["dimension"],
      after: start,
      before: start + rows.length * barWidth,
      ...attributes,
    },
  })

  await act(async () => {
    chart.doneFetch(payload)
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  return chart
}

const draw = async chart => {
  const element = document.createElement("div")
  Object.defineProperties(element, {
    clientWidth: { value: 800 },
    clientHeight: { value: 300 },
  })
  element.style.width = "800px"
  element.style.height = "300px"
  document.body.appendChild(element)

  await act(async () => {
    chart.getUI().mount(element)
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  const colors = [...element.querySelectorAll("canvas")].flatMap(canvas =>
    canvas
      .getContext("2d")
      .__getEvents()
      .filter(({ type }) => type === "fillStyle")
      .map(({ props }) => String(props.value).toLowerCase())
  )

  chart.getUI().unmount()
  element.remove()

  return new Set(colors)
}

describe("chart type of a payload", () => {
  it.each([[["WEB_01", "WEB_02"]], [["sales_2024", "sales_2025"]], [["app_1.5", "app_+Inf"]]])(
    "keeps the stacked bars of a Function for %j",
    async ids => {
      const chart = await load(
        makeFunctionTimeChart(ids, [
          [1, 2],
          [null, 4],
        ])
      )

      expect(chart.getAttribute("chartType")).toBe("stackedBar")
      expect(ids.map(id => chart.getDimensionName(id))).toEqual(ids)
    }
  )

  it("keeps the stacked bars of a log histogram", async () => {
    const payload = makeLogHistogram(["WEB_01", "WEB_02"], [[1, 2]])
    payload.view.dimensions.ids = ["host_1", "host_2"]
    const chart = await load(payload)

    expect(chart.getAttribute("chartType")).toBe("stackedBar")
    expect(chart.getDimensionName("host_1")).toBe("WEB_01")
  })

  it.each(["line", "area", "stacked", "heatmap"])(
    "draws a metric with buckets as a heatmap when its type is %s",
    async chartType => {
      const ids = ["latency_0.1", "latency_0.5", "latency_+Inf"]
      const chart = await load(makeMetric(ids, [[1, 2, 3]], chartType))

      expect(chart.getAttribute("chartType")).toBe("heatmap")
      expect(chart.getVisibleHeatmapIds()).toEqual(ids)
    }
  )
})

describe("series named like members of Object.prototype", () => {
  afterEach(() => getLeakedMembers().forEach(name => delete Object.prototype[name]))

  it("keeps every value with its series", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows))

    expect(chart.getAttribute("error")).toBeNull()
    expect(chart.getDimensionIds()).toEqual(seriesIds)
    expect(seriesIds.map(id => chart.getDimensionName(id))).toEqual(seriesIds)
    expect(seriesIds.map(id => chart.getDimensionValue(id, 0))).toEqual(rows[0])
    expect(seriesIds.map(id => chart.getDimensionValue(id, 1))).toEqual(rows[1])
  })

  it("does not change the objects of other charts", async () => {
    const payload = makeFunctionTimeChart(["__proto__,leaked", "sales,leaked"], [[1, 2]])
    payload.view.dimensions.grouped_by = ["dimension", "node"]
    await load(payload)
    await load(makeFunctionTimeChart(seriesIds, rows))

    expect(getLeakedMembers()).toEqual([])
  })

  it("finds nothing for such a name when the payload does not have it", async () => {
    const chart = await load(makeFunctionTimeChart(["sales"], [[1], [2]]))

    inheritedNames.forEach(id => {
      expect(chart.getDimensionIndex(id)).toBeUndefined()
      expect(chart.getDimensionValue(id, 0)).toBeNull()
    })
  })

  it("gives every series its own color", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows))
    const colors = seriesIds.map(id => chart.selectDimensionColor(id))

    expect(colors).toEqual(colors.map(() => expect.stringMatching(/^#[0-9A-F]{6}$/i)))
    expect(new Set(colors).size).toBe(seriesIds.length)
  })

  it("uses the colors that the host sets by series, and only those", async () => {
    const colors = Object.fromEntries([
      ["sales", "#123456"],
      ["__proto__", "#654321"],
    ])
    const chart = await load(makeFunctionTimeChart(seriesIds, rows), { colors })
    const selected = seriesIds.map(id => chart.selectDimensionColor(id))

    expect(chart.selectDimensionColor("sales")).toBe("#123456")
    expect(chart.selectDimensionColor("__proto__")).toBe("#654321")
    expect(selected).toEqual(selected.map(() => expect.stringMatching(/^#[0-9A-F]{6}$/i)))
    expect(new Set(selected).size).toBe(seriesIds.length)
  })

  it("converts units with the range of each series", async () => {
    const payload = makeFunctionTimeChart(
      seriesIds,
      rows.map(row => row.map((value, index) => (index === 5 ? value : value * 1024 * 1024)))
    )
    payload.view.units = "By"
    payload.view.dimensions.units = seriesIds.map(() => "By")
    const chart = await load(payload)

    expect(seriesIds.map(id => chart.getUnitAttributes(id).prefix)).toEqual([
      ...inheritedNames.map(() => "Mi"),
      "",
    ])
  })

  it.each(inheritedNames)("shows only %s when it is selected", async id => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows))

    act(() => chart.toggleDimensionId(id))

    expect(chart.getVisibleDimensionIds()).toEqual([id])
    expect(seriesIds.filter(chart.isDimensionVisible)).toEqual([id])
  })

  it.each([
    ["dygraph", "a Function", makeFunctionTimeChart(seriesIds, rows)],
    ["dygraph", "a log histogram", makeLogHistogram(seriesIds, rows)],
    ["uplot", "a Function", makeFunctionTimeChart(seriesIds, rows)],
    ["uplot", "a log histogram", makeLogHistogram(seriesIds, rows)],
  ])("draws every series with %s from %s", async (chartLibrary, _, payload) => {
    const chart = await load(payload, { chartLibrary })
    const drawn = await draw(chart)

    payload.view.dimensions.ids.forEach(id => {
      expect(drawn).toContain(chart.selectDimensionColor(id).toLowerCase())
    })
  })

  it("draws only the selected series", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows), { chartLibrary: "dygraph" })
    act(() => chart.toggleDimensionId("__proto__"))
    const drawn = await draw(chart)

    seriesIds.forEach(id => {
      const color = chart.selectDimensionColor(id).toLowerCase()
      expect([id, drawn.has(color)]).toEqual([id, id === "__proto__"])
    })
  })

  it("lists every series in the legend", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows), { chartLibrary: "uplot" })

    renderWithChart(<Line />, { chart })
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))

    const legend = screen.getAllByTestId("chartLegendDimension")
    expect(legend).toHaveLength(seriesIds.length)
    seriesIds.forEach((id, index) => expect(legend[index]).toHaveTextContent(id))
  })

  it("shows every series with its value in the tooltip", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows))
    chart.updateAttribute("hoverX", [start * 1000, "sales"])

    renderWithChart(<Dimensions />, { chart })

    const values = screen
      .getAllByTestId("chartPopover-dimension")
      .map(row => [
        within(row).getByTestId("chartDimensions-name").textContent,
        Number(within(row).getAllByTestId("chartDimensions-value")[0].textContent),
      ])
    expect(new Map(values)).toEqual(new Map(seriesIds.map((id, index) => [id, rows[0][index]])))
  })

  it("keeps the statistics of each series in the modern legend", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows), { designFlavour: "modern" })
    const { result } = renderHookWithChart(() => useLegendRows({ withStats: true }), { chart })

    expect(Object.keys(result.current.stats)).toEqual(seriesIds)
    expect(seriesIds.map(id => result.current.stats[id].max)).toEqual(rows[1])
    expect(result.current.rows.map(({ value }) => value)).toEqual(rows[1])
  })

  it("scales the table column of each series", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows), {
      tableColumns: ["dimension"],
    })
    const [rowGroups, contextGroups] = chart.getTableMatrix()

    expect(Object.values(rowGroups)).toEqual([seriesIds])
    expect(Object.keys(contextGroups)).toEqual(seriesIds)

    const columns = Object.fromEntries(seriesIds.map(id => [id, [id]]))
    const tableRows = [{ ids: seriesIds, contextGroups: { sessions: columns } }]
    const scale = getContextScale(chart, tableRows, "sessions")
    expect(seriesIds.map(id => scale.columns[id])).toEqual(rows[1])
  })
})
