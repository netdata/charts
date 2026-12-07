import { makeTestChart } from "@jest/testUtilities"
import { getWeightsRequestKey, weightsRequestAttributes } from "./weightsRequest"

const probe = value => {
  if (Array.isArray(value)) return [...value, "probe"]
  if (typeof value === "number") return value + 7
  if (typeof value === "string") return `${value}-probe`
  if (typeof value === "boolean") return !value
  if (value && typeof value === "object") return { ...value, probe: ["probe"] }
  return ["probe"]
}

const keyInputs = chart =>
  Object.keys(chart.getAttributes()).filter(name => {
    const value = chart.getAttribute(name)
    if (typeof value === "function") return false

    const before = getWeightsRequestKey(chart)
    chart.setAttribute(name, probe(value))
    const after = getWeightsRequestKey(chart)
    chart.setAttribute(name, value)

    return before !== after
  })

describe("weights request", () => {
  it.each([
    ["cloud", false],
    ["agent", true],
  ])("lists every %s chart attribute that changes the request", (_, agent) => {
    const { chart } = makeTestChart({ attributes: { agent, after: -900, before: 0 } })

    const unlisted = keyInputs(chart).filter(name => !weightsRequestAttributes.includes(name))

    expect(unlisted).toEqual([])
  })

  it("keeps the key of a live window while time passes", () => {
    const { chart } = makeTestChart({ attributes: { after: -900, before: 0 } })
    const key = getWeightsRequestKey(chart)

    chart.updateAttributes({ fetchStartedAt: Date.now() + 5000, renderedAt: Date.now() + 5000 })

    expect(getWeightsRequestKey(chart)).toBe(key)
  })

  it("uses the request's own live anchor when one is given", () => {
    const { chart } = makeTestChart({ attributes: { after: -900, before: 0 } })

    expect(getWeightsRequestKey(chart, { liveRequestBefore: 1000 })).not.toBe(
      getWeightsRequestKey(chart, { liveRequestBefore: 2000 })
    )
  })
})
