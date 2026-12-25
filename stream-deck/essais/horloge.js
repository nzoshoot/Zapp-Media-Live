// Fait croire au programme que l'horloge de son ordinateur est décalée (DECALAGE en ms) : deux ordinateurs n'ont jamais la même heure.
const vraie = Date.now.bind(Date), d = Number(process.env.DECALAGE) || 0; Date.now = () => vraie() + d;
