import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import userEvent from "@testing-library/user-event"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import initialAttributes from "@/sdk/initialAttributes"
import { makePayload, makeWave } from "../../../../../fixtures/makeWavePayload"
import { getTopContributors } from "../summary"
import { Line } from "@/components/line"
import DrillDown from "./index"
import { getDrillDownRequest } from "../../drillDown/useData"

const row = (id, share, anomaly = 0) => ({
  id,
  nm: id,
  v: [
    [share, share, share, share, 1],
    [1, 2, 3, 4, 100, anomaly],
  ],
})

const weights = (result, groupBy = ["dimension"]) => ({
  request: { aggregations: { metrics: [{ group_by: groupBy }] } },
  v_schema: { items: [{ name: "weight" }, { name: "timeframe" }] },
  result,
})

const renderDrillDown = async (attributes = {}) => {
  const { chart } = makeTestChart({
    attributes: {
      designFlavour: "modern",
      locale: "en-US",
      drawer: { action: "compare" },
      viewDimensions: { grouped: ["dimension"], ids: ["user"], names: ["user"], units: [""] },
      ...attributes,
    },
  })
  const view = renderWithChart(<DrillDown />, { chart })
  return { ...view, chart }
}

const setData = (chart, data) =>
  act(() =>
    chart.updateAttributes({
      "drilldown.data": data,
      "drilldown.dataKey": getDrillDownRequest(chart).key,
    })
  )

const infoIcon = header =>
  header.closest("[data-testid='netdata-table-header-cell-label-container']").lastElementChild
    .firstElementChild

