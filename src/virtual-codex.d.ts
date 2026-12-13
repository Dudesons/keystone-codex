// ABOUTME: Declares the codexData plugin's virtual modules to TypeScript, which cannot see them.
// ABOUTME: Typed unknown: they are generated data, cast where they are read, like the JSON in data.ts.

declare module 'virtual:codex/*' {
  const value: unknown
  export default value
}
