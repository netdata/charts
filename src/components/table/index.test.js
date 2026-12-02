import { act, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { TableChart } from "./index"
import { withoutDimensions, withValue } from "../../../fixtures/makeTablePayload"
import tableFixture from "../../../fixtures/table"

describe("TableChart", () => {
  it.each(["default", "modern"])(
    "shows dimensions containing a pipe in the %s table",
    async designFlavour => {
      const fixture = tableFixture[0]
      const ids = fixture.view.dimensions.ids
      const reads = ids.find(id => id.startsWith("reads,sda,") && id.endsWith(",disk.io"))
      const others = ids.filter(id => id !== reads)
      const payload = withValue(withoutDimensions(fixture, others), reads, 42)
      const dimensions = payload.view.dimensions
      dimensions.ids[0] = reads.replace("reads", "CLIENT|SETINFO")
      dimensions.names[0] = dimensions.names[0].replace("reads", "CLIENT|SETINFO")
      payload.result.labels[1] = dimensions.names[0]

      const { chart } = makeTestChart({
        mockData: payload,
        attributes: { chartLibrary: "table", designFlavour },
      })
      await act(async () => chart.fetch())
      renderWithChart(<TableChart />, { chart })

      const cell = await screen.findByTestId("netdata-table-cell-valuedisk_io_CLIENT_SETINFO")
      expect(cell).toHaveTextContent(/42\s*KiB\/s/)
    }
  )

  it("renders table chart container", () => {
    renderWithChart(<TableChart />)

    expect(screen.getByTestId("chartContent")).toBeInTheDocument()
  })

  it("renders with column layout", () => {
    renderWithChart(<TableChart />)

    const container = screen.getByTestId("chartContent")
    expect(container).toHaveStyle({
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
    })
  })

  it("passes additional props to container", () => {
    renderWithChart(<TableChart data-custom="value" className="custom-class" />)

    const container = screen.getByTestId("chartContent")
    expect(container).toHaveAttribute("data-custom", "value")
    expect(container).toHaveClass("custom-class")
  })

  it.skip("renders table with actual dimension data and values", async () => {
    const { container } = renderWithChart(<TableChart />, {
      mockData: tableFixture[0],
      attributes: {
        contextScope: ["disk.io", "disk.ops", "disk.await", "disk.util"],
        chartLibrary: "table",
        groupBy: ["dimension", "label", "node", "context"],
        groupByLabel: ["device"],
        tableColumns: ["context", "dimension"],
      },
    })

    await screen.getByText("nd-child-unpaid01")
    expect(container).toMatchSnapshot()
  })

  it.skip("displays multi-context table with grouped data", () => {
    renderWithChart(<TableChart />, {
      mockData: tableFixture[0],
      attributes: {
        contextScope: ["disk.io", "disk.ops", "disk.await", "disk.util"],
        tableColumns: ["context", "dimension"],
        tableSortBy: [],
        searchQuery: "",
        chartLibrary: "table",
        groupBy: ["label", "dimension", "context", "node"],
        groupByLabel: ["device"],
      },
    })

    expect(screen.getByText("sda")).toBeInTheDocument()
    expect(screen.getByText("dm-0")).toBeInTheDocument()
    expect(screen.getByText("reads")).toBeInTheDocument()
    expect(screen.getByText("writes")).toBeInTheDocument()
  })

  it("handles empty dimension list", () => {
    const { chart } = makeTestChart({
      attributes: {
        dimensionIds: [],
        contextScope: [],
        tableColumns: [],
        tableSortBy: [],
      },
    })

    chart.getDimensionGroups = jest.fn(() => [])

    renderWithChart(<TableChart />, { chart })

    expect(screen.getByTestId("chartContent")).toBeInTheDocument()
  })
})
