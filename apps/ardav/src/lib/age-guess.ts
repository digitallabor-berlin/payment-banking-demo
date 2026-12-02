/**
 * Guesses an FSK rating from the title and topic by substring keywords. Used
 * only when TMDB has no certification for a title. The lists are checked in a
 * fixed order — family (6), horror (18), known FSK 16 titles, FSK 16 keywords,
 * FSK 12 — so a children's Tatort is 6, never 16.
 *
 * @param title the film title as MediathekViewWeb reports it
 * @param topic the topic MediathekViewWeb files it under
 * @returns "6", "12", "16" or "18"; "12" when no keyword matches
 */
export function guessAgeRating(title: string, topic: string): "6" | "12" | "16" | "18" {
  const combinedText = `${title} ${topic}`.toLowerCase();

  const fsk6Keywords = [
    'familie', 'family', 'kinder', 'kids', 'komödie', 'comedy',
    'märchen', 'fairy', 'animation', 'animiert', 'cartoon', 'pixar',
    'disney', 'dreamworks', 'astrid lindgren', 'pippi', 'michel ',
    'ronja', 'pettersson', 'findus', 'bibi', 'benjamin blümchen',
    'weihnacht', 'christmas', 'ostern', 'easter', 'lustig', 'funny',
    'schneekönigin', 'schneewittchen', 'aschenputtel', 'cinderella',
    'rapunzel', 'dornröschen', 'sleeping beauty', 'rotkäppchen',
    'hänsel', 'gretel', 'froschkönig', 'rumpelstilz', 'brüder grimm',
    'hans christian andersen', 'arielle', 'kleine meerjungfrau',
    'mermaid', 'der kleine lord', 'drei haselnüsse', 'drei nüsse',
    'sissi', 'heidi', 'lassie', 'flipper', 'biene maja', 'wickie',
    'pumuckl', 'nils holgersson', 'tabaluga', 'sandmann', 'maus ',
    'sendung mit der maus', 'löwenzahn', 'sesamstraße', 'sesame',
    'shaun das schaf', 'wallace', 'gromit', 'paddington', 'peter hase',
    'winnie', 'pooh', 'bambi', 'dumbo', 'aristocats', 'könig der löwen',
    'lion king', 'dschungelbuch', 'jungle book', 'ice age', 'shrek',
    'madagascar', 'kung fu panda', 'findet nemo', 'finding nemo',
    'cars ', 'ratatouille', 'wall-e', 'oben ', 'up ', 'coco ', 
    'inside out', 'alles steht kopf', 'zoomania', 'zootopia', 'vaiana',
    'moana', 'frozen', 'eiskönigin', 'encanto', 'luca ', 'soul ',
    'toy story', 'minions', 'ich einfach unverbesserlich', 'despicable',
    'drachenzähmen', 'dragon', 'croods', 'trolls', 'sing ', 'pets ',
    'geheime leben', 'secret life', 'im bann der', 'zauber', 'magic',
    'prinzessin', 'princess', 'könig', 'queen', 'prinz', 'prince'
  ];
  if (fsk6Keywords.some((kw) => combinedText.includes(kw))) {
    return "6";
  }

  const fsk18Keywords = [
    'horror', 'erotik', 'brutal', 'hostel', 'saw ', 'saw:', 'hannibal',
    'cannibal', 'torture', 'gore', 'slasher', 'snuff'
  ];
  if (fsk18Keywords.some((kw) => combinedText.includes(kw))) {
    return "18";
  }

  const fsk16Titles = [
    'old henry', 'benedetta', 'nobody', 'john wick', 'sin city',
    'underworld', 'universal soldier', 'gamer', 'centurion', 'gladiator',
    'braveheart', 'apocalypto', 'fury', 'hacksaw', 'saving private ryan',
    'schwarzenegger', 'rambo', 'terminator', 'robocop', 'predator',
    'alien', 'aliens', 'die hard', 'stirb langsam', 'matrix',
    'fight club', 'pulp fiction', 'kill bill', 'reservoir dogs',
    'the raid', 'ong-bak', 'taken', '96 hours', 'leon der profi',
    'the punisher', 'daredevil', 'blade', 'spawn', 'watchmen',
    'v wie vendetta', 'dark knight', 'joker', 'logan', 'deadpool',
    'mad max', 'fury road', 'john rambo', 'expendables', 'crank',
    'transporter', 'fast & furious', 'hobbs', 'shaw', 'xxx ',
    'born identity', 'bourne', 'mission impossible', 'jack reacher',
    'equalizer', 'sicario', 'wind river', 'hell or high water',
    'no country', 'fargo', 'true grit', 'django', 'hateful eight',
    'inglourious', 'once upon a time in hollywood', 'natural born',
    'clockwork orange', 'uhrwerk orange', 'shining', 'es ', 'es:',
    'conjuring', 'insidious', 'paranormal', 'annabelle', 'nun ',
    'hereditary', 'midsommar', 'get out', 'us ', 'quiet place',
    'bird box', 'don\'t breathe', 'evil dead', 'cabin in the woods',
    'curiosa', 'la maison', 'haus der lust', 'fifty shades', 'nymphomaniac',
    '9 1/2 wochen', 'basic instinct', 'wild things', 'shame ', 'blue velvet',
    'eyes wide shut', 'secretary', 'the dreamers', 'lust caution'
  ];
  if (fsk16Titles.some((t) => combinedText.includes(t))) {
    return "16";
  }

  const fsk16Keywords = [
    'thriller', 'krimi', 'mord', 'killer', 'tatort', 'polizeiruf',
    'action', 'gewalt', 'krieg', 'war ', 'battle', 'kampf',
    'sniper', 'assassin', 'hitman', 'mafia', 'gangster', 'cartel',
    'drogen', 'drug', 'heist', 'überfall', 'entführ', 'kidnap',
    'rache', 'revenge', 'vendetta', 'blut', 'blood', 'tot ', 'dead',
    'death', 'sterben', 'leiche', 'corpse', 'murder', 'crime',
    'polizei', 'detective', 'ermittl', 'verbrech', 'kriminal',
    'psycho', 'wahnsinn', 'irre', 'verrückt', 'obsession',
    'stalker', 'serial', 'serienmörder', 'jäger', 'hunter',
    'soldat', 'soldier', 'warrior', 'combat', 'militar', 'armee',
    'verführung', 'seduction', 'lust', 'begierde', 'desire', 'affair',
    'affäre', 'sexu', 'intim', 'nackt', 'nude', 'sinnlich', 'sensual',
    'leidenschaft', 'passion', 'verboten', 'forbidden', 'tabu', 'taboo'
  ];
  if (fsk16Keywords.some((kw) => combinedText.includes(kw))) {
    return "16";
  }

  const fsk12Keywords = [
    'drama', 'spannung', 'abenteuer', 'adventure', 'mystery',
    'science fiction', 'sci-fi', 'fantasy', 'superheld', 'superhero',
    'historien', 'history', 'biografie', 'biography', 'western',
    'sport', 'musik', 'music', 'romantik', 'romance', 'liebe'
  ];
  if (fsk12Keywords.some((kw) => combinedText.includes(kw))) {
    return "12";
  }

  return "12";
}
