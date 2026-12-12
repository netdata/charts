import { act, screen, within } from "@testing-library/react"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import tableFixture from "../../../fixtures/table"
import { TableChart } from "./index"

const nodeBeforeDevice = id => {
  const parts = id.split(",")
  return parts.length === 4 ? [parts[0], parts[2], parts[1], parts[3]].join(",") : id
}

const groupNodeBeforeDevice = payload => {
  const dimensions = payload.view.dimensions
  dimensions.grouped_by = ["dimension", "node", "label:device", "context"]
  dimensions.ids = dimensions.ids.map(nodeBeforeDevice)
  dimensions.names = dimensions.names.map(nodeBeforeDevice)
  payload.result.labels = payload.result.labels.map(nodeBeforeDevice)
}

const renderTable = async (
  designFlavour,
  tableCellDrilldown = true,
  extraAttributes = {},
  regroup
) => {
  const payload = JSON.parse(JSON.stringify(tableFixture[0]))
  const dimensions = payload.view.dimensions
  dimensions.labels = {
    device: dimensions.ids.map(id => [id.split(",")[1]]),
    device_alias: dimensions.ids.map(id => [`Disk ${id.split(",")[1]}`]),
  }
  regroup?.(payload)
  const { chart, sdk } = makeTestChart({
    mockData: payload,
    attributes: {
      contextScope: ["disk.io", "disk.ops", "disk.await", "disk.util"],
      chartLibrary: "table",
      tableColumns: ["context", "dimension"],
      groupByLabelDisplay: { device: ["device_alias"] },
      tableCellDrilldown,
      designFlavour,
      ...extraAttributes,
    },
  })
  const clicks = []
  const rowClicks = []
  sdk.on("tableCellClick", (source, target) => clicks.push([source, target]))
  sdk.on("tableRowClick", (source, target) => rowClicks.push([source, target]))
  await act(async () => chart.fetch())
  const { user } = renderWithChart(<TableChart />, { chart })
  const row = (await screen.findAllByText("lab-cloud-unpaid"))
    .map(node => node.closest('[data-testid^="netdata-table-row"]'))
    .find(row => row?.textContent.includes("Disk sda"))
  const cell = within(row).getByTestId("netdata-table-cell-valuedisk_io_reads")
  return { chart, clicks, rowClicks, row, cell, user, nodeId: payload.summary.nodes[0].nd }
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

  it("opens all charts of the row from its name with pointer or keyboard", async () => {
    const { chart, clicks, rowClicks, row, user, nodeId } = await renderTable(flavour, true, {
      tableRowDrilldown: true,
    })
    const button = within(row).getByRole("button", { name: /^Open charts for .*Disk sda/i })
    const expected = [chart, { nodeId, labels: { device: "sda" } }]

    await user.click(button)
    expect(rowClicks).toEqual([expected])
    expect(clicks).toEqual([])

    button.focus()
    await user.keyboard("{Enter}")
    expect(rowClicks).toEqual([expected, expected])
  })

  it("keeps the name read-only while only the metric drilldown is enabled", async () => {
    const { rowClicks, row, cell } = await renderTable(flavour)

    expect(within(cell).queryByRole("button", { name: /disk.io.*Disk sda/i })).not.toBeNull()
    expect(within(row).queryByRole("button", { name: /^Open charts for/i })).toBeNull()
    expect(rowClicks).toEqual([])
  })

  it("opens the row from its name without making the metric cells clickable", async () => {
    const { clicks, rowClicks, row, cell, user } = await renderTable(flavour, false, {
      tableRowDrilldown: true,
    })

    expect(within(cell).queryByRole("button")).toBeNull()
    await user.click(within(row).getByRole("button", { name: /^Open charts for .*Disk sda/i }))
    expect(rowClicks).toHaveLength(1)
    expect(clicks).toEqual([])
  })

  it("puts the row action on the label it targets when another column comes first", async () => {
    const { rowClicks, row, user, nodeId } = await renderTable(
      flavour,
      false,
      { tableRowDrilldown: true },
      groupNodeBeforeDevice
    )
    const button = within(row).getByRole("button", { name: /^Open charts for/i })

    expect(within(button).queryByText("Disk sda")).not.toBeNull()
    expect(within(button).queryByText("lab-cloud-unpaid")).toBeNull()
    await user.click(button)
    expect(rowClicks.map(([, target]) => target)).toEqual([{ nodeId, labels: { device: "sda" } }])
  })

  it("keeps the metric and name read-only when drilldown is disabled", async () => {
    const { clicks, rowClicks, row, cell, user } = await renderTable(flavour, false)

    expect(within(cell).queryByRole("button")).toBeNull()
    expect(within(row).queryByRole("button", { name: /^Open charts for/i })).toBeNull()
    await user.click(cell)
    expect(clicks).toEqual([])
    expect(rowClicks).toEqual([])
  })

  it("titles a grouped label column without changing its id", async () => {
    const titled = await renderTable(flavour, true, { groupByLabelTitles: { device: "Disk" } })
    expect(titled.chart.getAttribute("groupByLabelTitles")).toEqual({ device: "Disk" })
    expect(screen.getAllByText("Disk").length).toBeGreaterThan(0)
    expect(screen.queryByText("Label:device")).toBeNull()
    expect(
      titled.row.querySelector('[data-testid^="netdata-table-cell-labelLabel:device"]')
    ).not.toBeNull()
  })
})
