const WORD = /[\p{L}\p{M}\u00AD]+(?:[-'’][\p{L}\p{M}\u00AD]+)*/gu
const SLACK = 4 // px around a word that still count as touching it

function caretAt(doc, x, y) {
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y)
    return p && { node: p.offsetNode, offset: p.offset }
  }
  const r = doc.caretRangeFromPoint?.(x, y)
  return r && { node: r.startContainer, offset: r.startOffset }
}

/** The word under a point in a book page, or null for margins and gaps. */
export function wordAt(doc, x, y) {
  const caret = caretAt(doc, x, y)
  if (caret?.node.nodeType !== 3) return null
  const text = caret.node.data
  for (const match of text.matchAll(WORD)) {
    const start = match.index
    const end = start + match[0].length
    if (caret.offset < start || caret.offset > end) continue
    const range = doc.createRange()
    range.setStart(caret.node, start)
    range.setEnd(caret.node, end)
    const rect = [...range.getClientRects()].find(
      (r) => x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top - SLACK && y <= r.bottom + SLACK)
    if (!rect) continue
    const sentenceStart = /(?:^|[.!?:…]["»«“”‘’)]*)\s*["»«„“‚‘(–—-]*\s*$/u.test(text.slice(0, start))
    return { word: match[0], range, rect, sentenceStart }
  }
  return null
}
