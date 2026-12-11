import { makeTestChart } from "@jest/testUtilities"
import makeHeatPayload from "../../../fixtures/makeHeatPayload"
import groupBoxes from "./index"

const emptyPayload = () => {
  const payload = makeHeatPayload({ groups: [{ id: "a", count: 2 }] })
  payload.result = { labels: ["time"], data: [], point: payload.result.point }
  return payload
}

describe("groupBoxes chart library", () => {
  it("drops stale labels and row data when the payload becomes empty", async () => {
    const { sdk, chart } = makeTestChart({ attributes: { chartLibrary: "groupBoxes" } })
    chart.doneFetch(makeHeatPayload({ groups: [{ id: "a", count: 2 }] }))
    await new Promise(resolve => setTimeout(resolve, 0))

    const instance = groupBoxes(sdk, chart)
    instance.mount()
    expect(instance.getGroupBox().labels.length).toBeGreaterThan(1)
    expect(instance.getGroupBoxRowData()).not.toBeNull()

    chart.doneFetch(emptyPayload())
    await new Promise(resolve => setTimeout(resolve, 0))
    chart.trigger("finishFetch")

    expect(instance.getGroupBox().data).toEqual([])
    expect(instance.getGroupBox().labels).toEqual([])
    expect(instance.getGroupBoxRowData()).toBeNull()
    instance.unmount()
  })
})
