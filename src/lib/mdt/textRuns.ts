// ABOUTME: Splits an MDT text object's words into runs, each in the inline colour it is drawn in.
// ABOUTME: The rules are those of MDT's own parser, so a text reads here as it does in game.

/** Consecutive characters of one colour. With no `color`, the text's own colour applies. */
export interface TextRun {
  text: string
  /** Six hex digits, in lower case and without a hash. */
  color?: string
  /** What stands between the braces, when the run is one icon tag. `text` then holds the whole tag. */
  tag?: string
}

/**
 * In order: a colour code, its alpha skipped; the end of a colour; an escaped pipe; an icon tag;
 * anything up to the next pipe or brace; a lone pipe or brace, which is text.
 */
const TOKEN = /\|c[0-9a-fA-F]{2}([0-9a-fA-F]{6})|(\|r)|(\|\|)|\{([^{}|]+)\}|[^|{]+|[|{]/g

/**
 * A text's runs, as `parseRichText` reads them (`Modules/PresetText.lua:91-125`): one current
 * colour and no stack, so a code inside another replaces it and the first `|r` clears it.
 *
 * `||` shows as `|`: it is how the game's edit box stores a pipe somebody typed. An icon tag such
 * as `{skull}` is a run of its own, whose words stay in `text` as written and in `tag` without the
 * braces: `readIconTag` says what it stands for, and a tag it does not know stays text.
 */
export function parseTextRuns(text: string): TextRun[] {
  const runs: TextRun[] = []
  let color: string | undefined
  for (const [token, opened, closed, pipe, tag] of text.matchAll(TOKEN)) {
    if (opened) color = opened.toLowerCase()
    else if (closed) color = undefined
    else if (tag) runs.push(color ? { text: token, color, tag } : { text: token, tag })
    else {
      const shown = pipe ? '|' : token
      const last = runs[runs.length - 1]
      if (last && last.color === color && !last.tag) last.text += shown
      else runs.push(color ? { text: shown, color } : { text: shown })
    }
  }
  return runs
}

/** Whether anything of a text shows: spaces and colour codes alone do not, as in MDT
    (`Modules/PresetText.lua:167-172`). A tag alone shows, since it is text. */
export function hasVisibleText(text: string): boolean {
  return parseTextRuns(text).some((run) => /\S/.test(run.text))
}
