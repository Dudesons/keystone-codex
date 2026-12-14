// ABOUTME: Declares the mapCards plugin's virtual module to TypeScript, which cannot see it.
// ABOUTME: Each dungeon with a committed map, mapped to the URL of its card-sized image.

declare module 'virtual:map-cards' {
  const cards: Record<string, string>
  export default cards
}
