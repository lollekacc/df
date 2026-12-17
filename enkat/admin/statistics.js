export const brands = ['Telia', 'Tele2', 'Telenor', 'Tre', 'Comviq', 'Halebop', 'Hallon', 'Vimla', 'Fello',
  'Chilimobil', 'Bredband2', 'Lycamobile', 'Katshing', 'Fibio', 'Sappa']
const names = new Map(brands.map(brand => [brand.toLowerCase(), brand]))
names.set('3', 'Tre')

export function mentions(rows, suggestions) {
  const counts = new Map([...brands, ...suggestions, 'Övriga svar'].map(name => [name, 0]))
  for (const { value, count } of rows) {
    const text = value.toLocaleLowerCase('sv-SE').trim().replace(/[.!?]+$/, '').replace(/\btele\s+2\b/g, 'tele2')
    const matched = new Set()
    for (const item of text.split(/[,;:/&+|\n]|\b(?:och|eller|samt)\b/u)) {
      const words = item.match(/[\p{L}\p{N}]+/gu) || []
      const onlyNames = words.every(word => names.has(word))
      for (const word of words) {
        const name = names.get(word)
        if (name && (name !== 'Tre' || onlyNames)) matched.add(name)
      }
    }
    if (!matched.size) matched.add(suggestions.find(s => s.toLowerCase() === text) || 'Övriga svar')
    for (const name of matched) counts.set(name, counts.get(name) + count)
  }
  return [...counts].filter(([, n]) => n).sort((a, b) => b[1] - a[1])
}

export function distribution(rows, options) {
  const counts = new Map(options.map(label => [label, 0]))
  let earlier = 0
  for (const { value, count } of rows) {
    if (counts.has(value)) counts.set(value, counts.get(value) + count)
    else earlier += count
  }
  if (earlier) counts.set('Tidigare svarsalternativ', earlier)
  return [...counts]
}
