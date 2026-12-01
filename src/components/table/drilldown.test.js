import { act, screen, within } from "@testing-library/react"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import tableFixture from "../../../fixtures/table"
import { TableChart } from "./index"

const renderTable = async (designFlavour, tableCellDrilldown = true) => {
  const payload = JSON.parse(JSON.stringify(tableFixture[0]))
  const dimensions = payload.view.dimensions
  dimensions.labels = {
    device: dimensions.ids.map(id => [id.split(",")[1]]),
    device_alias: dimensions.ids.map(id => [`Disk ${id.split(",")[1]}`]),
  }
  const { chart, sdk } = makeTestChart({
    mockData: payload,
    attributes: {
      contextScope: ["disk.io", "disk.ops", "disk.await", "disk.util"],
      chartLibrary: "table",
      tableColumns: ["context", "dimension"],
      groupByLabelDisplay: { device: ["device_alias"] },
      tableCellDrilldown,
      designFlavour,
    },
  })
  const clicks = []
  sdk.on("tableCellClick", (source, target) => clicks.push([source, target]))
  await act(async () => chart.fetch())
  const { user } = renderWithChart(<TableChart />, { chart })
  const row = (await screen.findAllByText("lab-cloud-unpaid"))
    .map(node => node.closest('[data-testid^="netdata-table-row"]'))
    .find(row => row?.textContent.includes("Disk sda"))
  const cell = within(row).getByTestId("netdata-table-cell-valuedisk_io_reads")
  return { chart, clicks, cell, user, nodeId: payload.summary.nodes[0].nd }
}

describe.each(["modern", "default"])("%s table drilldown", flavour => {
  it("opens the clicked metric for the underlying node and raw label with pointer or keyboard", async () => {
    const { chart, clicks, cell, user, nodeId } = await renderTable(flavour)
    const button = within(cell).getByRole("button", { name: /disk.io.*Disk sda/i })
    const expected = [chart, { context: "disk.io", nodeId, labels: { device: "sda" } }]

    await user.click(button)
    expect(clicks).toEqual([expected])

    button.focus()
    await user.keyboard("{Enter}")
    expect(clicks).toEqual([expected, expected])
  })

  it("keeps the metric read-only when drilldown is disabled", async () => {
    const { clicks, cell, user } = await renderTable(flavour, false)

    expect(within(cell).queryByRole("button")).toBeNull()
    await user.click(cell)
    expect(clicks).toEqual([])
  })
})
