// ABOUTME: Rewrites the byte-string value after every occurrence of a key inside MDT's CBOR, in place:
// ABOUTME: the surgical anonymisation the export fixtures need, apart from the script so it can be tested.

/** CBOR header for a byte string (major 2), the way the game emits them. */
export function byteStringHeader(length) {
  if (length < 24) return Buffer.from([0x40 | length])
  if (length < 0x100) return Buffer.from([0x58, length])
  if (length < 0x10000) return Buffer.from([0x59, length >> 8, length & 0xff])
  throw new Error('string too long for this patch')
}

/**
 * Replaces the byte-string value after every occurrence of `key`'s bytes in `buffer`.
 * `replacement(n, count)` gives the value for the n-th occurrence, counted from 1, of `count`. Returns
 * the patched buffer and the values replaced, in order. Every other byte stays the one the game wrote:
 * decoding and re-encoding with our own encoder would make the codec tests compare our code to itself.
 */
export function patchStrings(buffer, key, replacement) {
  const keyBytes = Buffer.concat([byteStringHeader(key.length), Buffer.from(key, 'utf8')])
  const found = []
  for (let at = buffer.indexOf(keyBytes); at !== -1; at = buffer.indexOf(keyBytes, at + keyBytes.length)) {
    found.push(at)
  }
  const replaced = []
  let out = buffer
  // From the last occurrence back, so that a value changing length never moves one still to patch.
  for (let i = found.length - 1; i >= 0; i--) {
    const valueAt = found[i] + keyBytes.length
    const head = out[valueAt]
    if (head >> 5 !== 2) throw new Error(`the '${key}' value is not a byte string (major ${head >> 5})`)
    let oldLength = head & 0x1f
    let valueStart = valueAt + 1
    if (oldLength === 24) {
      oldLength = out[valueAt + 1]
      valueStart = valueAt + 2
    } else if (oldLength > 24) {
      throw new Error('string length not handled by this patch')
    }
    replaced.unshift(out.subarray(valueStart, valueStart + oldLength).toString('utf8'))
    const bytes = Buffer.from(replacement(i + 1, found.length), 'utf8')
    out = Buffer.concat([out.subarray(0, valueAt), byteStringHeader(bytes.length), bytes, out.subarray(valueStart + oldLength)])
  }
  return { buffer: out, replaced }
}
