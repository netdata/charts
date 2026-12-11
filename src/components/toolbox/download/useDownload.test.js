import { makeTestChart } from "@jest/testUtilities"
import { convertToCSV, getChartFilename } from "./useDownload"

describe("useDownload", () => {
  it("quotes cells that contain commas, quotes or newlines", () => {
    expect(convertToCSV([["1,235", 'a "b"', "x\ny", "plain", null]])).toBe(
      '"1,235","a ""b""","x\ny",plain,-\n'
    )
  })

  it("replaces every dot in the context filename", () => {
    const { chart } = makeTestChart({ attributes: { name: "", contextScope: ["system.cpu.load"] } })

    expect(getChartFilename(chart)).toBe("system_cpu_load")
  })
})
