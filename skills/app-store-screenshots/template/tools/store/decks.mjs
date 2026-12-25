export const plans = {
  elo: {
    name: "Elo", finish: "Cosmic Orange",
    screens: [
      ["home","dawn","Partez au\nbon moment.","Le temps de marche est inclus."],
      ["network","lagoon","Votre ligne,\narrêt par arrêt.","Suivez son tracé sur le plan."],
      ["board","cloud","Le prochain tram,\npuis le suivant.","Tous les passages à votre arrêt."],
      ["night","dusk","Vos départs\ncôté nuit.","Retrouvez vos lignes en mode sombre."],
      ["icons","lilac","Un tram\nou un E ?","Choisissez votre icône."]
    ]
  },
  letzpark: {
    name: "Letz Park+", finish: "Deep Blue",
    screens: [
      ["home","mint","Les places libres\nd’un coup d’œil.","Comparez les parkings dans une seule liste."],
      ["network","cloud","Où se garer\ndans le quartier ?","Comparez les places sur le plan."],
      ["ride","gold","Repérez\nvotre P+R.","Un filtre dédié aux parkings relais."],
      ["detail","dawn","Du parking\nau tram.","Ouvrez les départs dans Elo."],
      ["icons","lilac","Deux styles,\nle même P.","Choisissez votre icône."]
    ]
  }
};

// Headings are two deliberately short lines. Every palette preserves the
// dark ink of the apps except for the actual night-mode experience.
export const colours = {
  mint:   ["#c2ffdf","#62edc7","#11abaf","#ffe486","#29cda7","#08698c","#082b44","#092938"],
  dawn:   ["#fff095","#ffb65f","#ff6f87","#fff9d1","#ff775d","#ba4385","#572458","#2c1a29"],
  cloud:  ["#d9f7fe","#93d7ff","#5784f6","#fff1a8","#5ca9f0","#435cc4","#1b3264","#0b2444"],
  lagoon: ["#ceffe5","#77e9db","#2194c2","#ffdc78","#32cbad","#007186","#182956","#092638"],
  gold:   ["#fff4b6","#ffd068","#ff9964","#fffde8","#fa8b4e","#dc4a5b","#632645","#301e2b"],
  dusk:   ["#181830","#3e2e72","#984399","#ffd896","#7b4aab","#422967","#19162d","#fff7ef"],
  lilac:  ["#f3e7ff","#cdaaff","#ac79f0","#fff2b1","#ad6ae2","#7942aa","#38295f","#271636"]
};
// Captions are reviewed independently of the app UI and are never silently reused.
const localizedElo = {
  "en-GB":[
    ["When should\nI leave?","Walking time is included."],
    ["Your line,\nstop by stop.","Follow the route on the map."],
    ["The next tram\nand the one after.","See departures at your stop."],
    ["Your journey\nafter dark.","See your lines in dark mode."],
    ["A tram\nor an E?","Choose your app icon."]
  ],
  "de-DE":[
    ["Wann muss\nich los?","Dein Fußweg ist mitgerechnet."],
    ["Deine Linie\nim Blick.","Verfolge die Strecke auf der Karte."],
    ["Wann fährt\ndie Tram?","Alle Abfahrten an deiner Haltestelle."],
    ["Unterwegs\nbei Nacht.","Deine Linien im Dunkelmodus."],
    ["Eine Tram\noder ein E?","Wähle dein App-Symbol."]
  ]
};
const localizedParking = {
  "en-US":[["Free spaces\nat a glance.","Compare car parks from one list."],["Where can I park\nnearby?","See how many spaces are free on the map."],["Find a\nPark & Ride.","A dedicated filter for P+R car parks."],["From car park\nto tram.","Open nearby departures in Elo."],["Two styles,\none P.","Choose your app icon."]],
  "de-DE":[["Freie Plätze\nauf einen Blick.","Vergleiche Parkhäuser direkt in der Liste."],["Wo kann ich\nparken?","Sieh freie Plätze auf der Karte."],["Direkt zum\nP+R.","Ein eigener Filter für Park & Ride."],["Vom Parkplatz\nzur Tram.","Öffne die Abfahrten in Elo."],["Zwei Stile,\nein P.","Wähle dein App-Symbol."]],
  "pt-PT":[["Lugares livres\nnum relance.","Compare os parques na mesma lista."],["Onde posso\nestacionar?","Veja os lugares livres no mapa."],["Encontre o\nseu P+R.","Filtre os parques de ligação."],["Do parque\nao elétrico.","Consulte as partidas na Elo."],["Dois estilos,\num P.","Escolha o ícone da aplicação."]]
};
export function deckFor(app,locale) {
  if(!Object.hasOwn(plans,app)) throw Error("Unknown app.");
  const deck=plans[app];
  if(locale==="fr-FR") return deck;
  const copies=app==="elo"?localizedElo:localizedParking;
  if(!Object.hasOwn(copies,locale)) throw Error("No caption set for "+app+" / "+locale);
  return {...deck,screens:deck.screens.map(([key,tone],i)=>[key,tone,...copies[locale][i]])};
}