describe("Modern drill down", () => {
  it("shows each row as a share of its siblings on a 0 to 100 meter", async () => {
    const { chart } = await renderDrillDown()
    await setData(chart, weights([row("user", 30), row("system", 10)]))

    const [first] = screen.getAllByTestId("netdata-table-row")
    const [meter] = within(first).getAllByRole("meter")

    expect(meter).toHaveAttribute("aria-valuenow", "75")
    expect(within(first).getByText("75")).toBeInTheDocument()
  })

  it("sorts by share", async () => {
    const { chart } = await renderDrillDown({
      drilldown: { ...initialAttributes.drilldown, sortBy: [{ id: "contribution", desc: false }] },
    })
    await setData(chart, weights([row("user", 30), row("system", 10)]))

    const [first] = screen.getAllByTestId("netdata-table-row")

    expect(within(first).getByText("system")).toBeInTheDocument()
    expect(within(first).getAllByRole("meter")[0]).toHaveAttribute("aria-valuenow", "25")
  })

  it("shows the share the overview reports for the same row", async () => {
    const contributions = { a: 7, b: 11, c: 2 }
    const [top] = getTopContributors(
      Object.entries(contributions).map(([id, contribution]) => ({ id, contribution, unit: "" })),
      1
    )
    const { chart } = await renderDrillDown({
      drilldown: { ...initialAttributes.drilldown, sortBy: [{ id: "contribution", desc: true }] },
    })
    await setData(
      chart,
      weights(Object.entries(contributions).map(([id, value]) => row(id, value)))
    )

    const [first] = screen.getAllByTestId("netdata-table-row")

    expect(within(first).getByText(top.id)).toBeInTheDocument()
    const shown = within(first).getAllByRole("meter")[0].getAttribute("aria-valuenow")

    expect(Number(shown)).toBeCloseTo(top.share, 1)
  })

  it("shows the average in the chart unit rather than a percent", async () => {
    const { chart } = await renderDrillDown({
      units: ["By"],
      desiredUnits: ["auto"],
      viewDimensions: { ids: ["user"], names: ["user"], units: ["By"], contexts: ["test.bytes"] },
      dimensionIds: ["user"],
      visibleDimensionIds: ["user"],
    })
    await setData(
      chart,
      weights([
        {
          id: "user",
          nm: "user",
          v: [
            [3, 3, 3, 3, 1],
            [1, 2048, 4096, 8192, 100, 0],
          ],
        },
      ])
    )

    const [first] = screen.getAllByTestId("netdata-table-row")
    const units = within(first)
      .getAllByTestId("value-unit-cell")
      .map(cell => cell.textContent)

    expect(units).toEqual(["B", "KiB", "KiB"])
    expect(within(first).getByText("2")).toBeInTheDocument()
  })

  describe("siblings whose units differ", () => {
    const renderMixed = async () => {
      const { chart } = await renderDrillDown({
        units: ["%", "By/s"],
        desiredUnits: ["auto", "auto"],
        viewDimensions: {
          grouped: ["dimension"],
          ids: ["pct", "rate"],
          names: ["pct", "rate"],
          units: ["%", "By/s"],
          contexts: ["a", "b"],
        },
        dimensionIds: ["pct", "rate"],
        visibleDimensionIds: ["pct", "rate"],
      })
      chart.updateDimensions()
      await setData(chart, weights([row("pct", 30), row("rate", 10)]))
      return chart
    }

    it("shows no share, and explains why", async () => {
      await renderMixed()

      const rows = screen.getAllByTestId("netdata-table-row")

      rows.forEach(item => expect(within(item).getAllByRole("meter")).toHaveLength(1))
      const [dash] = within(rows[0]).getAllByText("-")

      await act(async () => fireEvent.mouseEnter(dash))

      expect(
        await screen.findByText(
          "Not available: these rows have different units, so their shares can't be compared."
        )
      ).toBeInTheDocument()
    })
  })

  describe("a group whose members differ in unit", () => {
    const renderUnits = async units => {
      const { chart } = await renderDrillDown({
        units,
        desiredUnits: units.map(() => "auto"),
        viewDimensions: {
          grouped: ["dimension"],
          ids: ["pct", "rate"],
          names: ["pct", "rate"],
          units,
          contexts: ["a", "b"],
        },
        dimensionIds: ["pct", "rate"],
        visibleDimensionIds: ["pct", "rate"],
      })
      chart.updateDimensions()
      await setData(
        chart,
        weights([row("pct,n1", 50), row("rate,n1", 2048)], ["dimension", "node"])
      )
      return chart
    }

    it("shows no total, and explains why, when the members' units differ", async () => {
      await renderUnits(["%", "By/s"])

      const [group] = screen.getAllByTestId("netdata-table-row")

      expect(within(group).getAllByText("-")).toHaveLength(3)
      expect(within(group).queryByTestId("value-unit-cell")).not.toBeInTheDocument()
    })

    it("shows the total in the shared unit when the members agree", async () => {
      await renderUnits(["By/s", "By/s"])

      const [group] = screen.getAllByTestId("netdata-table-row")

      expect(
        within(group)
          .getAllByTestId("value-unit-cell")
          .map(cell => cell.textContent)
      ).toEqual(["B/s"])
      expect(within(group).getAllByText("4")).toHaveLength(1)
    })
  })

  describe("a leaf's unit on a chart split by node", () => {
    const renderByNode = async groupBy => {
      const units = ["MiB/s", "ms"]
      const ids = ["value,node-a", "value,node-b"]
      const { chart } = await renderDrillDown({
        units,
        desiredUnits: units.map(() => "auto"),
        viewDimensions: { grouped: ["dimension", "node"], ids, names: ids, units },
        dimensionIds: ids,
        visibleDimensionIds: ids,
        drilldown: { ...initialAttributes.drilldown, sortBy: [{ id: "label", desc: true }] },
      })
      chart.updateDimensions()
      await setData(chart, weights([row("node-a", 30), row("node-b", 10)], groupBy))
    }

    const unitCells = item =>
      within(item)
        .getAllByTestId("value-unit-cell")
        .map(cell => cell.textContent)

    it("shows a node's figures in that node's unit", async () => {
      await renderByNode(["node"])

      const [first] = screen.getAllByTestId("netdata-table-row")

      expect(within(first).getByText("node-b")).toBeInTheDocument()
      expect(unitCells(first)).toEqual(["ms", "ms", "ms"])
    })

    it("shows the number with no unit, and explains why, rather than borrowing the chart's first unit", async () => {
      await renderByNode(["instance"])

      const [first] = screen.getAllByTestId("netdata-table-row")

      expect(unitCells(first)).toEqual(["", "", ""])
      expect(within(first).queryByText(/unknown/)).not.toBeInTheDocument()

      await act(async () =>
        fireEvent.mouseEnter(
          within(within(first).getByTestId("netdata-table-cell-avg")).getByTestId("value-unit-grid")
        )
      )

      expect(
        await screen.findByText("Unit unknown: this row matches series with different units.")
      ).toBeInTheDocument()
    })
  })

  it("shows the anomaly rate of a row as a meter and a number", async () => {
    const { chart } = await renderDrillDown()
    await setData(chart, weights([row("user", 75, 25)]))

    const [volume, anomaly] = screen.getAllByRole("meter")

    expect(volume).toHaveAttribute("aria-valuenow", "100")
    expect(anomaly).toHaveAttribute("aria-valuenow", "25")
  })

  it("filters rows by name", async () => {
    const { chart } = await renderDrillDown()
    await act(() => chart.updateAttribute("drilldown.search", "sys"))
    await setData(chart, weights([row("user", 75), row("system", 25)]))

    expect(screen.getByText("system")).toBeInTheDocument()
    expect(screen.queryByText("user")).not.toBeInTheDocument()
  })

  it("says so when there is nothing to show", async () => {
    const { chart } = await renderDrillDown()
    await setData(chart, weights([]))

    expect(screen.getByText("No data available for the selected time range")).toBeInTheDocument()
  })

  it("says so when the data did not load", async () => {
    const { chart } = await renderDrillDown()
    await act(() => chart.updateAttribute("drilldown.error", "boom"))

    expect(screen.getByText("Error loading drilldown data: boom")).toBeInTheDocument()
  })

  it("keeps the group by control reachable when the data did not load", async () => {
    const { chart } = await renderDrillDown()
    await act(() => chart.updateAttribute("drilldown.error", "boom"))

    expect(screen.getByRole("button", { name: "Group by" })).toBeInTheDocument()
  })

  it("marks loading while there is nothing to show yet", async () => {
    const { chart } = await renderDrillDown()
    await act(() => chart.updateAttribute("drilldown.loading", true))

    expect(screen.getByLabelText("Loading drill down")).toHaveAttribute("aria-busy", "true")
  })

  describe("group totals", () => {
    const member = (id, avg) => ({
      id,
      nm: id,
      v: [
        [avg, avg, avg, avg, 1],
        [0, avg, avg * 3, avg * 100, 100, 0],
      ],
    })

    const renderGroup = async () => {
      const view = await renderDrillDown()
      await setData(
        view.chart,
        weights(
          [member("user,n1", 0.3), member("system,n1", 0.6), member("iowait,n1", 0.002)],
          ["dimension", "node"]
        )
      )
      return view
    }

    const rowOf = async (chart, name) => {
      await act(() => chart.updateAttribute("drilldown.search", name))
      return screen.getByTestId("netdata-table-row")
    }

    const cellsOf = rowElement =>
      within(rowElement)
        .getAllByTestId("value-unit-grid")
        .map(cell => cell.textContent)

    it("shows the average of a group as the sum of its members' averages", async () => {
      const { chart } = await renderGroup()
      const memberAverages = []

      for (const name of ["user", "system", "iowait"]) {
        memberAverages.push(Number(cellsOf(await rowOf(chart, name))[1]))
      }
      const [groupAverage] = cellsOf(await rowOf(chart, "n1"))

      expect(memberAverages).toEqual([0.3, 0.6, 0.002])
      expect(Number(groupAverage)).toBeCloseTo(0.3 + 0.6 + 0.002, 2)
    })

    it("shows no minimum or maximum for a group, only for its members", async () => {
      const { chart } = await renderGroup()

      expect(within(await rowOf(chart, "user")).queryAllByText("-")).toHaveLength(0)
      expect(within(await rowOf(chart, "n1")).getAllByText("-")).toHaveLength(2)
    })

    it("explains why a group has no minimum or maximum", async () => {
      const { chart } = await renderGroup()

      const [noMin] = within(await rowOf(chart, "n1")).getAllByText("-")
      await act(async () => fireEvent.mouseEnter(noMin))

      expect(
        await screen.findByText(/Not available for a group: the lowest and highest total/)
      ).toBeInTheDocument()
    })

    it("describes the average of a group as a total", async () => {
      await renderGroup()

      await act(async () => fireEvent.mouseEnter(infoIcon(screen.getByText("Avg"))))

      expect(
        await screen.findByText(/For a group: the total across its members/)
      ).toBeInTheDocument()
    })
  })

  describe("column explanations", () => {
    const tooltipDelay = 1000

    const hoverTooltip = async target => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      await act(() => user.hover(target))
      act(() => jest.advanceTimersByTime(tooltipDelay))
    }

    afterEach(() => jest.useRealTimers())

    it.each([
      ["Name", /The item at this level of the grouping/],
      ["Share", /Shares add up to 100%/],
      ["Anomaly", /anomaly detection flagged as unusual/],
      ["Min", /Lowest value in the window/],
      ["Avg", /Average value over the window/],
      ["Max", /Highest value in the window/],
    ])("explains the %s header through its info icon", async (header, sentence) => {
      const { chart } = await renderDrillDown()
      await setData(chart, weights([row("user", 75)]))
      jest.useFakeTimers()

      await hoverTooltip(infoIcon(screen.getByText(header)))

      expect(screen.getByText(sentence)).toBeInTheDocument()
    })

    it("opens no tooltip when the header text is hovered", async () => {
      const { chart } = await renderDrillDown()
      await setData(chart, weights([row("user", 75)]))
      jest.useFakeTimers()

      await hoverTooltip(screen.getByText("Share"))

      expect(screen.queryByText(/Shares add up to 100%/)).not.toBeInTheDocument()
    })
  })

  describe("grouping chips", () => {
    const grouped = (groupBy, ids) => ({
      request: { aggregations: { metrics: [{ group_by: groupBy }] } },
      v_schema: { items: [{ name: "weight" }, { name: "timeframe" }] },
      result: ids.map(id => row(id, 50)),
    })

    const drilldownDefaults = initialAttributes.drilldown

    const chipNames = () =>
      screen
        .getAllByRole("button", { name: /^Remove .* grouping$/ })
        .map(chip => chip.getAttribute("aria-label"))

    it("lists the levels in the order the tree nests them, outermost first", async () => {
      const { chart } = await renderDrillDown()
      await setData(chart, grouped(["dimension", "instance", "node"], ["user,inst,n1"]))

      expect(chipNames()).toEqual([
        "Remove node grouping",
        "Remove instance grouping",
        "Remove dimension grouping",
      ])
    })

    it("removes a level from the grouping when its chip is clicked", async () => {
      const { chart } = await renderDrillDown()
      await setData(chart, grouped(["dimension", "instance", "node"], ["user,inst,n1"]))

      await act(async () => fireEvent.click(screen.getByLabelText("Remove node grouping")))

      expect(chart.getAttribute("drilldown.groupBy")).toEqual(["instance", "dimension"])
    })

    it("removes every label when the labels chip is clicked", async () => {
      const { chart } = await renderDrillDown({
        drilldown: { ...drilldownDefaults, groupBy: ["node", "label"], groupByLabel: ["region"] },
      })
      await setData(chart, grouped(["label", "node"], ["us,n1"]))

      expect(chipNames()).toEqual(["Remove node grouping", "Remove region grouping"])

      await act(async () => fireEvent.click(screen.getByLabelText("Remove region grouping")))

      expect(chart.getAttribute("drilldown.groupBy")).toEqual(["node"])
      expect(chart.getAttribute("drilldown.groupByLabel")).toEqual([])
    })

    it("falls back to the default grouping when the last level is removed", async () => {
      const { chart } = await renderDrillDown({
        drilldown: { ...drilldownDefaults, groupBy: ["dimension"] },
      })
      await setData(chart, grouped(["dimension"], ["user"]))

      await act(async () => fireEvent.click(screen.getByLabelText("Remove dimension grouping")))

      expect(chart.getAttribute("drilldown.groupBy")).toEqual(["node", "instance", "dimension"])
    })

    it("opens the picker from the trailing group by chip", async () => {
      const { chart } = await renderDrillDown()
      await setData(chart, grouped(["dimension", "instance", "node"], ["user,inst,n1"]))

      expect(screen.queryByTestId("modern-filter-dropdown")).not.toBeInTheDocument()

      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Group by" })))

      expect(await screen.findByTestId("modern-filter-dropdown")).toBeInTheDocument()
    })
  })

  describe("expanding a row", () => {
    const renderGrouped = async () => {
      const { chart } = await renderDrillDown()
      await setData(
        chart,
        weights([row("n1,user", 50), row("n1,system", 50)], ["node", "dimension"])
      )
      return chart
    }

    it("offers a native button that reports whether the row is expanded", async () => {
      await renderGrouped()

      const toggle = screen.getByRole("button", { name: "nodes" })

      expect(toggle.tagName).toBe("BUTTON")
      expect(toggle).toHaveAttribute("aria-expanded", "false")
    })

    it("expands and collapses from the keyboard", async () => {
      const user = userEvent.setup({ delay: null })
      await renderGrouped()
      const toggle = () => screen.getByRole("button", { name: "nodes" })

      act(() => toggle().focus())
      expect(toggle()).toHaveFocus()

      await user.keyboard("{Enter}")
      await waitFor(() => expect(toggle()).toHaveAttribute("aria-expanded", "true"))

      await user.keyboard(" ")
      await waitFor(() => expect(toggle()).toHaveAttribute("aria-expanded", "false"))
    })
  })

  describe("row actions", () => {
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
        {[row.kind, row.labelKey, row.id, row.nodeId].filter(Boolean).join("|")}
      </button>
    )

    const result = (id, nm) => ({ ...row(id, 10), id, nm })

    const renderActions = async (groupBy, items, attributes = {}) => {
      const view = await renderDrillDown({
        rowAction: RowAction,
        ...attributes,
      })
      await setData(view.chart, weights(items, groupBy))
      return view
    }

    const actionTexts = () => screen.getAllByTestId("row-action").map(action => action.textContent)

    it("offers nothing while the host supplies no action", async () => {
      const { chart } = await renderDrillDown()
      await setData(chart, weights([row("user", 30)]))

      expect(screen.queryByTestId("row-action")).not.toBeInTheDocument()
    })

    it.each([
      ["node", "node-1", "Node 1", "node|node-1"],
      ["instance", "disk.vda@node-1", "disk.vda@Node 1", "instance|disk.vda@node-1|node-1"],
      ["dimension", "reads", "reads", "dimension|reads"],
    ])("describes %s rows by their kind and id", async (level, id, nm, text) => {
      await renderActions([level], [result(id, nm)])

      expect(actionTexts()).toEqual([text])
    })

    it("describes a single label level by its key and value", async () => {
      await renderActions(["label"], [result("sda", "sda")], {
        drilldown: { ...initialAttributes.drilldown, search: "s", groupByLabel: ["device"] },
      })

      expect(actionTexts()).toEqual(["label|device|sda"])
    })

    it("offers no label action while several label keys are grouped", async () => {
      await renderActions(["label"], [result("sda", "sda")], {
        drilldown: {
          ...initialAttributes.drilldown,
          search: "s",
          groupByLabel: ["device", "mount"],
        },
      })

      expect(screen.queryByTestId("row-action")).not.toBeInTheDocument()
    })

    it("does the same as the legend action for the same dimension", async () => {
      const { chart, unmount } = await renderActions(["dimension"], [result("user", "user")])

      fireEvent.click(screen.getByTestId("row-action"))
      const fromDrillDown = chart.getAttribute("selectedDimensions")
      unmount()
      chart.updateAttribute("selectedDimensions", [])
      chart.updateAttribute("legendLayout", "table")
      chart.doneFetch(
        makePayload({
          context: "system.cpu",
          title: "CPU",
          unit: "percentage",
          dimensions: [{ id: "user", values: makeWave({ center: 50, amplitude: 30 }) }],
        })
      )
      renderWithChart(<Line />, { chart })
      fireEvent.click(
        (await screen.findAllByTestId("chartRowAction"))
          .map(slot => slot.firstElementChild)
          .find(button => button.textContent === "dimension|user")
      )

      expect(fromDrillDown).toHaveLength(1)
      expect(chart.getAttribute("selectedDimensions")).toEqual(fromDrillDown)
    })

    it("does not toggle the row when the action is clicked", async () => {
      const { chart } = await renderActions(["dimension"], [result("user", "user")])

      fireEvent.click(screen.getByTestId("row-action"))

      expect(chart.getAttribute("drilldown.expanded")).toEqual({})
    })
  })
})
