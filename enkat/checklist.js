export const checklist = [
  { title: 'Täckning', question: 'Hur är täckningen där du bor, jobbar och reser?' },
  { title: 'Villkor utomlands', items: [
    { title: 'Surf utomlands', question: 'Hur mycket surf ingår i länderna du besöker?' },
    { title: 'Utlandssamtal', question: 'Vad kostar det att ringa till och från utlandet?' }
  ] },
  { title: 'Pris', question: 'Vad blir månadskostnaden med och utan rabatt? Tillkommer några avgifter?' },
  { title: 'Flera abonnemang', question: 'Lönar det sig att samla familjens abonnemang hos samma operatör?' },
  { title: 'Streaming', question: 'Vilka streamingtjänster ingår och hur länge?' },
  { title: 'Bindningstid', question: 'Hur länge är du bunden och vilken uppsägningstid gäller?' },
  { title: 'Förmåner', question: 'Får du något extra när du tecknar abonnemanget, till exempel ett presentkort?' },
  { title: 'Samtal inom familjen', question: 'Kan ni ringa varandra utan extra kostnad?' }
]

export function checklistMessage(checked) {
  const subject = 'Din checklista inför nästa abonnemangsköp'
  let index = 0
  const line = item => (checked[index++] ? '☑ ' : '☐ ') + item.title + ' – ' + item.question
  const rows = checklist.map(item => item.items
    ? [item.title, ...item.items.map(line)].join('\r\n')
    : line(item))
  return { subject, text: [subject, ...rows, 'Dealett'].join('\r\n\r\n') }
}

export function checklistDraft(email, checked) {
  const { subject, text } = checklistMessage(checked)
  const recipient = encodeURIComponent(email).replace('%40', '@')
  return 'mailto:' + recipient + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text)
}
