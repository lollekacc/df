export const checklist = [
  { title: 'Täckning', question: 'Hur är täckningen där du bor, jobbar och reser?' },
  { title: 'Surf utomlands', question: 'Hur mycket surf ingår i länderna du besöker?' },
  { title: 'Utlandssamtal', question: 'Vad kostar det att ringa till och från utlandet?' },
  { title: 'Pris', question: 'Vad blir månadskostnaden med och utan rabatt? Tillkommer några avgifter?' },
  { title: 'Flera abonnemang', question: 'Lönar det sig att samla familjens abonnemang hos samma operatör?' },
  { title: 'Streaming', question: 'Vilka streamingtjänster ingår och hur länge?' },
  { title: 'Bindningstid', question: 'Hur länge är du bunden och vilken uppsägningstid gäller?' },
  { title: 'Förmåner', question: 'Får du något extra när du tecknar abonnemanget, till exempel ett presentkort?' },
  { title: 'Samtal inom familjen', question: 'Kan ni ringa varandra utan extra kostnad?' }
]

export function checklistMessage() {
  const subject = 'Din checklista inför nästa abonnemangsköp'
  const rows = checklist.map(({ title, question }, index) => (index + 1) + '. ' + title + ' – ' + question)
  return { subject, text: [subject, ...rows, 'Dealett'].join('\r\n\r\n') }
}

export function checklistDraft(email) {
  const { subject, text } = checklistMessage()
  const recipient = encodeURIComponent(email).replace('%40', '@')
  return 'mailto:' + recipient + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text)
}
