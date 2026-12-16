import { act, fireEvent, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import { DefaultTheme } from "@netdata/netdata-ui/dist/theme"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import { Line } from "@/components/line"
import Popover from "@/components/line/popover"
import { formatReadout } from "@/components/modern/format"
import systemLoadLine from "../../../../fixtures/systemLoadLine"
import { resolveLegendMode } from "./mode"
import { getWindowStats } from "./useLegendRows"
import { directColumnWidth, labelContentWidth, layoutLabels } from "./directLabels"
import { minNameWidth, nextSort, showStatColumns } from "./legendTable"
import { pickShown } from "./tooltip"
import LegendLine from "./legendLine"

const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const waitForFrame = () => new Promise(resolve => window.requestAnimationFrame(() => resolve()))

const manyPayload = count =>
  makePayload({
    context: "test.many",
    title: "Many",
    unit: "percentage",
    dimensions: Array.from({ length: count }, (_, index) => ({
      id: `dim${index}`,
      values: makeWave({ center: 10 + index * 5, amplitude: 2, phase: index }),
    })),
  })

const loadChart = async (attributes = {}, payload = systemLoadLine[0]) => {
  const { chart, sdk } = makeTestChart({ attributes })
  await act(async () => {
    chart.doneFetch(payload)
    await tick()
  })
  return { chart, sdk }
}

const renderLine = async (attributes, payload) => {
  const { chart } = await loadChart(attributes, payload)
  const result = renderWithChart(<Line />, { chart })
  await act(tick)
  return { ...result, chart }
}

describe("resolveLegendMode", () => {
  it("follows pickLegend by width and count", () => {
    expect(resolveLegendMode({ width: 300, count: 3 })).toBe("hidden")
    expect(resolveLegendMode({ width: 640, count: 3 })).toBe("direct")
    expect(resolveLegendMode({ width: 640, count: 5 })).toBe("below")
    expect(resolveLegendMode({ width: 1000, count: 3 })).toBe("table")
  })

  it("honours a forced layout and ignores unknown values", () => {
    expect(resolveLegendMode({ width: 300, count: 3, legendLayout: "table" })).toBe("table")
    expect(resolveLegendMode({ width: 640, count: 5, legendLayout: "nope" })).toBe("below")
  })

  it("hides the legend when the legend attribute is off or on sparklines", () => {
    expect(resolveLegendMode({ width: 1000, count: 3, legend: false })).toBe("hidden")
    expect(resolveLegendMode({ width: 1000, count: 3, sparkline: true })).toBe("hidden")
  })

  it("falls back to the one-line legend where direct labels cannot be placed", () => {
    expect(resolveLegendMode({ width: 640, count: 3, chartType: "stacked" })).toBe("below")
    expect(resolveLegendMode({ width: 640, count: 3, canPlaceDirect: false })).toBe("below")
    expect(resolveLegendMode({ width: 1000, count: 3, heatmap: true })).toBe("below")
  })

  it("has no one-line legend without a footer", () => {
    expect(resolveLegendMode({ width: 640, count: 5, hasFooter: false })).toBe("hidden")
  })
})

describe("legend helpers", () => {
  it("cycles each sortable column between its two directions", () => {
    expect(nextSort("name", "default")).toBe("nameAsc")
    expect(nextSort("name", "nameAsc")).toBe("nameDesc")
    expect(nextSort("value", "valueDesc")).toBe("valueAsc")
    expect(nextSort("anomaly", "valueAsc")).toBe("anomalyDesc")
  })

  it("drops mean and max only while names would get less than the minimum width", () => {
    const statsWidth = 120
    expect(showStatColumns({ shown: true, nameWidth: 0, statsWidth })).toBe(true)
    expect(showStatColumns({ shown: true, nameWidth: minNameWidth, statsWidth })).toBe(true)
    expect(showStatColumns({ shown: true, nameWidth: minNameWidth - 1, statsWidth })).toBe(false)
    expect(showStatColumns({ shown: false, nameWidth: minNameWidth + 50, statsWidth })).toBe(false)
    expect(
      showStatColumns({ shown: false, nameWidth: minNameWidth + statsWidth, statsWidth })
    ).toBe(true)
  })

  it("sizes a direct label to its full content, never below the base column", () => {
    expect(labelContentWidth({ padding: 8, gap: 6, widths: [10, 20, 30, 40] })).toBe(
      directColumnWidth
    )
    expect(labelContentWidth({ padding: 8, gap: 6, widths: [10, 120.2, 30, 40] })).toBe(227)
  })

  it("keeps direct labels apart and inside the plot", () => {
    const placed = layoutLabels(
      [
        { id: "a", y: 50 },
        { id: "b", y: 52 },
        { id: "c", y: 99 },
      ],
      100
    )

    expect(placed.map(label => label.id)).toEqual(["a", "b", "c"])
    expect(placed[1].top - placed[0].top).toBeGreaterThanOrEqual(16)
    expect(placed[2].top + 16).toBeLessThanOrEqual(100)
  })

  it("keeps the hovered row visible past the cut", () => {
    const rows = Array.from({ length: 9 }, (_, index) => ({ id: `r${index}` }))

    expect(pickShown(rows, "r2").map(row => row.id)).toEqual(["r0", "r1", "r2", "r3", "r4", "r5"])
    expect(pickShown(rows, "r8").map(row => row.id)).toEqual(["r0", "r1", "r2", "r3", "r4", "r8"])
  })

  it("reads window mean and max from the query stats", async () => {
    const payload = manyPayload(2)
    const { chart } = await loadChart({}, payload)
    const stats = getWindowStats(chart)
    const [first] = payload.summary.dimensions

    expect(stats.dim0.mean).toBeCloseTo(first.sts.avg)
    expect(stats.dim0.max).toBeCloseTo(first.sts.max)
  })
})

describe("modern line legend", () => {
  it("leaves the default flavour without any modern element", async () => {
    await renderLine({ designFlavour: "default" })

    expect(screen.queryByTestId("modernBody")).not.toBeInTheDocument()
    expect(screen.queryByTestId("modernFooter-actions")).not.toBeInTheDocument()
    expect(screen.getAllByTestId("chartLegend").length).toBeGreaterThan(0)
    expect(screen.getByTestId("chartDimensionSort")).toBeInTheDocument()
    expect(screen.getByTestId("chartExpander")).toHaveTextContent("Expand - Compare Periods")
  })

  it("leaves the minimal flavour without any modern element", async () => {
    await renderLine({ designFlavour: "minimal" })

    expect(screen.queryByTestId("modernBody")).not.toBeInTheDocument()
    expect(screen.queryByTestId("modernLegend-line")).not.toBeInTheDocument()
    expect(screen.queryByTestId("chartDimensionSort")).not.toBeInTheDocument()
  })

  it("renders the side table with every dimension and the window stats", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "table" })

    expect(chart.getAttribute("legendMode")).toBe("table")
    const table = screen.getByTestId("modernLegend-table")
    expect(within(table).getAllByTestId("modernLegend-row")).toHaveLength(3)
    expect(within(table).getByText("Last")).toBeInTheDocument()
    expect(within(table).getByText("Mean")).toBeInTheDocument()
    expect(within(table).getByText("Max")).toBeInTheDocument()
    expect(within(table).getByText("Anomaly")).toHaveAttribute("title", "Anomaly rate")
    expect(screen.queryByTestId("chartLegendDimension")).not.toBeInTheDocument()
  })

  it("keeps duplicate names distinguishable at the start of narrow legend cells", async () => {
    const alias = "Equipment in the east rack"
    const ids = ["port-0001", "port-0002", "backup-0001"]
    const payload = makePayload({
      context: "test.ports",
      title: "Traffic",
      unit: "bits/s",
      dimensions: ids.map(id => ({ id, values: makeWave({ center: 4, amplitude: 2 }) })),
    })
    payload.view.dimensions.grouped_by = ["label:port"]
    payload.view.dimensions.labels = { alias: ids.map(() => [alias]) }
    const { chart } = await renderLine(
      { designFlavour: "modern", legendLayout: "table", groupByLabelDisplay: { port: ["alias"] } },
      payload
    )
    const cells = ids.map(id => screen.getByTitle(`${alias} (${id})`))
    expect(new Set(cells.map(cell => cell.textContent.slice(0, 10))).size).toBe(3)
    for (const cell of cells) expect(cell).toHaveTextContent(alias)
    fireEvent.click(cells[1])
    expect(chart.getAttribute("selectedLegendDimensions")).toEqual([ids[1]])
  })

  it("distinguishes repeated workloads in the room legend and scope as node addresses change", async () => {
    const alias = "Equipment in the east rack"
    const ids = ["a,mg1", "b,mg2"]
    const payload = makePayload({
      context: "test.ports",
      title: "Traffic",
      unit: "bits/s",
      dimensions: ids.map(id => ({ id, values: makeWave({ center: 4, amplitude: 2 }) })),
    })
    payload.view.dimensions.grouped_by = ["label:port", "node"]
    payload.view.dimensions.labels = { alias: [[alias], [alias]] }
    const node = ip => ({ name: "Edge", labels: { _net_default_iface_ip: ip } })
    const { chart } = await renderLine(
      {
        designFlavour: "modern",
        legendLayout: "table",
        groupByLabelDisplay: { port: ["alias"] },
        nodesById: { mg1: node("10.0.0.1"), mg2: node("10.0.0.2") },
      },
      payload
    )
    const scope = screen.getByTestId("chartScope-members")
    expect(scope).toHaveTextContent(`Edge (10.0.0.1) · ${alias}, Edge (10.0.0.2) · ${alias}`)
    act(() => chart.updateAttribute("nodesById", { mg1: node("10.0.0.3"), mg2: node("10.0.0.2") }))
    const cell = screen.getByTitle(`${alias},Edge (10.0.0.3)`)
    expect(cell).toHaveTextContent(`Edge (10.0.0.3) · ${alias}`)
    expect(scope).toHaveTextContent("Edge (10.0.0.3)")
    fireEvent.click(cell)
    expect(chart.getAttribute("selectedLegendDimensions")).toEqual([ids[0]])
  })

  it("caps the side table width by characters so wide charts do not stretch it", async () => {
    await renderLine({ designFlavour: "modern", legendLayout: "table" })

    expect(window.getComputedStyle(screen.getByTestId("modernLegend-table")).maxWidth).toBe(
      "min(50%, 80ch)"
    )
  })

  it("reads the table at the clicked time when not hovering", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "table" })
    const [timestamp] = chart.getPayload().all[5]

    await act(async () => chart.updateAttribute("clickX", [timestamp, null]))

    expect(screen.getByText("Pinned")).toBeInTheDocument()
    expect(screen.getByTestId("modernLegend-time")).toHaveTextContent(chart.formatTime(timestamp))
  })

  it("turns the table into the readout while hovering", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "table" })
    const { all } = chart.getPayload()
    const row = 5
    const [timestamp] = all[row]

    await act(async () => chart.updateAttribute("hoverX", [timestamp, "load1"]))

    expect(screen.getByText("At cursor")).toBeInTheDocument()
    expect(screen.getByTestId("modernLegend-time")).toHaveTextContent(chart.formatTime(timestamp))
    const load1 = screen
      .getAllByTestId("modernLegend-row")
      .find(node => node.getAttribute("data-dimension") === "load1")
    const hovered = formatReadout(
      chart,
      chart.getDimensionValue("load1", row, { abs: false, allowNull: true }),
      { dimensionId: "load1" }
    )
    expect(load1).toHaveTextContent(hovered)
  })

  it("sorts from the table headers", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "table" })

    fireEvent.click(screen.getByTestId("modernLegend-sort-name"))
    expect(chart.getAttribute("dimensionsSort")).toBe("nameAsc")
    fireEvent.click(screen.getByTestId("modernLegend-sort-value"))
    expect(chart.getAttribute("dimensionsSort")).toBe("valueDesc")
  })

  it("renders the one-line legend in the footer and toggles dimensions", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })

    const entries = within(screen.getByTestId("modernLegend-line")).getAllByTestId(
      "modernLegend-entry"
    )
    expect(entries).toHaveLength(3)

    fireEvent.click(entries[0])
    const [first] = chart.getDimensionIds()
    expect(chart.getAttribute("selectedLegendDimensions")).toEqual([first])

    const second = chart.getDimensionIds()[1]
    const secondEntry = screen
      .getAllByTestId("modernLegend-entry")
      .find(node => node.getAttribute("data-dimension") === second)
    fireEvent.click(secondEntry, { shiftKey: true })
    expect(chart.getAttribute("selectedLegendDimensions")).toEqual([first, second])
  })

  it("has no footer dimension sort and orders the one-line legend by the menu sort", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })

    expect(screen.getByTestId("modernFooter-actions")).toBeInTheDocument()
    expect(screen.queryByTestId("chartDimensionSort")).not.toBeInTheDocument()

    const names = () =>
      screen
        .getAllByTestId("modernLegend-entry")
        .map(node => chart.getDimensionName(node.getAttribute("data-dimension")))

    act(() => chart.updateAttribute("dimensionsSort", "nameDesc"))
    const descending = names()
    expect(descending).toEqual([...descending].sort().reverse())

    act(() => chart.updateAttribute("dimensionsSort", "nameAsc"))
    expect(names()).toEqual([...descending].reverse())
  })

  it("dims the other series while a legend entry is hovered", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })
    const [entry] = screen.getAllByTestId("modernLegend-entry")

    fireEvent.mouseEnter(entry)
    expect(chart.getAttribute("focusedDimensionId")).toBe(entry.getAttribute("data-dimension"))
    fireEvent.mouseLeave(entry)
    expect(chart.getAttribute("focusedDimensionId")).toBeNull()
  })

  it("renders direct labels beside the plot", async () => {
    await renderLine({ designFlavour: "modern", legendLayout: "direct" })

    expect(screen.getByTestId("modernLegend-direct")).toBeInTheDocument()
    expect(screen.queryByTestId("modernLegend-line")).not.toBeInTheDocument()
  })

  it("places direct labels at the uPlot line ends", async () => {
    const { chart } = await renderLine({
      designFlavour: "modern",
      legendLayout: "direct",
      chartLibrary: "uplot",
    })
    await act(async () => {
      chart.getUI().trigger("rendered")
      await tick()
    })

    const labels = within(screen.getByTestId("modernLegend-direct")).getAllByTestId(
      "modernLegend-label"
    )
    expect(labels).toHaveLength(3)
    labels.forEach(label => {
      expect(label.style.top).toMatch(/px$/)
      const swatch = within(label).getByTestId("modernLegend-swatch")
      const name = within(label).getByText(label.title)
      expect(name).toHaveStyle({ color: DefaultTheme.colors.text })
      expect(swatch).toHaveStyle({
        backgroundColor: chart.selectDimensionColor(label.dataset.dimension),
      })
    })
    labels.forEach(label =>
      expect(within(label).getByTestId("modernLegend-directUnit")).toHaveTextContent(
        chart.getUnitSign({ dimensionId: label.getAttribute("data-dimension") })
      )
    )
  })

  it("shows no legend on tiles but keeps the drawer action", async () => {
    await renderLine({ designFlavour: "modern", legendLayout: "hidden" })

    expect(screen.queryByTestId("modernLegend-line")).not.toBeInTheDocument()
    expect(screen.queryByTestId("modernLegend-table")).not.toBeInTheDocument()
    expect(screen.queryByTestId("modernLegend-direct")).not.toBeInTheDocument()
    expect(screen.getByTestId("chartExpander")).toHaveTextContent("Compare, drill down, correlate")
  })

  it("opens the drawer from the modern expander", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })

    fireEvent.click(screen.getByTestId("chartExpander"))
    expect(chart.getAttribute("expanded")).toBe(true)
    expect(screen.getByTestId("chartExpander")).toHaveTextContent("Collapse")
  })

  it.each([false, true])("zooms to the range with window metadata %s", async hasPreviousWindow => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })
    const after = Math.floor(Date.now() / 1000) - 600
    const before = after + 120
    const previousWindow = { after: after - 120, before: before + 120 }

    await act(async () => {
      chart.moveX(previousWindow.after, previousWindow.before)
      chart.updateAttribute("overlays", {
        ...chart.getAttribute("overlays"),
        highlight: {
          type: "highlight",
          range: [after, before],
          ...(hasPreviousWindow && { moveX: previousWindow }),
        },
      })
    })

    expect(chart.getAttribute("after")).toBe(previousWindow.after)
    fireEvent.click(screen.getByTestId("modernFooter-highlight"))
    expect(chart.getAttribute("after")).toBe(after)
    expect(chart.getAttribute("before")).toBe(before)
  })

  it("shows the clicked time in the footer when not hovering", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })
    const [timestamp] = chart.getPayload().all[3]

    await act(async () => chart.updateAttribute("clickX", [timestamp, null]))
    expect(screen.getByTestId("modernFooter-time")).toHaveTextContent(/^Pinned/)
    expect(screen.getByTestId("modernFooter-time")).toHaveTextContent(chart.formatTime(timestamp))

    await act(async () => chart.updateAttribute("hoverX", [chart.getPayload().all[5][0], "load1"]))
    expect(screen.getByTestId("modernFooter-time")).toHaveTextContent(/^Hovering/)
  })

  it("keeps the latest time when the clicked time is outside the data", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })
    const [first] = chart.getPayload().all[0]

    await act(async () => chart.updateAttribute("clickX", [first - 3600000, null]))
    expect(screen.getByTestId("modernFooter-time")).toHaveTextContent(/^Latest/)
  })

  it("shows the latest and hovered time in the footer", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })
    expect(screen.getByTestId("modernFooter-time")).toHaveTextContent(/^Latest/)

    const [timestamp] = chart.getPayload().all[3]
    await act(async () => chart.updateAttribute("hoverX", [timestamp, "load1"]))
    expect(screen.getByTestId("modernFooter-time")).toHaveTextContent(/^Hovering/)
  })
})

