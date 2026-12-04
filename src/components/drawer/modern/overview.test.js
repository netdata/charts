import { useState } from "react"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { makePayload, makeWave } from "../../../../fixtures/makeWavePayload"
import { PeakCell, RelatedResults } from "./overview"

const payloadWith = rate =>
  makePayload({
    context: "anomaly.cpu",
    title: "CPU",
    unit: "percentage",
    dimensions: [
      {
        id: "user",
        values: makeWave({ center: 50, amplitude: 30 }),
        anomalyRates: Array.from({ length: 97 }, (_, index) => (index === 40 ? rate : 0)),
      },
    ],
  })

const Parent = () => {
  const [count, setCount] = useState(0)

  return (
    <>
      <button onClick={() => setCount(count + 1)}>{`rerender ${count}`}</button>
      <PeakCell range={null} scope="window" />
    </>
  )
}

const startADayEarlier = payload => {
  payload.result.data[0][0] -= 24 * 60 * 60 * 1000
  return payload
}

const renderPeakCell = async (rate, { spanDays = false } = {}) => {
  const { chart } = makeTestChart({ attributes: { designFlavour: "modern", locale: "en-US" } })
  const payload = payloadWith(rate)
  chart.doneFetch(spanDays ? startADayEarlier(payload) : payload)
  await waitFor(() => expect(chart.getPayload().all.length).toBeGreaterThan(0))

  renderWithChart(<Parent />, { chart })
  return { chart }
}

describe("Overview peak cell", () => {
  it("shows the anomaly peak when an anomaly exists", async () => {
    await renderPeakCell(60)

    const cell = screen.getByTestId("drawer-overview-peak")
    expect(cell).toHaveTextContent("Anomalies")
    expect(cell).toHaveTextContent("60.0%")
    expect(cell).not.toHaveTextContent("Highest single dimension")
  })

  it("shows an anomaly rate under 1% with the shared one-decimal format", async () => {
    await renderPeakCell(0.954)

    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent("1.0%")
  })

  it("counts anomalous periods with the shared plural", async () => {
    await renderPeakCell(60)

    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent(
      "1 anomalous period in this window"
    )
  })

  it("dates the peak when the window spans days", async () => {
    const { chart } = await renderPeakCell(60, { spanDays: true })
    const at = new Date(chart.getPayload().all[40][0])

    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent(
      `peak at ${chart.formatDate(at)} ${chart.formatTime(at)}`
    )
  })

  it("leaves the date out when the window is within a day", async () => {
    const { chart } = await renderPeakCell(60)
    const at = new Date(chart.getPayload().all[40][0])

    expect(screen.getByTestId("drawer-overview-peak")).not.toHaveTextContent(chart.formatDate(at))
  })

  it("shows the highest dimension when there is no anomaly", async () => {
    await renderPeakCell(0)

    expect(screen.getByTestId("drawer-overview-peak")).toHaveTextContent("Highest single dimension")
  })

  it("keeps the same reading when the parent re-renders", async () => {
    await renderPeakCell(0)
    const reading = screen.getByTestId("drawer-overview-peak").textContent

    await userEvent.click(screen.getByRole("button", { name: /rerender/ }))
    await screen.findByRole("button", { name: "rerender 1" })

    expect(screen.getByTestId("drawer-overview-peak").textContent).toBe(reading)
  })
})

const weights = result => ({
  request: { aggregations: { metrics: [{ group_by: ["node", "context", "dimension"] }] } },
  v_schema: { items: [{ name: "weight" }, { name: "timeframe" }, { name: "baseline" }] },
  result,
})

const weightRow = (context, now, baseline) => ({
  id: `node,${context},used`,
  nm: `node,${context},used`,
  v: [
    [0.001, 0.001, 0.001, 0.001, 1],
    [now, now, now, now, 1, 0],
    [baseline, baseline, baseline, baseline, 1, 0],
  ],
})

const renderRelated = async result => {
  const originalFetch = global.fetch
  global.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(weights(result)) })
  const { chart } = makeTestChart({
    attributes: {
      designFlavour: "modern",
      locale: "en-US",
      agent: true,
      host: "http://localhost:19999",
    },
  })
  renderWithChart(<RelatedResults />, { chart })
  return () => {
    global.fetch = originalFetch
  }
}

describe("Overview changed the most", () => {
  it("lists a metric that dropped from 10 to 0 as -100.0%", async () => {
    const restore = await renderRelated([weightRow("disk.io", 0, 10)])

    try {
      const cell = screen.getByTestId("drawer-overview-related")
      await waitFor(() => expect(cell).toHaveTextContent("disk.io"))
      expect(cell).toHaveTextContent("−100.0%")
      expect(cell).not.toHaveTextContent("No metric changed noticeably")
    } finally {
      restore()
    }
  })

  it("says nothing changed when the only result has no baseline", async () => {
    const restore = await renderRelated([weightRow("disk.io", 4, 0)])

    try {
      const cell = screen.getByTestId("drawer-overview-related")
      await waitFor(() => expect(cell).toHaveTextContent("No metric changed noticeably"))
    } finally {
      restore()
    }
  })
})
