export const questions = [
  {
    id: 'difficulty',
    title: 'Hur enkelt eller svårt tycker du att det är att jämföra mobilabonnemang från olika operatörer?',
    options: ['Mycket enkelt', 'Ganska enkelt', 'Varken enkelt eller svårt', 'Ganska svårt', 'Mycket svårt', 'Jag har aldrig jämfört']
  },
  {
    id: 'operators',
    intro: 'Med Dealett vill vi samla mobilabonnemang från flera operatörer på en och samma sida, så att du slipper hoppa mellan olika hemsidor. Antingen jämför du själv eller så tar du hjälp av vår professionella AI-guide. Den ställer frågor om dina behov och förklarar vilka alternativ som passar dig och varför. Du väljer själv.',
    title: 'Vilka operatörer skulle du vilja jämföra på Dealett?',
    hint: 'Välj gärna flera.',
    multiple: true,
    exclusive: 'Ingen särskild',
    writeIn: 'Annan operatör',
    options: ['Telia', 'Tele2', 'Telenor', 'Tre', 'Annan operatör', 'Ingen särskild']
  },
  {
    id: 'intent',
    title: 'Om du skulle byta mobilabonnemang, hur sannolikt är det att du skulle använda Dealett för att jämföra alternativ innan du bestämmer dig?',
    options: ['Mycket sannolikt', 'Ganska sannolikt', 'Varken sannolikt eller osannolikt', 'Ganska osannolikt', 'Mycket osannolikt', 'Vet inte']
  }
]