describe("modern hover", () => {
  const hover = async chart => {
    await act(async () => {
      chart.getUI().trigger("mousemove", { clientX: 100, clientY: 80 })
      await waitForFrame()
    })
  }

  it.each(["table", "below", "live"])(
    "shows the compact tooltip next to the cursor with a %s legend",
    async legendMode => {
      const { chart } = await loadChart({ designFlavour: "modern", legendMode })
      renderWithChart(<Popover />, { chart })

      await hover(chart)
      expect(screen.getByTestId("modernTooltip")).toBeInTheDocument()
    }
  )

  it("shows the same label in the legend and hover while selecting the original series", async () => {
    const payload = manyPayload(2)
    payload.view.dimensions.grouped_by = ["label:device"]
    payload.view.dimensions.labels = { alias: [["Root disk"], ["Backup disk"]] }
    const { chart } = await loadChart(
      { designFlavour: "modern", legendMode: "below", groupByLabelDisplay: { device: ["alias"] } },
      payload
    )
    renderWithChart(<LegendLine />, { chart })
    const legend = screen.getByTestId("modernLegend-line")
    expect(legend).toHaveTextContent("Root disk")
    expect(legend).toHaveTextContent("Backup disk")
    const [timestamp] = chart.getPayload().all[10]
    act(() => chart.updateAttribute("hoverX", [timestamp, "dim0"]))
    renderWithChart(<Popover />, { chart })
    await hover(chart)
    expect(screen.getByTestId("modernTooltip")).toHaveTextContent("Root disk")
    fireEvent.click(within(legend).getByText("Root disk"))
    expect(chart.getAttribute("selectedLegendDimensions")).toEqual(["dim0"])
  })

  it("shows the compact tooltip when the legend is hidden", async () => {
    const { chart } = await loadChart(
      { designFlavour: "modern", legendMode: "hidden" },
      manyPayload(9)
    )
    const [timestamp] = chart.getPayload().all[10]
    chart.updateAttribute("hoverX", [timestamp, "dim0"])
    renderWithChart(<Popover />, { chart })

    await hover(chart)
    const tooltip = screen.getByTestId("modernTooltip")
    expect(within(tooltip).getAllByTestId("modernTooltip-name")).toHaveLength(6)
    expect(within(tooltip).getByTestId("modernTooltip-more")).toHaveTextContent("3 more")
    expect(within(tooltip).getByTestId("modernTooltip-granularity")).toHaveTextContent(
      "Granularity"
    )
    expect(within(tooltip).getByTestId("modernTooltip-time")).toHaveTextContent(
      chart.formatTime(timestamp)
    )
    expect(screen.queryByTestId("chartPopover-dimensions")).not.toBeInTheDocument()
  })

  it("keeps the classic popover for the default flavour", async () => {
    const { chart } = await loadChart({ designFlavour: "default", legendMode: "table" })
    renderWithChart(<Popover />, { chart })

    await hover(chart)
    expect(screen.getByTestId("chartPopover-dimensions")).toBeInTheDocument()
    expect(screen.queryByTestId("modernTooltip")).not.toBeInTheDocument()
  })
})

