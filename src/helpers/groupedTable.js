import groupBy from "lodash/groupBy"
import mapValues from "lodash/mapValues"
import { getGroupLabelDisplay, isDisplayValue } from "./groupLabelDisplay"

const splitParts = (id, groups, labels, index, node) => {
  const parts = id.split(",")
  if (parts.length === groups.length) return parts

  let offset = 0
  const result = []
  for (const group of groups) {
    const values = group.startsWith("label:") && labels?.[group.slice(6)]?.[index]
    const end = id.indexOf(",", offset)
    let value = id.slice(offset, end < 0 ? undefined : end)
    if (Array.isArray(values) && values.length === 1) value = values[0]
    if (group === "node" && node)
      value = groups.at(-1) === "node" ? id.slice(offset) : node.hostname || value
    if (!id.startsWith(value, offset)) return null
    result.push(value)
    offset += value.length
    if (offset < id.length && id[offset] !== ",") return null
    offset++
  }
  return offset === id.length + 1 ? result : null
}

const resolveNames = entries => {
  const byName = groupBy([...entries.values()], entry => entry.alias || entry.raw)
  const reserved = new Set(Object.keys(byName))

  const keys = [...entries.keys()].sort()
  for (const raw of keys) {
    const entry = entries.get(raw)
    const name = entry.alias || raw
    if (name === raw || byName[name].length === 1) {
      entry.name = name
      continue
    }

    const qualified = `${name} (${raw})`
    let candidate = qualified
    let suffix = 2
    while (reserved.has(candidate)) candidate = `${qualified} #${suffix++}`
    reserved.add(candidate)
    entry.name = candidate
  }

  for (const raw of keys) {
    const entry = entries.get(raw)
    if (!entry.alias || entry.alias === entry.name) continue
    const key = Array.from(raw)
    for (let length = Math.min(4, key.length); length <= key.length; length++) {
      const short = length === key.length ? raw : `…${key.slice(-length).join("")}`
      const label = `${short} · ${entry.alias}`
      if (reserved.has(label)) continue
      reserved.add(label)
      entry.legend = label
      break
    }
  }
}

const resolveNodeNames = nodes => {
  for (const duplicates of Object.values(groupBy([...nodes.values()], "alias"))) {
    if (duplicates.length < 2) continue
    const byIp = groupBy(duplicates, "ip")
    for (const entry of duplicates) {
      const { ip } = entry
      if (isDisplayValue(ip) && ip !== "unknown" && byIp[ip].length === 1)
        entry.alias = `${entry.alias} (${ip})`
    }
  }
  resolveNames(nodes)
}

export const makeGroupedTable = (view, display, nodeNameOf, nodeDetailsOf) => {
  const groups = view?.grouped || []
  const preferred = groups.flatMap((group, index) =>
    group.startsWith("label:") && display?.[group.slice(6)]?.length ? [index] : []
  )
  if (!preferred.length) return null

  const byId = new Map()
  const scopes = new Map()
  const nodes = new Map()
  const nodeIndex = groups.indexOf("node")
  const contextIndex = groups.indexOf("context")

  view.ids?.forEach((id, index) => {
    if (id === "OTHERS") return
    const parts = splitParts(id, groups, view.labels, index)
    if (!parts) return
    const node = parts[nodeIndex] || ""
    const names = new Map()

    preferred.forEach(part => {
      const scope = JSON.stringify([node, part])
      if (!scopes.has(scope)) scopes.set(scope, new Map())
      const entries = scopes.get(scope)
      const raw = parts[part]
      if (!entries.has(raw)) entries.set(raw, { raw })
      const entry = entries.get(raw)
      const alias = getGroupLabelDisplay(display, view, index, part)
      if (alias && (!entry.alias || alias < entry.alias)) entry.alias = alias
      names.set(part, entry)
    })

    const rawName = view.names?.[index] || id
    if (node && !nodes.has(node)) nodes.set(node, { raw: node, ...nodeDetailsOf?.(node) })
    const nodeDisplay = nodes.get(node)
    const nameParts =
      rawName === id ? parts : splitParts(rawName, groups, view.labels, index, nodeDisplay)
    if (nodeDisplay && !nodeDisplay.alias) {
      const name = nodeDisplay.hostname || nameParts?.[nodeIndex] || node
      nodeDisplay.alias = nodeNameOf?.(node, name) || name
    }
    byId.set(id, { parts, nameParts, names, node, nodeDisplay })
  })
  scopes.forEach(resolveNames)
  resolveNodeNames(nodes)
  const firstByName = new Map()
  for (const series of byId.values()) {
    if (!series.nodeDisplay) continue
    for (const [part, entry] of series.names) {
      const key = JSON.stringify([part, entry.name])
      const first = firstByName.get(key)
      if (!first) firstByName.set(key, entry)
      else if (first !== entry) {
        first.acrossNodes = true
        entry.acrossNodes = true
      }
    }
  }
  for (const series of byId.values()) {
    series.nodePrefix =
      series.nodeDisplay?.legend ||
      (preferred.some(part => series.names.get(part).acrossNodes) && series.nodeDisplay?.name)
    series.hasCompactLabel =
      !!series.nodePrefix || preferred.some(part => series.names.get(part).legend)
  }

  const columnGroups = (ids, columns) => {
    if (!columns.length) return ids
    const [column, ...remaining] = columns
    const part = groups.indexOf(column)
    const grouped = groupBy(ids, id => byId.get(id)?.parts[part] ?? id)
    return mapValues(grouped, group => columnGroups(group, remaining))
  }

  const rowTarget = series => {
    if (!series || preferred.some(part => !isDisplayValue(series.parts[part]))) return null
    const labels = Object.fromEntries(
      preferred.map(part => [groups[part].slice(6), series.parts[part]])
    )
    return { node: series.node, labels }
  }

  return {
    get: id => byId.get(id),
    rowTarget: id => rowTarget(byId.get(id)),
    target: id => {
      const series = byId.get(id)
      const target = rowTarget(series)
      const context = target && series.parts[contextIndex]
      return context ? { context, ...target } : null
    },
    matrix: (ids, columns) => {
      const rows = groupBy(ids, id => {
        const series = byId.get(id)
        return series
          ? JSON.stringify([series.node, ...preferred.map(part => series.names.get(part).name)])
          : id
      })
      return [
        rows,
        columnGroups(ids, columns),
        groups.filter(group => !columns.includes(group)),
        true,
      ]
    },
  }
}
