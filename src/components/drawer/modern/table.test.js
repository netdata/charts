import { waitFor } from "@testing-library/react"
import { makeTestChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import { valueString } from "../valueFormat"
import { getCsvName, makeCsvBulkActions } from "./table"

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

    expect(getCsvName(chart, "drill-down")).toBe("cpu-drill-down")
    expect(getCsvName(chart)).toBe("cpu")
  })

  it("names the file after the context when the chart has no name", async () => {
    const chart = await makeChart({ name: "" })

    expect(getCsvName(chart)).toBe("system_cpu")
  })

  it("replaces every dot of the context in the file name", async () => {
    const chart = await makeChart({ name: "", contextScope: ["disk.io.read"] })

    expect(getCsvName(chart)).toBe("disk_io_read")
  })

  it("downloads with the name of the file", async () => {
    const chart = await makeChart({ name: "cpu" })
    const downloadCsv = name => () => `${name}.csv`

    const { download } = makeCsvBulkActions(chart, { suffix: "drill-down", downloadCsv })

    expect(download.handleAction()).toBe("cpu-drill-down.csv")
  })

  it("prepares the rows before the file is written", async () => {
    const chart = await makeChart({ name: "cpu" })
    let prepared = false
    const prepare = async () => {
      await Promise.resolve()
      prepared = true
    }
    const downloadCsv = () => () => prepared

    const { download } = makeCsvBulkActions(chart, { prepare, downloadCsv })

    expect(await download.handleAction()).toBe(true)
  })

  it("offers the download without a selection", async () => {
    const chart = await makeChart()

    expect(makeCsvBulkActions(chart).download).toMatchObject({
      alwaysEnabled: true,
      tooltipText: "Download as CSV",
    })
  })
})
