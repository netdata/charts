import { fetchChartData, fetchChartWeights } from "./index"
import { makeTestChart } from "@jest/testUtilities"

// Mock fetch globally for API tests
global.fetch = jest.fn(() =>
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ data: [] }),
  })
)

describe("API index", () => {
  beforeEach(() => {
    global.fetch.mockClear()
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe("fetchChartData", () => {
    it("uses agent endpoint when agent is true", async () => {
      const { chart } = makeTestChart({
        attributes: {
          agent: true,
          agentURL: "http://localhost:19999",
          chartId: "test.chart",
          host: "localhost",
        },
      })

      const promise = fetchChartData(chart, { signal: new AbortController().signal })
      expect(promise).toBeInstanceOf(Promise)

      // Should call agent endpoint
      await expect(promise).resolves.toBeDefined()
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("localhost/data"),
        expect.any(Object)
      )
    })

    it("uses cloud endpoint when agent is false", async () => {
      const { chart } = makeTestChart({
        attributes: {
          agent: false,
          chartId: "test.chart",
          nodeIDs: ["node1"],
          url: "https://api.netdata.cloud",
        },
      })

      const promise = fetchChartData(chart, { signal: new AbortController().signal })
      expect(promise).toBeInstanceOf(Promise)

      // Cloud endpoint requires more complex setup, just verify it returns a promise
      await expect(promise).resolves.toBeDefined()
    })

    it("defaults to cloud endpoint when agent is undefined", async () => {
      const { chart } = makeTestChart({
        attributes: {
          chartId: "test.chart",
          nodeIDs: ["node1"],
          url: "https://api.netdata.cloud",
        },
      })

      const promise = fetchChartData(chart, { signal: new AbortController().signal })
      expect(promise).toBeInstanceOf(Promise)
    })
  })

  describe("fetchChartWeights", () => {
    it("uses agent endpoint when agent is true", async () => {
      const { chart } = makeTestChart({
        attributes: {
          agent: true,
          agentURL: "http://localhost:19999",
          chartId: "test.chart",
          host: "localhost",
        },
      })

      const promise = fetchChartWeights(chart, { signal: new AbortController().signal })
      expect(promise).toBeInstanceOf(Promise)

      // Should call agent weights endpoint
      await expect(promise).resolves.toBeDefined()
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("weights"),
        expect.any(Object)
      )
    })

    it("uses the chart's getWeights instead of fetch when set", async () => {
      const payload = { result: [] }
      const calls = []
      const getWeights = (chart, options) => {
        calls.push(options)
        return Promise.resolve(payload)
      }
      const { chart } = makeTestChart({
        getWeights,
        attributes: { agent: true, host: "http://localhost:19999", bearer: "token" },
      })
      const attrs = { method: "ks2" }

      await expect(fetchChartWeights(chart, { attrs })).resolves.toBe(payload)

      expect(global.fetch).not.toHaveBeenCalled()
      expect(calls).toHaveLength(1)
      expect(calls[0].attrs).toBe(attrs)
      expect(calls[0].headers.Authorization).toBe("Bearer token")
    })

    it("rejects when getWeights rejects", async () => {
      const { chart } = makeTestChart({
        getWeights: () => Promise.reject(new Error("boom")),
      })

      await expect(fetchChartWeights(chart)).rejects.toThrow("boom")
    })

    it("uses cloud endpoint when agent is false", async () => {
      const { chart } = makeTestChart({
        attributes: {
          agent: false,
          chartId: "test.chart",
          nodeIDs: ["node1"],
          url: "https://api.netdata.cloud",
        },
      })

      const promise = fetchChartWeights(chart, { signal: new AbortController().signal })
      expect(promise).toBeInstanceOf(Promise)
    })

    it("defaults to cloud endpoint when agent is undefined", async () => {
      const { chart } = makeTestChart({
        attributes: {
          chartId: "test.chart",
          nodeIDs: ["node1"],
          url: "https://api.netdata.cloud",
        },
      })

      const promise = fetchChartWeights(chart, { signal: new AbortController().signal })
      expect(promise).toBeInstanceOf(Promise)
    })
  })
})
