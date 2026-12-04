import { act, screen, waitFor, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import { DarkTheme } from "@netdata/netdata-ui"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import systemLoadLine from "../../../../fixtures/systemLoadLine"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import Dimensions from "./index"
import { labelColumn } from "./columns"

describe("Dimensions", () => {
  it("renders dimensions table with window period by default", () => {
    renderWithChart(<Dimensions />)

    expect(screen.getByText("Window points")).toBeInTheDocument()
  })

  it("keeps the toolbar and column headings on the dark drawer card surface", () => {
    const cardBackground = "#202723"
    renderWithChart(<Dimensions />, {
      theme: {
        ...DarkTheme,
        colors: { ...DarkTheme.colors, cardBackground },
      },
    })

    const toolbar = screen.getByTestId("netdata-table-header-container")
    const headers = screen.getAllByTestId("netdata-table-headRow")
    for (const element of [toolbar, ...headers])
      expect(element).toHaveStyle({ backgroundColor: cardBackground })
  })

  it("shows selected area header when selectedArea tab is active", () => {
    renderWithChart(<Dimensions />, {
      attributes: { drawer: { tab: "selectedArea" } },
    })

    expect(screen.getByText("Selected area points")).toBeInTheDocument()
  })

  it("renders table with dimension data", () => {
    renderWithChart(<Dimensions />)

    expect(screen.getByText("Name")).toBeInTheDocument()
    expect(screen.getByText("Min")).toBeInTheDocument()
    expect(screen.getByText("Avg")).toBeInTheDocument()
    expect(screen.getByText("Max")).toBeInTheDocument()
  })

  it("constrains the table viewport for virtualization", () => {
    renderWithChart(<Dimensions />)

    const container = screen.getByTestId("chart-values-table-container")

    expect(container).toHaveStyle({
      flexDirection: "column",
      height: "100%",
      minHeight: "0px",
      overflow: "hidden",
    })
  })

  describe("with a node alias", () => {
    const setupAliased = async nodesById => {
      const { chart } = makeTestChart()
      chart.doneFetch(systemLoadLine[0])
      await new Promise(resolve => setTimeout(resolve, 0))
      const viewDimensions = chart.getAttribute("viewDimensions")
      chart.updateAttribute("viewDimensions", {
        ...viewDimensions,
        grouped: ["node"],
        names: viewDimensions.ids.map((id, index) =>
          id === "load5" ? "web-host" : viewDimensions.names[index]
        ),
      })
      chart.updateAttribute("nodes", { "nd-1": { mg: "load5", nd: "nd-1", nm: "web-host" } })
      chart.updateAttribute("nodesById", nodesById)
      return { chart, ...renderWithChart(<Dimensions />, { chart }) }
    }

    it("finds a dimension once its name changes while the ids stay", async () => {
      const { chart, user } = await setupAliased({ "nd-1": { labels: {} } })

      await user.type(screen.getByPlaceholderText("Search"), "renamed")
      await waitFor(() => expect(screen.queryAllByTestId("netdata-table-row")).toHaveLength(0))

      const viewDimensions = chart.getAttribute("viewDimensions")
      act(() =>
        chart.updateAttribute("viewDimensions", {
          ...viewDimensions,
          names: viewDimensions.names.map((name, index) =>
            viewDimensions.ids[index] === "load5" ? "renamed" : name
          ),
        })
      )

      await waitFor(() => expect(screen.queryAllByTestId("netdata-table-row")).toHaveLength(1))
    })

    it("sorts the name column by the displayed name", async () => {
      const { chart } = await setupAliased({ "nd-1": { name: "Billing", labels: {} } })
      const { sortingFn } = labelColumn(chart)

      expect(sortingFn({ original: "load5" }, { original: "load1" })).toBeLessThan(0)
    })

    it.each(["billing", "web-host"])("finds the aliased dimension by %s", async query => {
      const { user } = await setupAliased({ "nd-1": { name: "Billing", labels: {} } })

      await user.type(screen.getByPlaceholderText("Search"), query)

      await waitFor(() => expect(screen.queryAllByTestId("netdata-table-row")).toHaveLength(1))
      expect(screen.getByText("Billing")).toBeInTheDocument()
    })

    it("keeps the hostname searchable when there is no alias", async () => {
      const { user } = await setupAliased({ "nd-1": { labels: {} } })

      await user.type(screen.getByPlaceholderText("Search"), "web-host")

      await waitFor(() => expect(screen.queryAllByTestId("netdata-table-row")).toHaveLength(1))
      expect(screen.getByText("web-host")).toBeInTheDocument()
    })
  })

  it("searches displayed dimension names without matching numeric values", async () => {
    const { chart } = makeTestChart()
    chart.doneFetch(systemLoadLine[0])
    await new Promise(resolve => setTimeout(resolve, 0))
    const { user } = renderWithChart(<Dimensions />, { chart })
    const search = screen.getByPlaceholderText("Search")
    const header = screen.getByTestId("netdata-table").querySelector('[data-index="0"]')

    expect(header).toHaveTextContent("Value")
    expect(header).not.toHaveTextContent("Unit")
    expect(header).not.toHaveTextContent("load")

    await user.type(search, "load5")

    await waitFor(() => expect(screen.queryAllByTestId("netdata-table-row")).toHaveLength(1))
    expect(screen.queryByText("load1")).not.toBeInTheDocument()
    expect(screen.getByText("load5")).toBeInTheDocument()
    expect(screen.queryByText("load15")).not.toBeInTheDocument()
    expect(chart.getAttribute("drawer.valuesSearch")).toBe("load5")

    await user.clear(search)
    await user.type(search, "20.12")

    await waitFor(() => expect(screen.queryAllByTestId("netdata-table-row")).toHaveLength(0))
    expect(screen.queryByText("load1")).not.toBeInTheDocument()
    expect(screen.queryByText("load5")).not.toBeInTheDocument()
    expect(screen.queryByText("load15")).not.toBeInTheDocument()
  })

  describe("volume", () => {
    const renderVolume = unit => {
      const { chart } = makeTestChart({
        attributes: { locale: "en-US", drawer: { showAdvancedStats: true } },
      })
      chart.doneFetch(
        makePayload({
          context: "net.traffic",
          title: "Traffic",
          unit,
          dimensions: [{ id: "received", values: makeWave({ center: 400, amplitude: 100 }) }],
        })
      )
      renderWithChart(<Dimensions />, { chart })
    }

    it("shows a per-second rate's volume without the per-second denominator", async () => {
      renderVolume("KiB/s")

      const cell = await screen.findByTestId("netdata-table-cell-volume")

      expect(within(cell).getByTestId("value-unit-cell").textContent).toBe("MiB")
    })

    it.each([[["bytes/s", "percentage"]], [["percentage", "bytes/s"]]])(
      "shows the volume only for the per-second rows of %j",
      async units => {
        const { chart } = makeTestChart({
          attributes: { locale: "en-US", drawer: { showAdvancedStats: true } },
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
        renderWithChart(<Dimensions />, { chart })

        const rowOf = id =>
          screen.getAllByTestId("netdata-table-row").find(row => within(row).queryByText(id))
        await screen.findAllByTestId("netdata-table-cell-volume")

        expect(
          within(rowOf("traffic")).getByTestId("netdata-table-cell-volume").textContent
        ).toMatch(/B$/)
        expect(within(rowOf("usage")).getByTestId("netdata-table-cell-volume").textContent).toBe("")
      }
    )

    it("hides the volume when the unit is not per second", () => {
      renderVolume("percentage")

      expect(screen.getByText("P95")).toBeInTheDocument()
      expect(screen.queryByText("Volume")).not.toBeInTheDocument()
    })
  })
})
