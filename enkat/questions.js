const likelihood = ['Mycket sannolikt', 'Ganska sannolikt', 'Ganska osannolikt', 'Mycket osannolikt', 'Vet inte']

export const questions = [
  {
    id: 'difficulty',
    title: 'Hur enkelt eller svårt tycker du att det är att jämföra mobilabonnemang från olika operatörer?',
    options: ['Mycket enkelt', 'Ganska enkelt', 'Varken enkelt eller svårt', 'Ganska svårt', 'Mycket svårt', 'Jag har aldrig jämfört']
  },
  {
    id: 'operators',
    title: 'Vilka mobiloperatörer skulle du vilja kunna jämföra på Dealett?',
    hint: 'Skriv en eller flera. Du kan också välja ett av svaren nedan.',
    suggestions: ['Ingen särskild', 'Vet inte'],
    maxLength: 200
  },
  {
    id: 'intent',
    title: 'Om du skulle byta mobilabonnemang, hur sannolikt är det att du skulle använda Dealett för att jämföra alternativen innan du bestämmer dig?',
    options: likelihood
  },
  {
    id: 'switch',
    title: 'Hur sannolikt är det att du byter mobiloperatör inom de närmaste 12 månaderna?',
    options: likelihood
  },
  {
    id: 'channel',
    title: 'Var skulle du helst teckna ett nytt mobilabonnemang?',
    hint: 'Tänk dig att du får samma abonnemang till samma pris och med samma villkor på båda ställena.',
    options: ['Direkt hos operatören', 'Via Dealett', 'Det spelar ingen roll', 'Jag skulle inte teckna något av dem', 'Vet inte']
  },
  {
    id: 'gift',
    title: 'Skulle ett presentkort göra dig mer eller mindre benägen att välja Dealett?',
    hint: 'Tänk dig samma erbjudande igen, men med ett presentkort om du tecknar via Dealett. Det här är ett exempel, inget erbjudande.',
    options: ['Mycket mer benägen', 'Lite mer benägen', 'Det skulle inte påverka mitt val', 'Lite mindre benägen', 'Mycket mindre benägen', 'Vet inte']
  },
  {
    id: 'feedback',
    title: 'Har du några förslag eller är det något du känner dig tveksam till?',
    hint: 'Skriv gärna vad du skulle vilja ändra eller veta mer om. Utelämna personuppgifter.',
    optional: true,
    maxLength: 800
  }
]
