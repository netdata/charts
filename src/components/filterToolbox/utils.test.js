import { makeTestChart } from "@jest/testUtilities"
import { getStats } from "./utils"

describe("getStats", () => {
  it("keeps instance and metric counts finite when nothing was sampled", () => {
    const { chart } = makeTestChart()

    const stats = getStats(
      chart,
      { nm: "node", is: { qr: 0, sl: 0 }, ds: { qr: 2, sl: 0, ex: 0 } },
      {
        key: "nodes",
        props: {},
      }
    )

    expect(stats.instances).toBe(0)
    expect(stats.metrics).toBe(2)
  })
})
