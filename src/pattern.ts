const motifs: Record<string, string> = {
  vichy:
    '<path fill="#efb839" opacity=".5" d="M0 0H48V96H0Z"/><path fill="#efb839" opacity=".5" d="M0 0H96V48H0Z"/>',
  rayas: '<path fill="#c5362a" d="M0 0H96V48H0Z"/>',
  lunares:
    '<rect width="96" height="96" fill="#56382f"/><g fill="white"><circle cx="24" cy="24" r="9"/><circle cx="72" cy="72" r="9"/></g>',
}
export function printPattern(id: string) {
  if (!Object.hasOwn(motifs, id)) return null
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="2880" height="2880" viewBox="0 0 2880 2880"><defs><pattern id="tile" width="96" height="96" patternUnits="userSpaceOnUse"><rect width="96" height="96" fill="#fffef8"/>' +
    motifs[id] +
    '</pattern></defs><rect width="2880" height="2880" fill="url(#tile)"/></svg>'
  return svg
}
