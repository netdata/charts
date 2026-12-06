import { makeTestChart } from "@jest/testUtilities"
import makeDefaultSDK from "@/makeDefaultSDK"
import { getChartDataRequest, getDataRequestKey } from "./dataRequest"

const probe = value => {
  if (Array.isArray(value)) return [...value, "probe"]
  if (typeof value === "number") return value + 7
  if (typeof value === "string") return `${value}-probe`
  if (typeof value === "boolean") return !value
  if (value && typeof value === "object") return { ...value, probe: { labels: { env: "prod" } } }
  return ["probe"]
}

const sentRequest = chart => JSON.stringify(getChartDataRequest(chart, { liveRequestBefore: 1000 }))

const unkeyedInputs = chart =>
  Object.keys(chart.getAttributes()).filter(name => {
    const value = chart.getAttribute(name)
    if (typeof value === "function") return false

    const request = sentRequest(chart)
    const key = getDataRequestKey(chart)
    chart.setAttribute(name, probe(value))
    const requestChanged = sentRequest(chart) !== request
    const keyChanged = getDataRequestKey(chart) !== key
    chart.setAttribute(name, value)

    return requestChanged && !keyChanged
  })

describe("data request key", () => {
  it.each([
    ["cloud", false],
    ["agent", true],
  ])("changes whenever a %s chart attribute changes the request", (_, agent) => {
    const { chart } = makeTestChart({
      attributes: {
        agent,
        after: -900,
        before: 0,
        locale: "en-US",
        containerWidth: 900,
        dimensionsScope: [],
        tier: 0,
        limit: 0,
        timeout: 0,
        unaligned: false,
        timeGroupOptions: 0,
        time_group_options: 0,
      },
    })

    expect(unkeyedInputs(chart)).toEqual([])
  })

  it("keeps the key of a live window while time passes", () => {
    const { chart } = makeTestChart({ attributes: { after: -900, before: 0, locale: "en-US" } })
    const key = getDataRequestKey(chart)

    chart.updateAttributes({ fetchStartedAt: Date.now() + 5000, renderedAt: Date.now() + 5000 })

    expect(getDataRequestKey(chart)).toBe(key)
  })

  it.each([
    ["cloud", false],
    ["agent", true],
  ])("refetches a %s chart exactly when its key changes", (_, agent) => {
    let calls = 0
    const sdk = makeDefaultSDK({ attributes: { locale: "en-US" } })
    const chart = sdk.makeChart({
      getChart: () => {
        calls++
        return new Promise(() => {})
      },
      attributes: {
        agent,
        after: -900,
        before: 0,
        selectedNodeLabelsFilter: ["env|prod"],
        nodesById: { "node-a": { labels: { env: "prod" } } },
      },
    })
    sdk.appendChild(chart)
    chart.fetch()

    const mismatched = Object.keys(chart.getAttributes()).filter(name => {
      const value = chart.getAttribute(name)
      if (typeof value === "function") return false

      const key = getDataRequestKey(chart)
      const fetched = calls
      chart.setAttribute(name, probe(value))
      chart.fetch()
      const refetched = calls > fetched
      const keyChanged = getDataRequestKey(chart) !== key
      chart.setAttribute(name, value)
      chart.fetch()

      return refetched !== keyChanged
    })

    expect(mismatched).toEqual([])
    expect(chart.getAttribute("dataRequestKey")).toBe(getDataRequestKey(chart))
    chart.destroy()
  })
})
