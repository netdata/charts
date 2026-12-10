import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import { Box } from "@netdata/netdata-ui"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import DrillDown from "./index"
import { getDrillDownRequest } from "./useData"

const withRequestKey = chart => {
  chart.updateAttribute("drilldown.dataKey", getDrillDownRequest(chart).key)
  return chart
}

const makeWeightsResponse = (instanceCount = 2000) => ({
  request: {
    aggregations: {
      metrics: [{ group_by: ["dimension", "instance", "node"] }],
    },
  },
  v_schema: {
    items: [{ name: "weight" }, { name: "timeframe" }],
  },
  result: Array.from({ length: instanceCount * 3 }, (_, index) => {
    const nodeIndex = Math.floor(index / instanceCount)
    const instanceIndex = index % instanceCount

    return {
      id: `dimension-${index},instance-${instanceIndex},node-${nodeIndex}`,
      nm: `Dimension ${index},Instance ${instanceIndex},Node ${nodeIndex}`,
      v: [
        [0, 0, 0, 1, 1],
        [0, 1, 2, 3, 4, 0],
      ],
    }
  }),
})

const makeSearchWeightsResponse = () => ({
  request: {
    aggregations: {
      metrics: [{ group_by: ["dimension", "instance", "node"] }],
    },
  },
  v_schema: {
    items: [{ name: "weight" }, { name: "timeframe" }],
  },
  result: [
    {
      id: "target-dimension,target-instance,target-node",
      nm: "Target metric,Target instance,Target node",
      v: [
        [0, 0, 0, 77.77, 1],
        [12.34, 23.45, 34.56, 70.35, 3, 0],
      ],
    },
    {
      id: "other-dimension,other-instance,other-node",
      nm: "Other metric,Other instance,Other node",
      v: [
        [0, 0, 0, 22.23, 1],
        [45.67, 56.78, 67.89, 170.34, 3, 0],
      ],
    },
  ],
})

