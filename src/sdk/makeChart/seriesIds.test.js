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
import Tooltip from "@/components/modern/legend/tooltip"
import { getContextScale } from "@/components/modern/table/scale"
import { useLegendRows } from "@/components/modern/legend/useLegendRows"

const start = 1697644200
const barWidth = 60

const objectMembers = Object.getOwnPropertyNames(Object.prototype)
const getLeakedMembers = () =>
  Object.getOwnPropertyNames(Object.prototype).filter(name => !objectMembers.includes(name))

const serviceIds = {
  Checkout: "constructor",
  Search: "toString",
  Billing: "__proto__",
  Inventory: "hasOwnProperty",
  Shipping: "valueOf",
}
const prototypeKeys = Object.values(serviceIds)
const seriesIds = [...prototypeKeys, "sales"]
const serviceNames = [...Object.keys(serviceIds), "Sales"]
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

const withMountedChart = async (chart, check) => {
  const element = document.createElement("div")
  element.style.width = "800px"
  element.style.height = "300px"
  document.body.appendChild(element)

  const ui = chart.getUI()
  try {
    await act(async () => ui.mount(element))
    await check(ui)
  } finally {
    ui.unmount()
    element.remove()
  }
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

describe("chart data with series IDs or labels matching Object.prototype keys", () => {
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

    prototypeKeys.forEach(id => {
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
      ...prototypeKeys.map(() => "Mi"),
      "",
    ])
  })

  it.each(prototypeKeys)("shows only the selected series with ID %j", async id => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows))

    act(() => chart.toggleDimensionId(id))

    expect(chart.getVisibleDimensionIds()).toEqual([id])
    expect(seriesIds.filter(chart.isDimensionVisible)).toEqual([id])
  })

  describe.each([
    ["a Function", makeFunctionTimeChart],
    ["a log histogram", makeLogHistogram],
  ])("rendering %s", (_, makePayload) => {
    it("keeps every service's data and color in uPlot", async () => {
      const payload = makePayload(seriesIds, rows)
      const chart = await load(payload, { chartLibrary: "uplot", designFlavour: "modern" })

      await withMountedChart(chart, ui => {
        const plot = ui.getUPlot()
        payload.view.dimensions.ids.forEach((id, index) => {
          const series = plot.series[index + 1]
          expect(series).toMatchObject({ label: id, show: true })
          expect(series.stroke(plot, index + 1)).toBe(chart.selectDimensionColor(id))
          expect(plot.data[index + 1]).toEqual(rows.map(row => row[index]))
        })
      })
    })

    it("keeps every service's data and color in Dygraph", async () => {
      const payload = makePayload(seriesIds, rows)
      const chart = await load(payload, { chartLibrary: "dygraph" })

      await withMountedChart(chart, ui => {
        const graph = ui.getDygraph()
        const labels = graph.getLabels()
        payload.view.dimensions.ids.forEach((id, index) => {
          const series = graph.getPropertiesForSeries(labels[index + 1])
          expect(series).toMatchObject({
            column: index + 1,
            visible: true,
            color: chart.selectDimensionColor(id),
          })
          rows.forEach((row, i) => expect(graph.getValue(i, series.column)).toBe(row[index]))
        })
      })
    })
  })

  it.each(["uplot", "dygraph"])("shows only the selected service in %s", async chartLibrary => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows, { names: serviceNames }), {
      chartLibrary,
    })
    act(() => chart.toggleDimensionId(serviceIds.Billing))

    await withMountedChart(chart, ui => {
      const visible =
        chartLibrary === "uplot"
          ? ui
              .getUPlot()
              .series.slice(1)
              .map(series => series.show)
          : ui.getDygraph().visibility().slice(0, seriesIds.length)
      expect(visible).toEqual(seriesIds.map(id => id === serviceIds.Billing))
    })
  })

  it("lists each service by its display name in the legend", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows, { names: serviceNames }), {
      chartLibrary: "uplot",
    })

    renderWithChart(<Line />, { chart })
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))

    const legend = screen.getAllByTestId("chartLegendDimension")
    expect(legend).toHaveLength(seriesIds.length)
    serviceNames.forEach((name, index) => expect(legend[index]).toHaveTextContent(name))
  })

  it("sorts the tooltip by value when hovering Billing", async () => {
    const chart = await load(makeFunctionTimeChart(seriesIds, rows, { names: serviceNames }))
    chart.updateAttribute("hoverX", [start * 1000, serviceIds.Billing])

    renderWithChart(<Dimensions />, { chart })

    const values = screen
      .getAllByTestId("chartPopover-dimension")
      .map(row => [
        within(row).getByTestId("chartDimensions-name").textContent,
        Number(within(row).getAllByTestId("chartDimensions-value")[0].textContent),
      ])
    expect(values).toEqual(serviceNames.map((name, index) => [name, rows[0][index]]).reverse())
  })

  it.each(["constructor", "__proto__", "default"])(
    "keeps the largest values and the hovered service in the modern tooltip for series ID %j",
    async id => {
      const ids = [id, "search", "billing", "inventory", "shipping", "sales", "support"]
      const names = [...serviceNames, "Support"]
      const chart = await load(makeFunctionTimeChart(ids, [[1, 2, 3, 4, 5, 6, 7]], { names }), {
        chartLibrary: "uplot",
        designFlavour: "modern",
      })
      chart.updateAttribute("hoverX", [start * 1000, id])

      renderWithChart(<Tooltip />, { chart })

      expect(screen.getAllByTestId("modernTooltip-name").map(el => el.textContent)).toEqual([
        "Support",
        "Sales",
        "Shipping",
        "Inventory",
        "Billing",
        "Checkout",
      ])
    }
  )

  it.each([
    ["ANOMALY_RATE", 1],
    ["ANNOTATIONS", 2],
  ])("separates the %s band from a service with the same ID", async (id, field) => {
    const payload = makeFunctionTimeChart(
      [id, "search"],
      [
        [20, 10],
        [20, 10],
      ],
      {
        names: ["Checkout", "Search"],
      }
    )
    payload.view.chart_type = "line"
    payload.result.data[0][2][field] = 1
    const chart = await load(payload, {
      chartLibrary: "uplot",
      designFlavour: "modern",
      staticValueRange: [0, 40],
      showAnnotations: true,
      showAnomalies: true,
    })

    await withMountedChart(chart, async ui => {
      const plot = ui.getUPlot()
      renderWithChart(<Tooltip />, { chart })
      const hover = async top => {
        await act(async () => {
          plot.setCursor({ left: plot.valToPos(start, "x"), top }, true)
          await new Promise(resolve => requestAnimationFrame(resolve))
        })
        return screen.getAllByTestId("modernTooltip-name").map(el => el.textContent)
      }

      expect(await hover(plot.valToPos(20, "y"))).toEqual(["Checkout", "Search"])
      expect(await hover(field === 1 ? 2 : plot.over.clientHeight - 2)).toEqual([
        "Search",
        "Checkout",
      ])
      expect(await hover(plot.valToPos(20, "y"))).toEqual(["Checkout", "Search"])
    })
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
