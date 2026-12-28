import makeNode from "./makeNode"

export default ({ sdk, parent, attributes } = {}) => {
  let node = makeNode({ sdk, parent, attributes })
  let children = []

  const appendChild = (node, { inherit = true } = {}) => {
    node.setParent(instance, { inherit })
    children.push(node)
    instance.trigger("nodeAdded", node)
    sdk.trigger("nodeAdded", instance, node)
    instance.trigger(`${node.type}Added`, node)
    sdk.trigger(`${node.type}Added`, instance, node)
  }

  const removeChild = id => {
    const removed = children.find(n => n.getId() === id)
    children = children.filter(n => n.getId() !== id)
    if (!removed) return

    instance.trigger("nodeRemoved", removed)
    sdk.trigger("nodeRemoved", instance, removed)
    instance.trigger(`${removed.type}Removed`, removed)
    sdk.trigger(`${removed.type}Removed`, instance, removed)
  }

  const getNode = (attributes, options, nodes = [instance]) => {
    let target
    nodes.some(child => {
      const match = child.match(attributes)

      if (!match && options?.inherit) return
      if (match) {
        target = child
        return true
      }

      if (child.type === "container") {
        target = child.getNode(attributes, options, children)
        if (target) return true
      }
    })

    return target
  }

  const getNodes = (attributes, options, nodes = null) => {
    const list = nodes ? children : [instance]
    nodes = nodes || []

    list.forEach(child => {
      const match = child.match(attributes)

      if (!match && options?.inherit) return
      if (match) nodes.push(child)

      if (child.type === "container") child.getNodes(attributes, options, nodes)
    })

    return nodes
  }

  const getApplicableNodes = (attributes, options) => {
    if (!node.match(attributes)) return [instance]

    const ancestor = node.getAncestor(attributes)
    if (!ancestor) return getNodes(attributes, options)

    return ancestor.getNodes(attributes, options)
  }

  const getChildren = () => children

  const colorsByGroupId = new Map()

  const getNextColor = (getNext, groupId, id) => {
    if (!colorsByGroupId.has(groupId)) colorsByGroupId.set(groupId, new Map())

    const byId = colorsByGroupId.get(groupId)

    if (byId.has(id)) return byId.get(id)

    const chartColor = getNext(byId.size)

    byId.set(id, chartColor)

    return chartColor
  }

  const destroy = () => {
    if (!node) return

    node.destroy()
    children.forEach(node => node.destroy())
    children = []
    colorsByGroupId.clear()
    setTimeout(() => (node = null), 2000)
  }

  node.type = "container"
  node.getApplicableNodes = getApplicableNodes

  node.onAttributeChange("valueFocusDefault", (value, prevValue) =>
    children.forEach(child => {
      if (child.getAttribute("valueFocusDefault") === prevValue)
        child.updateAttribute("valueFocusDefault", value)
    })
  )

  const instance = {
    ...node,
    destroy,
    appendChild,
    removeChild,
    getNode,
    getNodes,
    getChildren,
    getNextColor,
    getRoot: () => sdk.getRoot(),
  }

  return instance
}
