const removeMiddleVowels = word => {
  if (/\d/.test(word) || word.length < 4) return word

  const middle = word.substring(1, word.length - 1)
  return [word.charAt(0), middle.replace(/([aeiou])/gi, ""), word.charAt(word.length - 1)].join("")
}

const removeDuplicateLetters = word => word.replace(/(\w)\1+/g, "$1")

const ellipsisInMiddle = (text, length) => {
  const partLength = Math.floor((text.length - length) / 2)
  const prefix = text.substring(0, partLength)
  const suffix = text.substring(text.length - partLength)

  return `${prefix}...${suffix}`
}

const ellipsisToLength = (text, maxLength) => {
  const kept = Math.max(0, maxLength - 3)
  const prefixLength = Math.ceil(kept / 2)
  const suffixLength = Math.floor(kept / 2)

  return `${text.substring(0, prefixLength)}...${text.substring(text.length - suffixLength)}`
}

const replaceIfNeeded = (text, func, ...args) => {
  if (!text) return ""

  return text.replace(/([\w\d].+?)([\s-_@])([\w\d].+)+?/, (_, word, sep, word2) => {
    return `${func(word, ...args)}${sep}${replaceIfNeeded(word2, func, ...args)}`
  })
}

const shorten = (string, round = 0) => {
  if (!string || typeof string !== "string") return string

  switch (round) {
    case 0:
      return string.trim()
    case 1:
      return replaceIfNeeded(string, removeDuplicateLetters)
    case 2:
      return replaceIfNeeded(string, removeMiddleVowels)
    default:
      return ellipsisInMiddle(string, round)
  }
}

export const shortForLength = (string, maxLength = 30) => {
  if (!string || typeof string !== "string") return string

  let round = 0

  while (string.length > maxLength) {
    if (round > 2) return ellipsisToLength(string, maxLength)

    string = shorten(string, round)
    round = round + 1
  }

  return string
}

export const shortenToWidth = (text, contentWidth, containerWidth) => {
  if (!text || contentWidth <= 0 || contentWidth <= containerWidth) return text

  const targetChars = Math.max(3, Math.floor(text.length * (containerWidth / contentWidth)))

  return shortForLength(text, targetChars)
}

export default shorten