describe("DrillDown", () => {
  describe("rows whose units differ", () => {
    const leaf = (groupBy, dimension, volume) => ({
      id: groupBy.map(field => (field === "node" ? "n1" : dimension)).join(","),
      nm: groupBy.map(field => (field === "node" ? "Node 1" : dimension)).join(","),
      v: [
        [volume, volume, volume, volume, 1],
        [1, 2, 3, 4, 100, 0],
      ],
    })

    const renderMixed = (
      units,
      groupBy = ["dimension", "node"],
      { grouped = ["dimension"], ids = ["pct", "rate"] } = {}
    ) => {
      const { chart } = makeTestChart({
        attributes: {
          locale: "en-US",
          units: [...new Set(units)],
          desiredUnits: units.map(() => "auto"),
          viewDimensions: { grouped, ids, names: ids, units, contexts: ["a", "b"] },
          dimensionIds: ids,
          drawer: { action: "compare", tab: "window" },
          drilldown: {
            groupBy: [...groupBy].reverse(),
            groupByLabel: [],
            data: {
              request: { aggregations: { metrics: [{ group_by: groupBy }] } },
              v_schema: { items: [{ name: "weight" }, { name: "timeframe" }] },
              result: [leaf(groupBy, "pct", 75), leaf(groupBy, "rate", 25)],
            },
            loading: false,
            error: null,
            sortBy: [],
            expanded: {},
            search: "",
            groupBySortBy: [],
            groupByExpanded: {},
          },
        },
      })
      chart.updateDimensions()
      withRequestKey(chart)

      return renderWithChart(
        <Box height={300}>
          <DrillDown />
        </Box>,
        {
          chart,
        }
      )
    }

    const cellText = (row, column) =>
      within(row).getByTestId(`netdata-table-cell-${column}`).textContent

    it("blanks a mixed group's volume and statistics, and explains why", async () => {
      renderMixed(["%", "By/s"])
      const [group] = await screen.findAllByTestId("netdata-table-row")

      ;["contribution", "min", "avg", "max"].forEach(column =>
        expect(cellText(group, column)).toBe("-")
      )

      await act(async () =>
        fireEvent.mouseEnter(
          within(within(group).getByTestId("netdata-table-cell-contribution")).getByText("-")
        )
      )

      expect(
        await screen.findByText(
          "Not available for a group: its members have different units, so their values can't be combined."
        )
      ).toBeInTheDocument()
    })

    it("blanks a mixed group on a chart grouped by dimension and node", async () => {
      renderMixed(["%", "By/s"], ["dimension", "node"], {
        grouped: ["dimension", "node"],
        ids: ["pct,n1", "rate,n1"],
      })
      const [group] = await screen.findAllByTestId("netdata-table-row")

      ;["contribution", "min", "avg", "max"].forEach(column =>
        expect(cellText(group, column)).toBe("-")
      )
    })

    it("keeps each row's own volume when the rows' units differ", async () => {
      renderMixed(["%", "By/s"], ["dimension"])
      const [row] = await screen.findAllByTestId("netdata-table-row")

      expect(cellText(row, "label")).toBe("pct")
      expect(cellText(row, "contribution")).toContain("75")
    })

    it("keeps them when every row shares a unit", async () => {
      renderMixed(["By/s", "By/s"])
      const [group] = await screen.findAllByTestId("netdata-table-row")

      ;["contribution", "min", "avg", "max"].forEach(column =>
        expect(cellText(group, column)).not.toBe("-")
      )
    })

    const unitCells = item =>
      ["min", "avg", "max"].map(
        column =>
          within(within(item).getByTestId(`netdata-table-cell-${column}`)).getByTestId(
            "value-unit-cell"
          ).textContent
      )

    it("shows a node's figures in that node's unit", async () => {
      renderMixed(["MiB/s", "ms"], ["node"], {
        grouped: ["dimension", "node"],
        ids: ["value,n2", "value,n1"],
      })
      const [row] = await screen.findAllByTestId("netdata-table-row")

      expect(cellText(row, "label")).toBe("Node 1")
      expect(unitCells(row)).toEqual(["ms", "ms", "ms"])
    })

    it("shows the number with no unit, and explains why, rather than borrowing the chart's first unit", async () => {
      renderMixed(["MiB/s", "ms"], ["instance"], {
        grouped: ["dimension", "node"],
        ids: ["value,n1", "value,n2"],
      })
      const [row] = await screen.findAllByTestId("netdata-table-row")

      expect(unitCells(row)).toEqual(["", "", ""])
      expect(within(row).queryByText(/unknown/)).not.toBeInTheDocument()

      await act(async () =>
        fireEvent.mouseEnter(
          within(within(row).getByTestId("netdata-table-cell-avg")).getByTestId("value-unit-grid")
        )
      )

      expect(
        await screen.findByText("Unit unknown: this row matches series with different units.")
      ).toBeInTheDocument()
    })
  })

  it("keeps the group by control reachable when the data did not load", async () => {
    const { chart } = makeTestChart({ attributes: { drawer: { action: "compare" } } })
    renderWithChart(<DrillDown />, { chart })
    await act(() => chart.updateAttribute("drilldown.error", "boom"))

    expect(screen.getByText("Error loading drilldown data: boom")).toBeInTheDocument()
    expect(screen.getByText("Group by")).toBeInTheDocument()
  })

  it("keeps a 6,000-row expanded hierarchy inside a virtualized table viewport", async () => {
    const { chart, user } = renderWithChart(
      <Box height={100}>
        <DrillDown />
      </Box>,
      {
        chart: withRequestKey(
          makeTestChart({
            attributes: {
              drawer: { action: "compare", tab: "window" },
              drilldown: {
                groupBy: ["node", "instance", "dimension"],
                groupByLabel: [],
                data: makeWeightsResponse(),
                loading: false,
                error: null,
                sortBy: [],
                expanded: {},
                groupBySortBy: [],
                groupByExpanded: {},
              },
            },
          }).chart
        ),
      }
    )

    const container = screen.getByTestId("chart-drilldown-table-container")
    expect(container).toHaveStyle({ height: "100%", minHeight: "0px", overflow: "hidden" })

    await user.click(screen.getAllByText("instances")[0])

    await waitFor(() => expect(chart.getAttribute("drilldown.expanded")).not.toEqual({}))
    expect(screen.queryAllByTestId("netdata-table-row").length).toBeLessThan(2003)

    const table = screen.getByTestId("netdata-table")
    expect(table.querySelector('[data-index="0"]')).toHaveStyle({ position: "sticky" })
  })

  it("searches hierarchy labels, reveals matching descendants, and ignores measurements", async () => {
    const originalExpanded = { "other-node": true }
    const { chart, user } = renderWithChart(
      <Box height={100}>
        <DrillDown />
      </Box>,
      {
        chart: withRequestKey(
          makeTestChart({
            attributes: {
              drawer: { action: "compare", tab: "window" },
              drilldown: {
                groupBy: ["node", "instance", "dimension"],
                groupByLabel: [],
                data: makeSearchWeightsResponse(),
                loading: false,
                error: null,
                sortBy: [],
                expanded: originalExpanded,
                search: "",
                groupBySortBy: [],
                groupByExpanded: {},
              },
            },
          }).chart
        ),
      }
    )
    const search = screen.getByPlaceholderText("Search")

    await user.type(search, "Target metric")

    await waitFor(() => expect(screen.getByText("Target metric")).toBeInTheDocument())
    expect(screen.queryByText("Target node")).not.toBeInTheDocument()
    expect(screen.queryByText("Other metric")).not.toBeInTheDocument()
    expect(chart.getAttribute("drilldown.expanded")).toEqual(originalExpanded)

    const filteredSearch = screen.getByPlaceholderText("Search")
    expect(filteredSearch).toHaveFocus()
    await user.clear(filteredSearch)
    await user.type(filteredSearch, "77.77")

    await waitFor(() => expect(screen.queryByText("Target node")).not.toBeInTheDocument())
    expect(screen.queryByText("Other node")).not.toBeInTheDocument()
  })

  it("shows only the node alias and still finds the node by its hostname", async () => {
    const { user } = renderWithChart(
      <Box height={100}>
        <DrillDown />
      </Box>,
      {
        chart: withRequestKey(
          makeTestChart({
            attributes: {
              nodesById: { "target-node": { name: "Billing", labels: {} } },
              drawer: { action: "compare", tab: "window" },
              drilldown: {
                groupBy: ["node", "instance", "dimension"],
                groupByLabel: [],
                data: makeSearchWeightsResponse(),
                loading: false,
                error: null,
                sortBy: [],
                expanded: {},
                search: "",
                groupBySortBy: [],
                groupByExpanded: {},
              },
            },
          }).chart
        ),
      }
    )

    expect(screen.getByText("Billing")).toBeInTheDocument()
    expect(screen.queryByText("Target node")).not.toBeInTheDocument()

    await user.type(screen.getByPlaceholderText("Search"), "target node")

    await waitFor(() => expect(screen.queryByText("Other node")).not.toBeInTheDocument())
    expect(screen.getByText("Billing")).toBeInTheDocument()
  })

  it("collapses an expanded row on the second toggle and stores plain state", async () => {
    const { chart, user } = renderWithChart(
      <Box height={300}>
        <DrillDown />
      </Box>,
      {
        chart: withRequestKey(
          makeTestChart({
            attributes: {
              drawer: { action: "compare", tab: "window" },
              drilldown: {
                groupBy: ["node", "instance", "dimension"],
                groupByLabel: [],
                data: makeSearchWeightsResponse(),
                loading: false,
                error: null,
                sortBy: [],
                expanded: {},
                search: "",
                groupBySortBy: [],
                groupByExpanded: {},
              },
            },
          }).chart
        ),
      }
    )

    const toggle = () => screen.getAllByText("instances")[0]

    await user.click(toggle())
    await waitFor(() => expect(chart.getAttribute("drilldown.expanded")).not.toEqual({}))
    expect(typeof chart.getAttribute("drilldown.expanded")).toBe("object")

    await user.click(toggle())
    await waitFor(() => expect(chart.getAttribute("drilldown.expanded")).toEqual({}))
  })
})
