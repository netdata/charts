import { screen, waitFor } from "@testing-library/react"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import { valueString } from "../valueFormat"
import DrawerTable, { makeCsvBulkActions } from "./table"

const makeChart = async attributes => {
  const { chart } = makeTestChart({
    attributes: { designFlavour: "modern", locale: "en-US", ...attributes },
  })
  chart.doneFetch(
    makePayload({
      context: "system.cpu",
      title: "CPU",
      unit: "percentage",
      dimensions: [{ id: "user", values: makeWave({ center: 50, amplitude: 30 }) }],
    })
  )
  await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))
  return chart
}

const columns = [
  { id: "name", header: "Name", accessorKey: "name", headerString: () => "Name" },
  { id: "size", header: "Size", accessorKey: "size", headerString: () => "Size" },
]
const rows = [
  { id: "a", name: "alpha", size: 1 },
  { id: "b", name: "be,ta", size: 2 },
]

const readText = blob =>
  new Promise(resolve => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.readAsText(blob)
  })

const downloadFrom = async (chart, options, events = []) => {
  const originalCreate = window.URL.createObjectURL
  const blobs = []
  const fileNames = []
  const onClick = event => {
    event.preventDefault()
    fileNames.push(event.target.getAttribute("download"))
  }
  window.URL.createObjectURL = blob => {
    events.push("download")
    blobs.push(blob)
    return "blob:csv"
  }
  document.addEventListener("click", onClick)

  try {
    const { user, unmount } = renderWithChart(
      <DrawerTable
        dataColumns={columns}
        data={rows}
        getRowId={row => row.id}
        bulkActions={makeCsvBulkActions(chart, options)}
      />,
      { chart }
    )
    await user.click(await screen.findByRole("button", { name: "Download as CSV" }))
    await waitFor(() => expect(blobs).toHaveLength(1))
    unmount()
    return { fileName: fileNames[0], csv: await readText(blobs[0]) }
  } finally {
    document.removeEventListener("click", onClick)
    window.URL.createObjectURL = originalCreate
  }
}

describe("drawer table export", () => {
  it("writes a value with its unit", async () => {
    const chart = await makeChart()

    expect(valueString(chart, 12.5, { dimensionId: "user" })).toBe("12.5 %")
  })

  it("writes a dash alone when there is no value", async () => {
    const chart = await makeChart()

    expect(valueString(chart, null, { dimensionId: "user" })).toBe("-")
    expect(valueString(chart, undefined, { dimensionId: "user" })).toBe("-")
  })

  it("writes a dash alone when the value cannot be shown", async () => {
    const chart = await makeChart()

    expect(valueString(chart, 0, { dimensionId: "user", unit: "%", valueKey: "arp" })).toBe("-")
  })

  it("writes the given unit instead of the chart's", async () => {
    const chart = await makeChart()

    expect(
      valueString(chart, 12.345, { dimensionId: "user", unit: "pts", fractionDigits: 1 })
    ).toBe("12.3 pts")
  })

  it("names the file after the chart and the tab", async () => {
    const chart = await makeChart({ name: "cpu" })
    const tabbed = await downloadFrom(chart, { suffix: "drill-down" })
    const plain = await downloadFrom(chart)

    expect(tabbed.fileName).toBe("cpu-drill-down.csv")
    expect(plain.fileName).toBe("cpu.csv")
  })

  it("writes the rendered table as CSV", async () => {
    const chart = await makeChart({ name: "cpu" })

    const { csv } = await downloadFrom(chart)

    expect(csv).toBe('Name,Size\nalpha,1\n"be,ta",2\n')
  })

  it("prepares the rows before the file is written", async () => {
    const chart = await makeChart({ name: "cpu" })
    const steps = []
    const prepare = async () => {
      await Promise.resolve()
      steps.push("prepare")
    }

    const { csv } = await downloadFrom(chart, { prepare }, steps)

    expect(steps).toEqual(["prepare", "download"])
    expect(csv).toContain("alpha")
  })

  it("offers the download without a selection", async () => {
    const chart = await makeChart()

    expect(makeCsvBulkActions(chart).download).toMatchObject({
      alwaysEnabled: true,
      tooltipText: "Download as CSV",
    })
  })
})