describe("legend layout chosen at runtime", () => {
  it("follows a legendLayout change on a mounted chart, like a user setting", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })
    expect(await screen.findByTestId("modernLegend-line")).toBeInTheDocument()

    act(() => chart.updateAttribute("legendLayout", "table"))
    expect(await screen.findByTestId("modernLegend-table")).toBeInTheDocument()
    expect(screen.queryByTestId("modernLegend-line")).not.toBeInTheDocument()

    act(() => chart.updateAttribute("legendLayout", "below"))
    expect(await screen.findByTestId("modernLegend-line")).toBeInTheDocument()
  })

  it("follows a change set on the SDK root, which is how the app applies settings", async () => {
    const { chart } = await renderLine({ designFlavour: "modern", legendLayout: "below" })
    expect(await screen.findByTestId("modernLegend-line")).toBeInTheDocument()

    act(() => chart.sdk.getNodes().forEach(node => node.updateAttribute("legendLayout", "table")))
    expect(await screen.findByTestId("modernLegend-table")).toBeInTheDocument()
  })

  it("uses the chart's own layout only while the global one is automatic", async () => {
    const { chart } = await renderLine({
      designFlavour: "modern",
      legendLayout: "auto",
      chartLegendLayout: "table",
    })
    expect(await screen.findByTestId("modernLegend-table")).toBeInTheDocument()

    act(() => chart.updateAttribute("legendLayout", "below"))
    expect(await screen.findByTestId("modernLegend-line")).toBeInTheDocument()
    expect(chart.getAttribute("chartLegendLayout")).toBe("table")

    act(() => chart.updateAttribute("legendLayout", "auto"))
    expect(await screen.findByTestId("modernLegend-table")).toBeInTheDocument()
  })
})
