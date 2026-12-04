const nodeOfInstance = id => id.slice(id.lastIndexOf("@") + 1)

const getInstanceTarget = (item, value) => {
  const { node } = item.groupedBy
  const id = value.includes("@") ? value : node && `${value}@${node}`

  return id ? { kind: "instance", id, value: id, nodeId: nodeOfInstance(id) } : null
}

const getRowTarget = (item, levels, labelKeys) => {
  const level = levels[item.level]
  const value = item.groupedBy?.[level]
  if (!value) return null

  const target =
    level === "instance"
      ? getInstanceTarget(item, value)
      : level === "node" || level === "dimension"
        ? { kind: level, id: value, value }
        : level === "label" && labelKeys.length === 1
          ? { kind: "label", labelKey: labelKeys[0], id: value, value }
          : null

  return target && { ...target, name: item.label }
}

export default getRowTarget
