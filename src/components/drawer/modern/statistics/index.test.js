import { Profiler } from "react"
import { act, screen, within, fireEvent, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../../../fixtures/makeWavePayload"
import { numeralsFont } from "@/components/modern/tokens"
import initialAttributes from "@/sdk/initialAttributes"
import { Line } from "@/components/line"
import Statistics from "./index"
import { createDimensionValueCache } from "../../dimensions/useDimensionValueCache"
import {
  labelColumn,
  valueColumn,
  anomalyColumn,
  minColumn,
  avgColumn,
  maxColumn,
  volumeColumn,
} from "./columns"
import StatValue from "../compare/statValue"
import { getValueHeaderLabel } from "./point"
import { valuePoints } from "../../constants"

const RowAction = ({ chart, row }) => (
  <button
    type="button"
    data-testid="row-action"
    onClick={() =>
      chart.updateAttribute("selectedDimensions", [
        `${row.kind}|${row.id}|${row.name}|${row.value}`,
      ])
    }
  >
    {`${row.kind}:${row.id}`}
  </button>
)

const renderStatistics = async (drawer = {}, attributes = {}) => {
  const { chart } = makeTestChart({
    attributes: {
      designFlavour: "modern",
      locale: "en-US",
      ...attributes,
      drawer: { action: "values", tab: "window", showAdvancedStats: false, ...drawer },
    },
  })
  chart.doneFetch(
    makePayload({
      context: "system.cpu",
      title: "CPU",
      unit: "percentage",
      dimensions: [
        { id: "user", values: makeWave({ center: 50, amplitude: 30 }) },
        { id: "system", values: makeWave({ center: 20, amplitude: 5 }) },
      ],
    })
  )
  const view = renderWithChart(<Statistics />, { chart })
  await screen.findAllByTestId(/^netdata-table-row/)
  return { ...view, chart }
}

const rowOfId = id =>
  screen.getAllByTestId(/^netdata-table-row/).find(row => within(row).queryByText(id))

describe("Modern statistics", () => {
  it("marks every series with a swatch in its own colour", async () => {
    const { chart } = await renderStatistics()
    const swatches = screen.getAllByTestId("drawer-statistics-swatch")
    const ids = chart.getVisibleDimensionIds()

    expect(swatches).toHaveLength(ids.length)
    swatches.forEach((swatch, index) =>
      expect(swatch).toHaveStyle({ backgroundColor: chart.selectDimensionColor(ids[index]) })
    )
  })

  it("keeps the wider statistics hidden until asked for", async () => {
    await renderStatistics()

    expect(screen.getByText("Avg")).toBeInTheDocument()
    expect(screen.queryByText("P95")).not.toBeInTheDocument()
  })

  it("shows the wider statistics on request", async () => {
    await renderStatistics({ showAdvancedStats: true })

    expect(screen.getByText("P95")).toBeInTheDocument()
    expect(screen.getByText("Median")).toBeInTheDocument()
  })

  it("filters the series by name", async () => {
    await renderStatistics({ valuesSearch: "sys" })

    expect(screen.getByText("system")).toBeInTheDocument()
    expect(screen.queryByText("user")).not.toBeInTheDocument()
  })

  it("finds a series by a name that changes while its id stays", async () => {
    const { chart, user } = await renderStatistics()

    await user.type(screen.getByPlaceholderText("Search"), "renamed")
    await waitFor(() => expect(screen.queryAllByTestId(/^netdata-table-row/)).toHaveLength(0))

    const viewDimensions = chart.getAttribute("viewDimensions")
    act(() => {
      chart.updateAttribute("viewDimensions", {
        ...viewDimensions,
        names: viewDimensions.names.map((name, index) =>
          viewDimensions.ids[index] === "user" ? "renamed" : name
        ),
      })
    })

    await waitFor(() => expect(screen.getAllByTestId(/^netdata-table-row/)).toHaveLength(1))
  })

  it("sorts the name column by the displayed name", async () => {
    const { chart } = await renderStatistics()
    const viewDimensions = chart.getAttribute("viewDimensions")
    chart.updateAttribute("viewDimensions", {
      ...viewDimensions,
      names: viewDimensions.names.map((name, index) =>
        viewDimensions.ids[index] === "user" ? "Alpha" : "Zulu"
      ),
    })

    const { sortingFn } = labelColumn(chart)

    expect(sortingFn({ original: "user" }, { original: "system" })).toBeLessThan(0)
    expect(sortingFn({ original: "system" }, { original: "user" })).toBeGreaterThan(0)
  })

  it("draws the table without an outer border box", async () => {
    await renderStatistics()
    const table = screen.getByTestId("chart-values-table-container").firstElementChild

    expect(table).not.toHaveStyle({ borderStyle: "solid" })
  })

  it("sets the body rows in the numeral font", async () => {
    await renderStatistics()
    const [row] = screen.getAllByTestId(/^netdata-table-row/)

    expect(row).toHaveStyle({ fontFamily: numeralsFont })
  })

  describe("subscriptions", () => {
    const commitsAfter = async (valuePoint, attribute) => {
      const { chart } = makeTestChart({
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          drawer: { action: "values", tab: "window", valuePoint },
        },
      })
      chart.doneFetch(
        makePayload({
          context: "system.cpu",
          title: "CPU",
          unit: "percentage",
          dimensions: [
            { id: "user", values: makeWave({ center: 50, amplitude: 30 }) },
            { id: "system", values: makeWave({ center: 20, amplitude: 5 }) },
          ],
        })
      )
      let commits = 0
      const { unmount } = renderWithChart(
        <Profiler id="statistics" onRender={() => (commits += 1)}>
          <Statistics />
        </Profiler>,
        { chart }
      )
      await screen.findAllByTestId(/^netdata-table-row/)
      commits = 0

      await act(() => chart.updateAttribute(attribute, [chart.getPayload().all[10][0], null]))
      unmount()

      return commits
    }

    it("ignores hover and click while showing the latest row", async () => {
      expect(await commitsAfter("latest", "hoverX")).toBe(0)
      expect(await commitsAfter("latest", "clickX")).toBe(0)
    })

    it("ignores hover while showing the clicked row", async () => {
      expect(await commitsAfter("clicked", "hoverX")).toBe(0)
      expect(await commitsAfter("clicked", "clickX")).toBeGreaterThan(0)
    })

    it("follows hover while showing the hovered row", async () => {
      expect(await commitsAfter("hovered", "hoverX")).toBeGreaterThan(0)
      expect(await commitsAfter("hovered", "clickX")).toBe(0)
    })
  })

  describe("value point", () => {
    const rowOf = id =>
      screen.getAllByTestId(/^netdata-table-row/).find(row => within(row).queryByText(id))

    const shown = id =>
      within(rowOf(id)).getAllByTestId("value-unit-grid")[0].firstElementChild.textContent

    const expected = (chart, id, index) =>
      chart.getConvertedValue(chart.getDimensionValue(id, index, { abs: false }), {
        key: "units",
        dimensionId: id,
      })

    const point = (chart, index) => chart.getPayload().all[index][0]

    const pickPoint = async (chart, attribute, index) => {
      await act(() => chart.updateAttribute(attribute, [point(chart, index), null]))
    }

    const choose = name => fireEvent.click(screen.getByRole("button", { name }))

    it("offers latest, clicked and hovered, latest by default", async () => {
      await renderStatistics()

      expect(screen.getByRole("group", { name: "Value point" })).toBeInTheDocument()
      expect(screen.getByRole("button", { name: "Latest" })).toHaveAttribute("aria-pressed", "true")
      expect(screen.getByRole("button", { name: "Clicked" })).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      expect(screen.getByRole("button", { name: "Hovered" })).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      expect(screen.getByText("Value · latest")).toBeInTheDocument()
    })

    it("tabs through every option and selects with Enter", async () => {
      const { chart, user } = await renderStatistics()

      screen.getByRole("button", { name: "Latest" }).focus()
      await user.tab()

      expect(screen.getByRole("button", { name: "Clicked" })).toHaveFocus()

      await user.keyboard("{Enter}")

      expect(chart.getAttribute("drawer.valuePoint")).toBe("clicked")
      expect(screen.getByRole("button", { name: "Clicked" })).toHaveAttribute(
        "aria-pressed",
        "true"
      )

      await user.tab()

      expect(screen.getByRole("button", { name: "Hovered" })).toHaveFocus()
    })

    it("explains each option with its title", async () => {
      await renderStatistics()

      expect(screen.getByRole("button", { name: "Latest" })).toHaveAttribute(
        "title",
        "The most recent point in the loaded data."
      )
      expect(screen.getByRole("button", { name: "Clicked" })).toHaveAttribute(
        "title",
        "The point you clicked on the chart."
      )
      expect(screen.getByRole("button", { name: "Hovered" })).toHaveAttribute(
        "title",
        "The point under the mouse while it is over the chart."
      )
    })

    it("keeps showing the latest row while the chart is hovered", async () => {
      const { chart } = await renderStatistics()
      const last = chart.getPayload().all.length - 1
      const before = shown("user")

      await pickPoint(chart, "hoverX", 10)

      expect(before).toBe(expected(chart, "user", last))
      expect(shown("user")).toBe(before)
      expect(expected(chart, "user", 10)).not.toBe(before)
    })

    it("persists the choice in the drawer attribute", async () => {
      const { chart } = await renderStatistics()

      expect(initialAttributes.drawer.valuePoint).toBe("latest")

      choose("Clicked")

      expect(chart.getAttribute("drawer.valuePoint")).toBe("clicked")
      expect(screen.getByRole("button", { name: "Clicked" })).toHaveAttribute(
        "aria-pressed",
        "true"
      )
    })

    it("shows the hovered row and says so in the header", async () => {
      const { chart } = await renderStatistics({ valuePoint: "hovered" })

      await pickPoint(chart, "hoverX", 10)

      expect(shown("user")).toBe(expected(chart, "user", 10))
      expect(screen.getByText(`Value at ${chart.formatTime(point(chart, 10))}`)).toBeInTheDocument()
    })

    it("shows an empty value instead of the latest when nothing is hovered", async () => {
      await renderStatistics({ valuePoint: "hovered" })

      expect(shown("user")).toBe("-")
      expect(shown("system")).toBe("-")
      expect(screen.getByText("Value · not hovering")).toBeInTheDocument()
    })

    it("shows the clicked row and says so in the header", async () => {
      const { chart } = await renderStatistics({ valuePoint: "clicked" })

      await pickPoint(chart, "clickX", 20)

      expect(shown("user")).toBe(expected(chart, "user", 20))
      expect(screen.getByText(`Value at ${chart.formatTime(point(chart, 20))}`)).toBeInTheDocument()
    })

    it("shows an empty value when nothing is clicked", async () => {
      await renderStatistics({ valuePoint: "clicked" })

      expect(shown("user")).toBe("-")
      expect(screen.getByText("Value · nothing clicked")).toBeInTheDocument()
    })

    it("ignores a clicked point that is outside the loaded data", async () => {
      const { chart } = await renderStatistics({ valuePoint: "clicked" })

      await act(() => chart.updateAttribute("clickX", [point(chart, 0) - 3600000, null]))

      expect(shown("user")).toBe("-")
    })

    it("clears the clicked point from the statistics", async () => {
      const { chart } = await renderStatistics({ valuePoint: "clicked" })

      await pickPoint(chart, "clickX", 20)
      fireEvent.click(screen.getByRole("button", { name: "Clear the clicked value point" }))

      expect(chart.getAttribute("clickX")).toBeNull()
      expect(shown("user")).toBe("-")
    })

    it("dismisses the clicked point's draft annotation when cleared from the statistics", async () => {
      const { chart } = await renderStatistics({ valuePoint: "clicked" })

      await pickPoint(chart, "clickX", 20)
      await act(() => chart.updateAttribute("draftAnnotation", { timestamp: 1, status: "draft" }))
      fireEvent.click(screen.getByRole("button", { name: "Clear the clicked value point" }))

      expect(chart.getAttribute("draftAnnotation")).toBeNull()
    })

    it("keeps an annotation being edited when the clicked point is cleared", async () => {
      const { chart } = await renderStatistics({ valuePoint: "clicked" })
      const editing = { timestamp: 1, status: "editing" }

      await pickPoint(chart, "clickX", 20)
      await act(() => chart.updateAttribute("draftAnnotation", editing))
      fireEvent.click(screen.getByRole("button", { name: "Clear the clicked value point" }))

      expect(chart.getAttribute("clickX")).toBeNull()
      expect(chart.getAttribute("draftAnnotation")).toEqual(editing)
    })

    it("analyses the window once the selection is gone", async () => {
      await renderStatistics({ tab: "selectedArea" })

      expect(screen.getByText(/^Window points/)).toBeInTheDocument()
      expect(screen.queryByText(/Selected area points/)).not.toBeInTheDocument()
      expect(shown("user")).not.toBe("-")
    })

    it("names the selected range while a selection exists", async () => {
      const { chart } = await renderStatistics({ tab: "selectedArea" })
      const range = [point(chart, 10) / 1000, point(chart, 30) / 1000]

      await act(() =>
        chart.updateAttribute("overlays", { highlight: { range, type: "highlight" } })
      )

      const clock = seconds => chart.formatTime(new Date(seconds * 1000))
      expect(
        screen.getByText(`Selected area points · ${clock(range[0])} – ${clock(range[1])}`)
      ).toBeInTheDocument()
    })

    it("leaves the window statistics alone", async () => {
      const { chart } = await renderStatistics({ valuePoint: "clicked" })
      const min = within(rowOf("user")).getAllByTestId("value-unit-grid")[1].textContent

      await pickPoint(chart, "clickX", 20)

      expect(within(rowOf("user")).getAllByTestId("value-unit-grid")[1].textContent).toBe(min)
    })

    it("sorts by the displayed values", async () => {
      const { chart } = makeTestChart({
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          drawer: { action: "values", tab: "window", valuePoint: "clicked" },
        },
      })
      const high = Array.from({ length: 97 }, (_, index) => (index < 50 ? 90 : 10))
      const low = high.map(value => 100 - value)
      chart.doneFetch(
        makePayload({
          context: "system.cpu",
          title: "CPU",
          unit: "percentage",
          dimensions: [
            { id: "first", values: high },
            { id: "second", values: low },
          ],
        })
      )
      renderWithChart(<Statistics />, { chart })
      await screen.findAllByTestId(/^netdata-table-row/)

      const order = () =>
        screen
          .getAllByTestId(/^netdata-table-row/)
          .map(row => (within(row).queryByText("first") ? "first" : "second"))

      await pickPoint(chart, "clickX", 5)
      fireEvent.click(screen.getByText("Value at", { exact: false }))
      const early = order()

      await pickPoint(chart, "clickX", 90)
      await waitFor(() => expect(order()).toEqual([...early].reverse()))
    })

    it("sorts by the hovered values as the hover moves", async () => {
      const { chart } = makeTestChart({
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          drawer: { action: "values", tab: "window", valuePoint: "hovered" },
        },
      })
      const high = Array.from({ length: 97 }, (_, index) => (index < 50 ? 90 : 10))
      const low = high.map(value => 100 - value)
      chart.doneFetch(
        makePayload({
          context: "system.cpu",
          title: "CPU",
          unit: "percentage",
          dimensions: [
            { id: "first", values: high },
            { id: "second", values: low },
          ],
        })
      )
      renderWithChart(<Statistics />, { chart })
      await screen.findAllByTestId(/^netdata-table-row/)

      const order = () =>
        screen
          .getAllByTestId(/^netdata-table-row/)
          .map(row => (within(row).queryByText("first") ? "first" : "second"))

      await pickPoint(chart, "hoverX", 5)
      fireEvent.click(screen.getByText("Value at", { exact: false }))
      const early = order()

      await pickPoint(chart, "hoverX", 90)
      await waitFor(() => expect(order()).toEqual([...early].reverse()))
    })
  })

  describe("row actions", () => {
    it("offers no action while the host supplies none", async () => {
      await renderStatistics()

      expect(screen.queryByTestId("row-action")).not.toBeInTheDocument()
    })

    it("offers one action per series", async () => {
      const { chart } = await renderStatistics({}, { rowAction: RowAction })

      expect(screen.getAllByTestId("row-action")).toHaveLength(chart.getDimensionIds().length)
    })

    it("does the same as the legend action for the same series", async () => {
      const { chart, unmount } = await renderStatistics({}, { rowAction: RowAction })

      fireEvent.click(within(rowOfId("user")).getByTestId("row-action"))
      const fromStatistics = chart.getAttribute("selectedDimensions")
      unmount()
      chart.updateAttribute("selectedDimensions", [])
      chart.updateAttribute("legendLayout", "table")

      renderWithChart(<Line />, { chart })
      const legendRow = (await screen.findAllByTestId("chartRowAction"))
        .map(slot => slot.firstElementChild)
        .find(button => button.textContent === "dimension:user")
      fireEvent.click(legendRow)

      expect(fromStatistics).toHaveLength(1)
      expect(chart.getAttribute("selectedDimensions")).toEqual(fromStatistics)
    })

    it("offers no action when the series were grouped after the query", async () => {
      await renderStatistics(
        {},
        { rowAction: RowAction, showPostAggregations: true, postGroupBy: ["node"] }
      )

      expect(screen.queryByTestId("row-action")).not.toBeInTheDocument()
    })

    it("does not open anything when the action is clicked", async () => {
      const { chart } = await renderStatistics({}, { rowAction: RowAction })

      fireEvent.click(screen.getAllByTestId("row-action")[0])

      expect(chart.getAttribute("drawer.tab")).toBe("window")
    })
  })

  describe("csv", () => {
    it("labels the name and the value of the chosen point", async () => {
      const { chart } = await renderStatistics()

      expect(labelColumn(chart).headerString()).toBe("Name")
      expect(valueColumn(chart).headerString()).toBe("Value")
    })

    it("writes the series name and its displayed value with the unit", async () => {
      const { chart } = await renderStatistics()
      const row = { original: "user" }
      const latest = chart.getDimensionValue("user", chart.getPayload().all.length - 1, {
        abs: chart.getAttribute("abs"),
        allowNull: true,
      })

      expect(labelColumn(chart).renderString(row)).toBe(chart.getDimensionName("user"))
      expect(valueColumn(chart).renderString(row)).toBe(
        `${chart.getConvertedValue(latest, {
          key: "units",
          dimensionId: "user",
          unitAttributes: chart.getUnitAttributesForValue(latest, { dimensionId: "user" }),
        })} %`
      )
    })

    it("writes nothing for a hidden series, as the table shows, and never another series' numbers", async () => {
      const { chart } = await renderStatistics()
      const valueCache = createDimensionValueCache(chart, { period: "window" })
      const rowOf = id => ({ original: id })
      const visibleAvg = avgColumn(chart, { period: "window", valueCache }).renderString(
        rowOf("user")
      )

      act(() => chart.updateAttribute("selectedLegendDimensions", ["user"]))

      const hiddenCache = createDimensionValueCache(chart, { period: "window" })
      const columns = [minColumn, avgColumn, maxColumn].map(make =>
        make(chart, { period: "window", valueCache: hiddenCache })
      )

      expect(visibleAvg).not.toBe("")
      columns.forEach(column => expect(column.renderString(rowOf("system"))).toBe(""))
      expect(valueColumn(chart, { valueCache: hiddenCache }).renderString(rowOf("system"))).toBe("")
      expect(
        anomalyColumn(chart, { period: "window", valueCache: hiddenCache }).renderString(
          rowOf("system")
        )
      ).toBe("")
    })

    it("writes a dash without a unit when there is no value", async () => {
      const { chart } = await renderStatistics()
      const valueCache = { get: () => null }

      expect(
        minColumn(chart, { period: "window", valueCache }).renderString({ original: "user" })
      ).toBe("-")
    })

    it("writes the window minimum with its unit", async () => {
      const { chart } = await renderStatistics()

      const valueCache = { get: () => 12.5 }

      expect(
        minColumn(chart, { period: "window", valueCache }).renderString({ original: "user" })
      ).toBe("12.5 %")
    })

    it("writes the anomaly rate with the shared one-decimal format", async () => {
      const { chart } = await renderStatistics()
      const anomalyOf = rate =>
        anomalyColumn(chart, { period: "window", valueCache: { get: () => rate } }).renderString({
          original: "user",
        })

      expect(anomalyOf(0.954)).toBe("1.0 %")
      expect(anomalyOf(12.3456)).toBe("12.3 %")
      expect(anomalyOf(0)).toBe("0.0 %")
    })
  })

  describe("anomaly cell", () => {
    it("shows the anomaly rate as it is written", async () => {
      const { chart } = await renderStatistics()
      const column = anomalyColumn(chart, {
        period: "window",
        valueCache: { get: () => 0.954 },
      })
      const Cell = column.cell
      const { container } = renderWithChart(<Cell row={{ original: "user" }} />, { chart })

      expect(container.textContent.replace(/\s+/g, "")).toBe("1.0%")
    })
  })

  describe("volume", () => {
    const renderVolume = async unit => {
      const { chart } = makeTestChart({
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          drawer: { action: "values", tab: "window", showAdvancedStats: true },
        },
      })
      chart.doneFetch(
        makePayload({
          context: "net.traffic",
          title: "Traffic",
          unit,
          dimensions: [{ id: "received", values: makeWave({ center: 400, amplitude: 100 }) }],
        })
      )
      renderWithChart(<Statistics />, { chart })
      await screen.findAllByTestId(/^netdata-table-row/)
      return chart
    }

    it("shows the volume of a per-second rate in the same reading as Compare", async () => {
      const chart = await renderVolume("KiB/s")
      const valueCache = createDimensionValueCache(chart, { period: "window" })
      const volume = valueCache.get("received", "volume", { period: "window" })

      renderWithChart(<StatValue value={volume} valueKey="volume" />, { chart })

      const compareValue = screen.getByTestId("comparison-stat-value").firstChild.textContent
      const compareUnit = screen.getByTestId("comparison-stat-unit").textContent
      const cell = screen.getByTestId("netdata-table-cell-volume")

      expect(compareUnit).not.toMatch(/\/s$/)
      expect(within(cell).getByTestId("value-unit-grid").firstChild.textContent).toBe(compareValue)
      expect(within(cell).getByTestId("value-unit-cell").textContent).toBe(compareUnit)
      expect(
        volumeColumn(chart, { period: "window", valueCache }).renderString({
          original: "received",
        })
      ).toBe(`${compareValue} ${compareUnit}`)
    })

    const renderMixed = async units => {
      const { chart } = makeTestChart({
        attributes: {
          designFlavour: "modern",
          locale: "en-US",
          drawer: { action: "values", tab: "window", showAdvancedStats: true },
        },
      })
      chart.doneFetch(
        makePayload({
          context: "net.mixed",
          title: "Mixed",
          dimensions: units.map(unit => ({
            id: unit === "bytes/s" ? "traffic" : "usage",
            unit,
            values: makeWave({ center: 400, amplitude: 100 }),
          })),
        })
      )
      renderWithChart(<Statistics />, { chart })
      await screen.findAllByTestId(/^netdata-table-row/)
      return chart
    }

    it.each([[["bytes/s", "percentage"]], [["percentage", "bytes/s"]]])(
      "shows the volume only for the per-second rows of %j",
      async units => {
        const chart = await renderMixed(units)
        const valueCache = createDimensionValueCache(chart, { period: "window" })
        const column = volumeColumn(chart, { period: "window", valueCache })

        expect(screen.getByText("Volume")).toBeInTheDocument()
        expect(
          within(rowOfId("traffic")).getByTestId("netdata-table-cell-volume").textContent
        ).not.toBe("")
        expect(within(rowOfId("usage")).getByTestId("netdata-table-cell-volume").textContent).toBe(
          ""
        )
        expect(column.renderString({ original: "traffic" })).toMatch(/B$/)
        expect(column.renderString({ original: "usage" })).toBe("")
      }
    )

    it("hides the volume when the unit is not per second", async () => {
      await renderVolume("percentage")

      expect(screen.getByText("P95")).toBeInTheDocument()
      expect(screen.queryByText("Volume")).not.toBeInTheDocument()
    })
  })

  describe("value point label", () => {
    const loadChart = async ({ spanDays }) => {
      const { chart } = makeTestChart({ attributes: { designFlavour: "modern" } })
      const payload = makePayload({
        context: "system.cpu",
        title: "CPU",
        unit: "percentage",
        dimensions: [{ id: "user", values: makeWave({ center: 50, amplitude: 30 }) }],
      })
      if (spanDays) payload.result.data[0][0] -= 24 * 60 * 60 * 1000
      chart.doneFetch(payload)
      await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))
      return chart
    }

    it("dates the clicked point when the window spans days", async () => {
      const chart = await loadChart({ spanDays: true })
      const timestamp = chart.getPayload().all[10][0]
      const at = new Date(timestamp)

      expect(getValueHeaderLabel(chart, { point: valuePoints.clicked, timestamp })).toBe(
        `Value at ${chart.formatDate(at)} ${chart.formatTime(at)}`
      )
    })

    it("shows only the time when the window is within a day", async () => {
      const chart = await loadChart({ spanDays: false })
      const timestamp = chart.getPayload().all[10][0]

      expect(getValueHeaderLabel(chart, { point: valuePoints.clicked, timestamp })).toBe(
        `Value at ${chart.formatTime(new Date(timestamp))}`
      )
    })
  })
})
