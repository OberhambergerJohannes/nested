'use strict';
// Males and females: how to tell them apart, and who does what at the nest — for every bird in the
// valley. The sprites, the birds' behaviour, the nest camera and the journal all read this table.
//
// Facts checked against the species articles of the English and German Wikipedia, the BTO's
// BirdFacts, garden-birds.co.uk, Animal Diversity Web, the Woodland Trust, the GWCT, YPTE, and a few
// studies (e.g. Browne & Aebischer 2005 on Turtle Doves; Ornis Fennica and Acta Ornithologica papers
// on Buzzards and Red-backed Shrikes). Where the sources didn't agree, or said nothing, the text says
// nothing either.
//
// look   'clear': easy to tell apart · 'subtle': you need a good look · 'alike': not by their plumage
// m, f   what the male and the female look like · same: what (little) tells look-alikes apart (left out:
//        they just look alike)
// life   family life: who builds, who incubates, who feeds
// incub  who keeps the eggs warm: 'f' the female alone · 'fm' mostly her · 'both' in turns ·
//        'one' a single parent (the other leaves)
// night  who sits at night when both take turns · mshift: the times (game minutes) the male takes over
// mate   the male feeds his mate while she incubates
// feed   who feeds the chicks: 'both' · 'f' (mostly) the female · 'mf' at first he brings the food
//        while she broods them · 'one' the single parent · 'self' they feed themselves
// care   'f': only the mother looks after the young (the father leaves)
// eggs, chicks   the nest screen's line, where the general one wouldn't be right
// sing   who sings the song you hear: 'm' only (or almost only) the male · 'both' · 'f' only the female
// fsong  a different call for the female (see Audio2.song)
// mal / fem / juv / eclipse   palette changes (region letters as in js/art/birds.js) for the male, the
//        female, the young, and the male's drab plumage in the seasons eclipse.s (on top of hers)
// mods   little pixel changes per sex (BIRD_MODS in js/art/birds.js) · fcrest: the female's crest

const SEXES = {
  // ---------------------------------------------------------------- nesting species
  blackbird: {
    look: 'clear',
    m: 'All black, with a golden-yellow bill and eye-ring.',
    f: 'Dark brown, with a paler, mottled throat and breast and a duller bill.',
    life: 'She builds the nest and incubates alone; then both parents feed the chicks. Only the male sings.',
    incub: 'f', feed: 'both', sing: 'm',
    fem: { o: '#1c1510', c: '#4a3a2c', n: '#4a3a2c', f: '#55432f', m: '#55432f', i: '#6e5a3e', b: '#8c6e3a', t: '#8a7052', r: '#5c4734', s: '#5c4734', z: '#3e3024', y: '#5a4636', k: '#43342a', w: '#4a3a2e', x: '#56463a', p: '#33281f', a: '#2e241c', u: '#43342a' },
  },
  robin: {
    look: 'alike',
    same: 'Males and females look alike: both wear the orange-red breast.',
    life: 'She chooses the site, builds the nest and incubates; he brings her food. Both feed the chicks. Both sexes sing, even in winter.',
    incub: 'f', mate: true, feed: 'both', sing: 'both',
  },
  greattit: {
    look: 'subtle',
    m: 'A glossy black cap and bib, and a broad black stripe down the belly that widens between the legs.',
    f: 'A little duller; her belly stripe is narrower and may be broken.',
    life: 'She builds the nest and incubates alone while he brings her food; both feed the chicks. The male sings far more.',
    incub: 'f', mate: true, feed: 'both', sing: 'm',
    mods: { m: ['stripeWide'], f: ['stripeShort'] },
    fem: { c: '#202026', t: '#26262c', s: '#26262c' },
  },
  bluetit: {
    look: 'alike',
    same: 'To our eyes they look alike. But blue tits can see ultraviolet light, and in UV the male\'s blue crown shines far brighter.',
    life: 'She builds the nest and incubates alone while he keeps bringing her food. Both feed the chicks, mostly on caterpillars.',
    incub: 'f', mate: true, feed: 'both', sing: 'm',
  },
  songthrush: {
    look: 'alike',
    life: 'She builds the mud-lined cup and incubates alone; both parents feed the chicks.',
    incub: 'f', feed: 'both', sing: 'm',
  },
  woodpigeon: {
    look: 'alike',
    same: 'Very hard to tell apart: the female has a little less pink on the breast and smaller white neck patches.',
    life: 'He brings the twigs and she builds the flimsy platform. Both incubate, and both feed the young on "crop milk".',
    incub: 'both', feed: 'both', sing: 'both',
  },
  wren: {
    look: 'alike',
    life: 'He builds several domed "cock nests" and sings by them; she picks one, lines it with feathers and incubates alone. She feeds the chicks; he helps once they have left the nest. Many males have two or more mates.',
    incub: 'f', feed: 'f', sing: 'm',
  },
  swallow: {
    look: 'subtle',
    m: 'Long tail streamers and a glossy blue back.',
    f: 'Shorter tail streamers, a less glossy back and paler underparts.',
    life: 'He picks the site and guards her. Both build the mud cup, she more; in Europe she does almost all the incubating, and both feed the chicks. Both sing — her song is shorter.',
    incub: 'f', feed: 'both', sing: 'both',
    mods: { f: ['shortStreamers'] },
    fem: { y: '#f6efe4', k: '#22386c' },
  },
  martin: {
    look: 'alike',
    life: 'Both build the mud nest under the eaves, beakful by beakful. She does most of the incubating; both feed the chicks.',
    incub: 'fm', feed: 'both', sing: 'both',
  },
  mallard: {
    look: 'clear',
    m: 'Glossy green head, white collar and yellow bill — but in summer a drab, female-like "eclipse" plumage.',
    f: 'Mottled brown, with a dark-blotched orange bill.',
    life: 'She makes the nest, incubates and leads the ducklings alone; the drake leaves once she starts sitting. The loud "quack" is hers.',
    incub: 'f', feed: 'self', care: 'f', sing: 'f',
    mods: { m: ['curl'] },
    fem: { o: '#2a2016', c: '#8a6a44', n: '#8a6a44', f: '#a88a62', m: '#4a3624', i: '#a88a62', b: '#c87a34', t: '#a88a62', r: '#9a7a52', s: '#9a7a52', z: '#9a7a52', y: '#b0926a', k: '#7a5e3e', w: '#8a6c48', p: '#5a4a36', a: '#6e5638', u: '#dccfb8' },
    eclipse: { s: [SUMMER], col: { b: '#c0b040', c: '#6e5a3a', r: '#7a5236' } },
  },
  nuthatch: {
    look: 'subtle',
    m: 'Blue-grey above with a black eye-stripe and rich chestnut flanks.',
    f: 'A little paler above, with a browner eye-stripe and paler flanks.',
    life: 'She does most of the nest work — plastering the entrance with mud until it fits — and incubates; both feed the chicks. Pairs often stay together for life.',
    incub: 'f', feed: 'both', sing: 'both',
    fem: { c: '#7a8ea8', n: '#7a8ea8', k: '#7a8ea8', u: '#7a8ea8', m: '#3e3430', g: '#3e3430', r: '#ecc49a', s: '#ecc49a', y: '#e8b886' },
  },
  flycatcher: {
    look: 'clear',
    m: 'Black above and white below, with a white wing patch and a white spot on the forehead.',
    f: 'Grey-brown where he is black, with a smaller wing patch.',
    life: 'She builds the nest and incubates alone while he brings her food; both feed the chicks. Some males hold a second territory far away, with a second mate.',
    incub: 'f', mate: true, feed: 'both', sing: 'm',
    fem: { o: '#1e1a16', c: '#7a6e60', n: '#7a6e60', f: '#857a6c', m: '#7a6e60', i: '#7a6e60', g: '#7a6e60', t: '#efebe2', h: '#efebe2', r: '#ebe4d6', s: '#ebe4d6', z: '#ebe4d6', y: '#f2eee6', k: '#776b5d', w: '#5e544a', x: '#efede6', p: '#3e362e', a: '#4a4038', u: '#6e6458' },
  },
  goldfinch: {
    look: 'subtle',
    m: 'The red of his face reaches just behind the eye, and his shoulders are black.',
    f: 'Her red stops at the eye, and her shoulders are brownish.',
    life: 'She builds the neat cup alone while he keeps her company, and incubates while he feeds her. Both feed the chicks.',
    incub: 'f', mate: true, feed: 'both', sing: 'both',
    mods: { m: ['redBehindEye'] },
  },
  longtailed: {
    look: 'alike',
    life: 'Both build the domed nest of moss, lichen, cobwebs and feathers — it can take a month. She incubates while he feeds her. Relatives of the male that failed to breed often help feed the chicks.',
    incub: 'f', mate: true, feed: 'both', sing: 'both',
  },
  woodpecker: {
    look: 'clear',
    m: 'A crimson patch on the back of the head.',
    f: 'No red on the head at all. (Young birds have a red crown.)',
    life: 'Both dig the nest hole, the male most. Both incubate by day, but only he sits at night; both feed the chicks. Both sexes drum, the male far more.',
    incub: 'both', night: 'm', feed: 'both', sing: 'both',
    fem: { n: '#141414' },
    juv: { c: '#d4302a', n: '#141414' },
  },
  reedwarbler: {
    look: 'alike',
    life: 'She weaves the deep cup between reed stems on her own. Both incubate, but only she sits at night; both feed the chicks. Males come back from Africa two or three weeks before the females.',
    incub: 'both', night: 'f', feed: 'both', sing: 'm',
  },
  crossbill: {
    look: 'clear',
    m: 'Brick-red, with a bright red rump.',
    f: 'Olive-green, with a yellowish rump.',
    life: 'She builds alone, with the male close by, and incubates while he feeds her. At first she feeds the chicks with food from his crop; later both feed them.',
    incub: 'f', mate: true, feed: 'mf', sing: 'both',
    fem: { o: '#1e2414', c: '#7a8a4a', n: '#7a8a4a', f: '#7e8e4e', m: '#6c7c42', i: '#6c7c42', t: '#8a9858', r: '#94a45a', s: '#94a45a', z: '#94a45a', y: '#a4aa82', k: '#6e7e42', w: '#3e3a2e', x: '#4e4a3c', p: '#2e2c24', a: '#2e2c24', u: '#c4c23e' },
  },
  skylark: {
    look: 'alike',
    same: 'Males and females look alike, though the male has slightly broader wings.',
    life: 'She builds the grassy cup on the ground and incubates alone; both feed the chicks. The male sings in flight, hanging high in the sky for minutes on end.',
    incub: 'f', feed: 'both', sing: 'm',
  },
  plover: {
    look: 'alike',
    life: 'He scrapes several hollows and she chooses one. Both incubate and both guard the chicks, luring predators away from them.',
    incub: 'both', feed: 'self', sing: 'both',
  },
  nightingale: {
    look: 'alike',
    life: 'She builds the nest low in thick cover and incubates alone; both feed the chicks. Only the male sings — and unpaired males sing right through the night.',
    incub: 'f', feed: 'both', sing: 'm',
  },
  dipper: {
    look: 'alike',
    same: 'Males and females look alike; the male is a little heavier.',
    life: 'Both build the mossy dome, she making the inner cup. She incubates, and he brings her food now and then; both feed the chicks. Both sexes sing.',
    incub: 'f', mate: true, feed: 'both', sing: 'both',
  },
  sandmartin: {
    look: 'alike',
    life: 'Both dig the tunnel into the bank, both incubate and both feed the chicks.',
    incub: 'both', feed: 'both', sing: 'both',
  },
  jackdaw: {
    look: 'alike',
    same: 'Males and females look alike; the male is a little larger and paler.',
    life: 'Both build. She incubates while he feeds her; both feed the chicks. Pairs usually stay together for life.',
    incub: 'f', mate: true, feed: 'both', sing: 'both',
  },
  kingfisher: {
    look: 'subtle',
    m: 'An all-black bill.',
    f: 'The lower half of her bill is orange-red, with a dark tip.',
    life: 'He courts her with a fish. He starts digging the tunnel and she joins in. Both incubate by day, only she at night; both feed the chicks, he bringing most of the fish.',
    incub: 'both', night: 'f', feed: 'both', sing: 'both',
    mods: { f: ['redMandible'] },
    fem: { g: '#e0582a' },
  },
  barnowl: {
    look: 'subtle',
    m: 'Paler and whiter below, with few or no spots.',
    f: 'A buffier breast with more dark spots; she is about a tenth heavier.',
    life: 'She incubates while he hunts for both. He brings nearly all the food until the owlets are about four weeks old; she tears it up for them.',
    incub: 'f', mate: true, feed: 'mf', sing: 'both',
    mal: { z: '#e2cdb6' },
    fem: { z: '#8e6a4c', r: '#f2e4d0', y: '#f4e8d8' },
  },
  penduline: {
    look: 'subtle',
    m: 'A broad black mask and a rich chestnut back.',
    f: 'A narrower, duller mask and a paler back.',
    life: 'The male starts weaving the hanging pouch to win a mate, and the pair finish it together. Then only one parent — usually the female — incubates and raises the brood; the other leaves to try again elsewhere.',
    incub: 'one', feed: 'one', sing: 'm',
    fem: { c: '#d4d0ca', n: '#d4d0ca', m: '#3a2e28', g: '#3a2e28', k: '#a8704e', u: '#a8704e' },
  },
  cuckoo: {
    look: 'subtle',
    m: 'Slate-grey head and breast. The famous "cu-coo" is his.',
    f: 'A buff wash behind the bars of her upper breast; a few females are rufous-brown all over. She has a loud, bubbling call.',
    life: 'None! She lays each egg in another bird\'s nest, and the foster parents raise the chick. Males mate with several females.',
    incub: 'f', feed: 'both', sing: 'm', fsong: 'cuckooF',
    fem: { t: '#8a8580', r: '#ecd6b8' },
  },
  swift: {
    look: 'alike',
    same: 'Males and females look alike. In the screaming parties, the higher-pitched screams are the females\'.',
    life: 'Both build the nest from feathers and straw caught in the air, both incubate and both feed the chicks.',
    incub: 'both', feed: 'both', sing: 'both',
  },
  tawny: {
    look: 'alike',
    same: 'Males and females look alike, but she is over a quarter heavier.',
    life: 'He shows her holes and she makes the final choice. She incubates alone while he brings food; from about day ten both hunt for the owlets. The "twit-twoo" is a duet: she calls "ke-wick", he answers "hoo-hoo".',
    incub: 'f', mate: true, feed: 'mf', sing: 'both', fsong: 'tawnyF',
  },
  heron: {
    look: 'alike',
    life: 'He gathers the sticks and she builds the nest. Both incubate, for about 25 days, and both feed the chicks.',
    incub: 'both', feed: 'both', sing: 'both',
  },
  nightjar: {
    look: 'clear',
    m: 'White spots near the wing tips and white corners to the tail, flashed in his display flight.',
    f: 'No white on the wings or tail.',
    life: 'No nest: she lays on bare ground and does most of the incubating, the male taking over briefly at dawn and dusk. Both feed the chicks. Only the male "churrs" — and he claps his wings in display.',
    incub: 'fm', mshift: [[270, 330], [1200, 1260]], feed: 'both', sing: 'm',
    mods: { m: ['nightjarWhite'] },
    mal: { g: '#f4f2ea' },
  },
  longeared: {
    look: 'subtle',
    m: 'Paler and buffier.',
    f: 'Darker and more rufous-brown, and larger.',
    life: 'They take over an old crow\'s or magpie\'s nest. She incubates from the first egg while he hunts; he brings the prey and she tears it up for the chicks. His song is a deep "hoo"; hers is higher and nasal.',
    incub: 'f', mate: true, feed: 'mf', sing: 'm',
    mal: { f: '#dcae74', r: '#d0a878', y: '#e0c49c' },
    fem: { c: '#7a5a3a', n: '#7a5a3a', f: '#c47a38', r: '#b48050', s: '#b48050', y: '#c8a274', k: '#6e4e32' },
  },
  corncrake: {
    look: 'subtle',
    m: 'More blue-grey on the face, neck and breast.',
    f: 'Warmer-toned, with a narrower, duller grey stripe over the eye; a little smaller.',
    life: 'She builds the nest and incubates alone, and feeds the chicks for their first few days. The male calls "crex crex" all night — and may pair with several females.',
    incub: 'f', feed: 'self', care: 'f', sing: 'm',
    chicks: 'Their mother feeds them for the first few days; then they find their own food.',
    fem: { f: '#a89e90', i: '#a89e90', t: '#c4bcae', r: '#b8ab98', s: '#b8ab98', k: '#94704a' },
  },
  stork: {
    look: 'alike',
    same: 'Males and females look alike; the male is larger.',
    life: 'The male arrives first and claims the nest. Both add sticks, both incubate and both feed the chicks.',
    incub: 'both', feed: 'both', sing: 'both',
  },
  shrike: {
    look: 'clear',
    m: 'A blue-grey head with a black mask, a chestnut back and a pinkish breast.',
    f: 'Reddish-brown above with a duller brown mask; cream below with dark, scaly bars.',
    life: 'Both build the nest. She incubates alone, fed by the male several times an hour. At first he hands her the food for the chicks; later both feed them.',
    incub: 'f', mate: true, feed: 'mf', sing: 'both',
    fem: { o: '#1e1612', c: '#9a6a4a', n: '#9a6a4a', f: '#e8dccc', m: '#6a4a34', g: '#6a4a34', i: '#6a4a34', t: '#f0e8dc', h: '#f0e8dc', r: '#e8d8c0', s: '#c8b49a', z: '#e8d8c0', y: '#f0e6d4', k: '#9a6444', w: '#8a5a3e', x: '#a0704e', p: '#3e2e24', a: '#6a4a36', u: '#9a6a4a' },
  },
  beeeater: {
    look: 'subtle',
    m: 'Golden-yellow shoulders.',
    f: 'Her shoulders and back tend to be greener.',
    life: 'He courts her with the biggest insects. The pair dig their tunnel together over two or three weeks; both incubate, he a little less, and both feed the chicks.',
    incub: 'both', feed: 'both', sing: 'both',
    fem: { k: '#a8a84a', u: '#b8b45a' },
  },
  eagleowl: {
    look: 'alike',
    same: 'Males and females look alike, but she is much bigger: up to 4.6 kg, against his 3.2 kg.',
    life: 'He scrapes hollows and shows her the sites. She incubates while he brings all the food, for four to five weeks. His hoot is a deep "oo-hu"; hers is higher.',
    incub: 'f', mate: true, feed: 'mf', sing: 'm',
  },
  goldcrest: {
    look: 'subtle',
    m: 'An orange centre glows in his yellow crown stripe.',
    f: 'Her crown stripe is plain yellow.',
    life: 'Both build the tiny hanging nest, she most. She incubates alone, and he doesn\'t normally feed her; both feed the chicks. The male sings.',
    incub: 'f', feed: 'both', sing: 'm',
    mods: { m: ['orangeCrown'] },
    mal: { z: '#f07a1e' },
  },
  treecreeper: {
    look: 'alike',
    same: 'Males and females look alike. On the same tree, the female tends to climb higher up the trunk than the male.',
    life: 'Both build behind loose bark. She incubates and broods alone; both feed the chicks.',
    incub: 'f', feed: 'both', sing: 'm',
  },
  bullfinch: {
    look: 'clear',
    m: 'Rose-red cheeks and breast, and a blue-grey back.',
    f: 'Grey-buff below with a faint pinkish tinge, and a brownish-grey back. Both have the black cap and white rump.',
    life: 'She builds while he keeps her company, and incubates while he feeds her. At first she feeds the chicks from her crop; from about day eight both do.',
    incub: 'f', mate: true, feed: 'both', sing: 'both',
    fem: { n: '#8a8078', f: '#b8a294', t: '#b8a294', r: '#bca496', s: '#bca496', z: '#bca496', y: '#d8ccc0', k: '#8a7c70', x: '#c8c0b4' },
  },
  yellowhammer: {
    look: 'clear',
    m: 'A bright yellow head and a rufous rump. He gets yellower with every moult.',
    f: 'Duller yellow and more heavily streaked.',
    life: 'She builds the nest on or near the ground and incubates alone for 12–14 days; both feed the chicks. The male sings.',
    incub: 'f', feed: 'both', sing: 'm',
    fem: { c: '#b8a848', n: '#a89a50', f: '#d8c860', m: '#6a5a32', g: '#6a5a32', i: '#d8c860', t: '#e8d862', r: '#d8c45a', s: '#9a7a4a', z: '#9a7a4a', y: '#e8dc80', k: '#9a7444', u: '#b8704a' },
  },
  kestrel: {
    look: 'clear',
    m: 'A grey head and tail, and fewer spots on his chestnut back.',
    f: 'A brown head, a barred back and a brown, barred tail; she is noticeably larger.',
    life: 'No nest is built; he picks the site. She incubates, mostly alone, and flies off the eggs to take the food he brings. After about two weeks both hunt for the chicks.',
    incub: 'fm', mate: true, feed: 'mf', sing: 'both',
    fem: { c: '#b0703e', n: '#a86a3a', f: '#e0c8a8', m: '#5a3a24', g: '#5a3a24', k: '#a86232', w: '#b0683a', x: '#4a2a18', r: '#ecc890', z: '#5a3420', a: '#a8683a', u: '#a8683a' },
  },
  lapwing: {
    look: 'subtle',
    m: 'In spring, a long crest and a solid black throat.',
    f: 'A shorter crest and less clear-cut head markings.',
    life: 'He makes several scrapes and she chooses one. Both incubate, for 21–28 days, and both defend the chicks, which feed themselves. In spring he tumbles through the air in display, calling "pee-wit".',
    incub: 'both', feed: 'self', sing: 'm',
    fcrest: 'wispShort',
    fem: { t: '#3a3a3e' },
  },
  waterrail: {
    look: 'alike',
    same: 'Males and females look alike; she is a little smaller, with a more slender bill.',
    life: 'He does most of the building, often in a single day; she does most of the incubating, and both care for the chicks. Pairs court with duets.',
    incub: 'fm', feed: 'both', sing: 'both',
  },
  scopsowl: {
    look: 'alike',
    life: 'She incubates alone; both feed the chicks. Both sexes whistle.',
    incub: 'f', feed: 'both', sing: 'both',
  },
  chaffinch: {
    look: 'clear',
    m: 'A blue-grey crown and nape, a pinkish face and breast, and a chestnut back.',
    f: 'Olive-brown above and buff-grey below. Both have white wing bars and a green rump.',
    life: 'She builds the neat, lichen-covered cup and incubates alone; both feed the chicks, she most. The male sings.',
    incub: 'f', feed: 'both', sing: 'm',
    fem: { c: '#8a8270', n: '#8a8270', f: '#b8a890', m: '#b8a890', i: '#b8a890', g: '#8a8270', t: '#c8b8a0', r: '#c4b49c', s: '#c4b49c', z: '#c4b49c', y: '#e0d8c8', k: '#7e7258', b: '#a89c88', u: '#8a9a5a' },
  },
  blackcap: {
    look: 'clear',
    m: 'A neat black cap.',
    f: 'A reddish-brown cap, and a slightly browner back.',
    life: 'He starts several flimsy nests and she picks one to finish. Both incubate — only she at night — and he sometimes sings while sitting. Both care for the chicks.',
    incub: 'both', night: 'f', feed: 'both', sing: 'm',
    fem: { c: '#9a5a32', k: '#7a7a6e' },
  },
  wagtail: {
    look: 'subtle',
    m: 'A clean black crown, nape and bib, sharply set off from the white face and grey back.',
    f: 'Her black nape fades into the grey back and her face pattern is less sharp — though some look like males.',
    life: 'She does most of the building. He takes up to a quarter of the incubating, but only she sits at night; both feed the chicks equally.',
    incub: 'fm', night: 'f', feed: 'both', sing: 'both',
    fem: { c: '#26262c', n: '#4a4c52' },
  },
  greenwoodpecker: {
    look: 'clear',
    m: 'His black moustache has a red centre.',
    f: 'Her moustache is all black.',
    life: 'Mostly the male digs the hole. Both incubate, in shifts of one or two hours, and both feed the young and lead them about. His call is a ringing "klü-klü-klü"; hers is thinner.',
    incub: 'both', feed: 'both', sing: 'both',
    mods: { m: ['redMoustache'] },
  },
  jay: {
    look: 'alike',
    life: 'Both build the nest. She incubates while he brings her food; both feed the chicks.',
    incub: 'f', mate: true, feed: 'both', sing: 'both',
  },
  redstart: {
    look: 'clear',
    m: 'Slate-grey above, with a black face and throat, a white forehead and an orange breast.',
    f: 'Grey-brown above and buffy below, with only a wash of orange. Both have the shivering rusty tail.',
    life: 'He arrives first. She builds almost entirely alone and incubates; both feed the chicks. Females sometimes sing short phrases.',
    incub: 'f', feed: 'both', sing: 'm',
    mods: { m: ['forehead'] },
    mal: { z: '#f4f4f0' },
    fem: { c: '#8a7e70', n: '#8a7e70', f: '#a89a88', m: '#8a7e70', i: '#c8bca8', g: '#8a7e70', b: '#2a2622', t: '#e8dcc8', r: '#e8b890', s: '#e8b890', z: '#e8b890', y: '#f0e2cc', k: '#8a7e70', w: '#6e6458', x: '#6e6458', p: '#4a4238' },
  },
  grebe: {
    look: 'alike',
    life: 'Pairs court with mirrored dances. Both build the floating nest, both incubate, and both feed the chicks, which often ride on a parent\'s back.',
    incub: 'both', feed: 'both', sing: 'both',
  },
  tern: {
    look: 'alike',
    life: 'He courts her with gifts of fish. He makes a scrape and she shapes it; both incubate, she more. Mothers tend the chicks while fathers bring the fish.',
    incub: 'fm', mate: true, feed: 'mf', sing: 'both',
  },
  stonecurlew: {
    look: 'alike',
    same: 'Males and females look alike in size and plumage.',
    life: 'He scrapes several hollows and she picks one. Both incubate, and both look after the chicks for about six weeks.',
    incub: 'both', feed: 'both', sing: 'both',
    chicks: 'Both parents look after them.',
  },
  marshharrier: {
    look: 'clear',
    m: 'Rufous-brown body, pale greyish-buff head, silver-grey wing panels and tail, black wing tips.',
    f: 'Dark chocolate-brown with a cream crown and throat; larger.',
    life: 'She builds the nest and incubates. He feeds her, and for the first week or so brings all the food, passing prey to her in mid-air. Some males have two or three mates.',
    incub: 'f', mate: true, feed: 'mf', sing: 'both',
    mal: { o: '#1a120c', c: '#ded6c2', n: '#cfc4a8', f: '#c8b898', m: '#7a5a3c', t: '#dcd0b4', r: '#8a4a2a', s: '#8a4a2a', z: '#6a3420', y: '#8a4a2a', k: '#6a4026', w: '#9aa0a4', x: '#b4b8ba', p: '#1e1a18', a: '#a8aeb2', u: '#6a4026', g: '#6a4026' },
  },
  chiffchaff: {
    look: 'alike',
    same: 'Males and females look alike; the male is a little heavier.',
    life: 'She builds the domed nest near the ground, incubates and does most of the feeding, while the male defends the territory and sings his name: "chiff-chaff".',
    incub: 'f', feed: 'f', sing: 'm',
  },
  moorhen: {
    look: 'alike',
    same: 'Males and females look alike; the male is slightly larger.',
    life: 'He builds the base and she lines it. Both incubate, he mostly at night, and both care for the chicks.',
    incub: 'both', night: 'm', feed: 'both', sing: 'both',
  },
  stockdove: {
    look: 'alike',
    same: 'Males and females look alike; the male is slightly larger.',
    life: 'Both incubate, and both feed the young on "crop milk".',
    incub: 'both', feed: 'both', sing: 'both',
  },
  blackredstart: {
    look: 'clear',
    m: 'Sooty grey-black, with a black face and breast and a white wing panel.',
    f: 'Plain grey-brown all over. Both have the red tail — and young males look like females.',
    life: 'She builds the nest and incubates; both feed the chicks. The male sings his scratchy song from the rooftops.',
    incub: 'f', feed: 'both', sing: 'm',
    fem: { o: '#1a1816', c: '#5e5850', n: '#5e5850', f: '#5e5850', m: '#5e5850', i: '#5e5850', g: '#5e5850', b: '#1e1e22', t: '#6a645c', r: '#6a645c', s: '#6a645c', z: '#6a645c', y: '#8a847a', k: '#5e5850', w: '#4a4640', x: '#5a5650', p: '#3a3630' },
  },
  turtledove: {
    look: 'alike',
    same: 'Males and females look alike; she is a little duller and smaller.',
    life: 'Both build the flimsy nest, both incubate and both feed the young — and in one study, the males did the larger share of all three.',
    incub: 'both', feed: 'both', sing: 'both',
  },
  spottedfly: {
    look: 'alike',
    life: 'She does most of the building and all of the incubating; both feed the chicks.',
    incub: 'f', feed: 'both', sing: 'm',
  },
  wheatear: {
    look: 'clear',
    m: 'In spring: a blue-grey back, a black mask and wings, and a buff throat.',
    f: 'Sandy-brown above and buff below, with browner wings and no black mask. Both flash the white rump and the black "T" on the tail.',
    life: 'She builds while he sings and makes song flights; she does almost all the incubating, and both feed the chicks.',
    incub: 'f', feed: 'both', sing: 'm',
    fem: { c: '#a8957a', n: '#a8957a', f: '#8a7660', m: '#7a6650', g: '#8a7660', i: '#e8dcc8', t: '#ecd8b8', r: '#e8cca4', s: '#e8cca4', z: '#e8cca4', y: '#f2e8d8', k: '#a8957a', w: '#6a5844', x: '#6a5844', p: '#4a3c30' },
  },
  greywagtail: {
    look: 'clear',
    m: 'In spring: a black throat edged by a white moustache, and bright yellow underparts.',
    f: 'Her throat is usually whitish, and her yellow is paler.',
    life: 'She builds the nest. She, or both, incubate for 12–14 days, and both feed the chicks.',
    incub: 'fm', feed: 'both', sing: 'both',
    fem: { t: '#f0ece0', r: '#ecd890', s: '#ecd890', z: '#ecd890', y: '#f2e490', u: '#d4cc58' },
  },
  siskin: {
    look: 'clear',
    m: 'A black cap and chin, and a yellow face and breast.',
    f: 'Duller grey-green and streaked, with a pale belly and no black cap.',
    life: 'She builds while he brings some of the material, and incubates alone while he feeds her; both feed the chicks. The male sings.',
    incub: 'f', mate: true, feed: 'both', sing: 'm',
    fem: { c: '#7a8a58', n: '#8a9a60', f: '#b8c488', m: '#6a7a48', g: '#6a7a48', i: '#c8d098', t: '#d8dcb8', h: '#d8dcb8', r: '#d8dca8', s: '#d8dca8', z: '#7a8a50', y: '#f0f0e4', k: '#7a8c50', x: '#d8cc58', u: '#c8c870' },
  },
  swan: {
    look: 'subtle',
    m: 'The cob: bigger, with a larger black knob at the base of the bill.',
    f: 'The pen: smaller, with a smaller knob.',
    life: 'He starts the huge nest and she joins in. She does most of the incubating, for about 36 days, and both care for the cygnets for four to five months.',
    incub: 'fm', feed: 'self', sing: 'both',
    mods: { m: ['knob'] },
    juv: { c: '#a89a8e', n: '#a89a8e', f: '#a89a8e', m: '#a89a8e', i: '#a89a8e', t: '#a89a8e', r: '#b0a498', s: '#b0a498', z: '#b0a498', y: '#b8aca0', k: '#a09286', w: '#aa9c90', x: '#988a7e', p: '#9a8c80', a: '#a09286', u: '#a09286', b: '#6a5e5a', g: '#4a4040', o: '#5a5048' },
  },
  buzzard: {
    look: 'alike',
    same: 'Males and females look alike — though buzzards vary a lot from bird to bird, from pale to dark — and she is about 15% heavier.',
    life: 'Both build. She does most of the incubating; at first the male brings all the prey while she broods and feeds the chicks, and later both hunt.',
    incub: 'fm', mate: true, feed: 'mf', sing: 'both',
  },
  tengmalm: {
    look: 'alike',
    same: 'Males and females look alike, but she is much larger.',
    life: 'She incubates alone; for the first three weeks the male brings all the food. Males sing to advertise a nest hole, and often come back to the same site year after year.',
    incub: 'f', mate: true, feed: 'mf', sing: 'm',
  },
  dunnock: {
    look: 'alike',
    same: 'Males and females look alike: both sexes are coloured the same.',
    life: 'The nest is hidden low in a thicket. The female does nearly all the incubating; then both parents feed the chicks. Often a female has two males, and the second may help to feed them too.',
    incub: 'f', feed: 'both', sing: 'm',
  },
  greenfinch: {
    look: 'clear',
    m: 'Bright olive-green, with yellow flashes on the wings and tail.',
    f: 'Duller and browner, with less yellow.',
    life: 'She builds the nest, with her mate keeping her company, and incubates alone while he feeds her on the nest. Both feed the chicks. The male sings.',
    incub: 'f', mate: true, feed: 'both', sing: 'm',
    fem: { c: '#7a7a56', n: '#7a7a56', f: '#8a8a62', m: '#6e6c4e', i: '#8a8a62', t: '#9a9a70', r: '#a2a074', s: '#a2a074', z: '#8a8a5e', y: '#bcb890', k: '#6e6c4c', x: '#d8c862', u: '#94985c' },
  },
  coaltit: {
    look: 'alike',
    life: 'She incubates alone; then both parents feed the chicks. The male does most of the singing.',
    incub: 'f', feed: 'both', sing: 'm',
  },
  mistlethrush: {
    look: 'alike',
    life: 'She builds the nest, sometimes with his help, and does most of the incubating; both feed the chicks. The male sings.',
    incub: 'fm', feed: 'both', sing: 'm',
  },
  treesparrow: {
    look: 'alike',
    same: 'Males and females look alike: both have the chestnut cap and the black cheek spot.',
    life: 'Both build the nest and both incubate, she the larger share; both feed the chicks.',
    incub: 'fm', feed: 'both', sing: 'both',
  },
  reedbunting: {
    look: 'clear',
    m: 'A black head with a white collar and moustache. After the autumn moult, pale feather tips hide the black until they wear off over the winter.',
    f: 'A brown, streaky head with no black.',
    life: 'She builds the nest alone, with him keeping her company, and incubates alone; both feed the chicks. The male sings.',
    incub: 'f', feed: 'both', sing: 'm',
    fem: { c: '#7a5a3a', n: '#c8b8a0', f: '#8a6a4a', m: '#5a4430', t: '#e8dcc8', g: '#3a2c20', h: '#e8dcc8', b: '#5a4a3e', r: '#e0d4c0', s: '#e0d4c0', z: '#7a5a3a', y: '#ece4d6' },
    eclipse: { s: [AUTUMN], col: { c: '#3a2e24', f: '#4a3a2c', m: '#2e241c', g: '#2e241c', t: '#6a5a4a', n: '#dcd2c2' } },
  },
  coot: {
    look: 'alike',
    same: 'Males and females look alike — but their calls differ: hers is a croaking "krök", his a high, sharp "pix".',
    life: 'He brings most of the material and she builds it in; he often makes one or two extra platforms to rest on. Both incubate, she longer and more often, and both feed the chicks.',
    incub: 'both', feed: 'both', sing: 'both', fsong: 'cootF',
  },
  reedling: {
    look: 'clear',
    m: 'A pale grey head with a drooping black moustache, and black under the tail.',
    f: 'Paler, with a browner head: no moustache, and no black under the tail.',
    life: 'Both build the cup-shaped nest and take turns on the eggs; both feed the chicks.',
    incub: 'both', feed: 'both', sing: 'both',
    fem: { c: '#c4a888', n: '#c4a888', f: '#e6d8c8', m: '#c4a888', i: '#c4a888', t: '#f0e8dc', r: '#e6d6c4', s: '#e6d6c4', z: '#e6d6c4' },
  },
  oystercatcher: {
    look: 'alike',
    life: 'The nest is a bare scrape. Both incubate, and both feed the chicks, which leave the nest soon after hatching.',
    incub: 'both', feed: 'both', sing: 'both',
  },
  wryneck: {
    look: 'alike',
    life: 'No nest is built: the eggs lie on the floor of the hole. While she is laying only the female warms them; then both take turns, she the larger share. Both feed the chicks, and pairs often sing in a duet.',
    incub: 'fm', feed: 'both', sing: 'both',
  },
  sparrowhawk: {
    look: 'clear',
    m: 'Slate-grey above, with orange cheeks and fine orange barring below.',
    f: 'Grey-brown above, with grey-brown barring below. She is up to 25% bigger, and up to twice as heavy.',
    life: 'The male does most of the building. She incubates almost entirely alone while he hunts for both of them; later both hunt for the chicks.',
    incub: 'f', mate: true, feed: 'mf', sing: 'both',
    fem: { c: '#6a6460', n: '#c8bcb0', f: '#c8bcb0', m: '#5a5450', t: '#f4f0ea', r: '#e8e0d4', s: '#e8e0d4', z: '#6a5a50', y: '#f0ece4', k: '#6a6460', w: '#6a6460', x: '#5a5450', a: '#6a6460', u: '#6a6460' },
  },
  goldeneye: {
    look: 'clear',
    m: 'Black and white, with a glossy dark green head and a round white spot in front of the golden eye.',
    f: 'A chocolate-brown head, a white collar and a grey body.',
    life: 'She incubates alone; the drake leaves before the ducklings hatch. Once the last one has hatched and dried, they jump from the hole and she leads them to the water. His courtship call is a nasal rattle, hers a hoarse "garr".',
    incub: 'f', feed: 'self', care: 'f', sing: 'both', fsong: 'goldeneyeF',
    eggs: 'She keeps them warm on her own; the drake has already gone.',
    chicks: 'The day after hatching they jumped from the box. Their mother leads them on the water, where they find their own food.',
    mods: { m: ['cheekSpot'] },
    fem: { c: '#6a3e24', n: '#6a3e24', f: '#6a3e24', m: '#6a3e24', i: '#6a3e24', b: '#3a3a3e', t: '#f4f4f0', r: '#a8a8b0', s: '#a8a8b0', z: '#a8a8b0', y: '#c8c8cc', k: '#6e6e78', w: '#8a8a94', x: '#f4f4f0', u: '#6e6e78' },
  },
  blackwoodpecker: {
    look: 'clear',
    m: 'All black with a pale bill, and red over the whole crown.',
    f: 'Red only on the back of the head.',
    life: 'Both chisel the nest hole. They take turns on the eggs, the male at night, and both feed the chicks.',
    incub: 'both', night: 'm', feed: 'both', sing: 'both',
    fem: { c: '#141416' },
  },
  peregrine: {
    look: 'alike',
    same: 'Males and females look alike, but she is clearly bigger: up to 30% larger.',
    life: 'No nest is built: the eggs lie in a scrape on the ledge. The female does most of the incubating while the male brings her prey; later both hunt for the chicks.',
    incub: 'fm', mate: true, feed: 'mf', sing: 'both',
  },

  // ---------------------------------------------------------------- common birds of the valley
  sparrow: {
    look: 'clear',
    m: 'A grey crown, chestnut sides to the head, a black bib and a streaky chestnut back.',
    f: 'Buff-brown and streaked, with a pale stripe behind the eye; no black or grey.',
    life: 'The male starts the nest and the female helps; she does most of the incubating.',
    incub: 'fm', feed: 'both', sing: 'both',
    fem: { c: '#8a7a64', n: '#8a7a64', f: '#c8bca8', m: '#d2c4a8', g: '#8a7a64', h: '#c8bca8', t: '#cfc4b2', b: '#b8a888', r: '#cfc6b6', s: '#cfc6b6', z: '#cfc6b6', y: '#e0dacc', k: '#9a7a54', w: '#8a6a48', x: '#e0d8c8' },
  },
  starling: {
    look: 'subtle',
    m: 'In spring the base of his yellow bill is blue-grey; long, loose throat feathers and fewer spots.',
    f: 'In spring the base of her bill is pinkish; she is more spotted, with a pale ring around the iris.',
    life: 'He starts the nest and decorates it with fresh green herbs, which she throws out. Both incubate, she more and alone at night; both feed the chicks.',
    incub: 'both', night: 'f', feed: 'both', sing: 'both',
    mods: { m: ['billBase'], f: ['billBase'] },
    mal: { h: '#6a7ea0', z: '#9a9888' },
    fem: { h: '#e8a8a0', z: '#e4e0d0' },
  },
  magpie: {
    look: 'alike',
    same: 'Males and females look alike; she is a little smaller.',
    life: 'She incubates while he brings her food.',
    incub: 'f', mate: true, sing: 'both',
  },
  woodcock: {
    look: 'alike',
    same: 'Males and females look alike; the male is larger.',
    life: 'She incubates. At dusk in spring the males fly slow "roding" circuits over the woods.',
    incub: 'f', sing: 'both',
  },
  littleowl: {
    look: 'alike',
    life: 'She incubates while he brings her food.',
    incub: 'f', mate: true, sing: 'both',
  },
  crow: {
    look: 'alike',
    life: 'She incubates while he brings her food.',
    incub: 'f', mate: true, sing: 'both',
  },
  gull: {
    look: 'alike',
    same: 'Males and females look alike: both wear the chocolate-brown hood in summer, and only a dark ear-spot in winter.',
    sing: 'both',
  },
  collareddove: {
    look: 'alike',
    life: 'Both incubate: the female through the night, the male by day.',
    incub: 'both', night: 'f', sing: 'both',
  },
  rook: {
    look: 'alike',
    life: 'He finds the sticks and she places them. She incubates while he brings her food.',
    incub: 'f', mate: true, sing: 'both',
  },
  fieldfare: {
    look: 'alike',
    same: 'Males and females look alike; the female is a little browner.',
    sing: 'both',
  },
  redwing: {
    look: 'alike',
    sing: 'both',
  },

  // ---------------------------------------------------------------- rare visitors
  hoopoe: {
    look: 'alike',
    life: 'She incubates alone while he brings her food.',
    incub: 'f', mate: true, sing: 'both',
  },
  oriole: {
    look: 'clear',
    m: 'Brilliant golden-yellow, with black wings and tail.',
    f: 'Green above and pale below, with fine dark streaks.',
    life: 'She builds the hanging cup — he sometimes brings material — and does most of the incubating; both feed the chicks.',
    incub: 'fm', feed: 'both', sing: 'm',
    fem: { o: '#1e2008', c: '#a8b040', n: '#a8b040', f: '#b8bc58', m: '#5a5a3a', i: '#b8bc58', b: '#a8606a', t: '#e8e6d0', r: '#dedcc4', s: '#8a8a6a', z: '#8a8a6a', y: '#ece8b0', k: '#9aa83a', w: '#4a5030', x: '#9aa060', p: '#383c28', a: '#5a6034', u: '#b8c040' },
  },
  waxwing: {
    look: 'subtle',
    m: 'A sharp-edged black bib, more red "wax" tips on the wing, and a broad yellow tail band.',
    f: 'The lower edge of her bib is blurred; fewer waxy tips and a narrower tail band.',
    life: 'Both build the nest. She incubates, and her mate feeds her.',
    incub: 'f', mate: true, sing: 'both',
    fem: { t: '#2a2224', x: '#d8c050' },
  },
  osprey: {
    look: 'subtle',
    m: 'Slimmer, with a faint breast band or none.',
    f: 'A bolder, darker "necklace" across the breast.',
    sing: 'both',
    mal: { z: '#b8a08a' },
    fem: { z: '#6a4c34' },
  },
  bluethroat: {
    look: 'clear',
    m: 'A glossy blue throat with a red or white spot in the middle, edged below with black and rufous bands.',
    f: 'A cream throat framed by a dark moustache and a blackish band of spots; little or no blue. Young males look like females.',
    sing: 'm',
    fem: { t: '#f0e8d8', h: '#f0e8d8', r: '#e8dcc8', s: '#3a3430', z: '#8a7058' },
  },
  hawfinch: {
    look: 'subtle',
    m: 'Richer colours, and slightly heavier.',
    f: 'A little paler and greyer, with a greyer panel on the wing.',
    life: 'He picks the site and starts the twig base, then she takes over. She incubates, and at first he passes her food.',
    incub: 'f', mate: true, sing: 'both',
    fem: { c: '#a87a4c', n: '#9a9aa0', f: '#b8885a', r: '#c0a088', s: '#c0a088', z: '#c0a088', y: '#d0b8a4', w: '#6a6a78' },
  },
  redkite: {
    look: 'alike',
    same: 'Males and females look alike; she is heavier.',
    life: 'He brings the sticks and she places them. She does most of the incubating, fed by the male.',
    incub: 'fm', mate: true, sing: 'both',
  },
  crane: {
    look: 'alike',
    same: 'Males and females look alike; the male is larger.',
    life: 'Pairs trumpet in duet — and it is the female who starts.',
    sing: 'both',
  },
  wallcreeper: {
    look: 'alike',
    same: 'In winter both have a pale throat. In the breeding season the male\'s throat turns black, while the female\'s stays mostly pale.',
    life: 'She builds the nest and incubates, fed by her mate. Both sexes sing.',
    incub: 'f', mate: true, sing: 'both',
  },
  spoonbill: {
    look: 'alike',
    same: 'Males and females look alike; the male is larger, with a longer bill.',
    sing: 'both',
  },
  seaeagle: {
    look: 'alike',
    same: 'Males and females look alike, but she can be a quarter heavier — and her calls are deeper.',
    sing: 'both',
  },
  rosystarling: {
    look: 'subtle',
    m: 'Glossy black and clean pink, with a long, shaggy crest.',
    f: 'Duller, with a shorter crest and a less clear-cut border between the pink and the black.',
    sing: 'both',
    fcrest: 'sweptShort',
    fem: { c: '#2e2a2e', n: '#2e2a2e', f: '#2e2a2e', m: '#2e2a2e', i: '#2e2a2e', t: '#2e2a2e', r: '#e0b8b4', s: '#e0b8b4', z: '#e0b8b4', y: '#e4c0bc', k: '#dcb0ac', u: '#dcb0ac', w: '#2e2a34' },
  },
};

const sexWord = (sx) => (sx === 'm' ? 'male' : sx === 'f' ? 'female' : 'young');
const SEX_LOOK_LABEL = { clear: 'Easy to tell apart', subtle: 'Tricky to tell apart', alike: 'Males and females look alike' };

// Can you tell this bird's sex by looking at it?
function canSex(spId) { const s = SEXES[spId]; return !!s && s.look !== 'alike'; }

// Which sprite to draw for a bird of this sex ('m', 'f' or 'j' for a youngster) in this season:
// '' the male (the species' own palette), 'f' the female, 'e' a male in eclipse, 'j' a youngster
function sexVariant(spId, sex, season) {
  const s = SEXES[spId];
  if (!s) return '';
  if (sex === 'j') return s.juv ? 'j' : sexVariant(spId, 'f', season) || sexVariant(spId, 'm', season);
  if (sex === 'f') return s.fem || s.fcrest || (s.mods && s.mods.f) ? 'f' : '';
  if (s.eclipse && season != null && s.eclipse.s.includes(season)) return 'e';
  return s.mal || (s.mods && s.mods.m) ? 'm' : '';
}

const _night = (clock) => clock >= 20 * 60 + 30 || clock < 5 * 60 + 40;

// The one parent of a penduline tit brood: usually the female
function oneParent(nestId) { return hashf(nestId, 77, 3) < 0.7 ? 'f' : 'm'; }

// Who is on the eggs now (clock in game minutes since midnight)
function sitterSex(spId, clock, nestId) {
  const s = SEXES[spId] || {};
  const inc = s.incub || 'both';
  if (inc === 'one') return oneParent(nestId);
  if (inc === 'f') return 'f';
  if (s.mshift) return s.mshift.some(([a, b]) => clock >= a && clock < b) ? 'm' : 'f';
  if (_night(clock) && s.night) return s.night;
  // by day: shifts of two game hours in turns, or every fourth turn for the male if she does most
  const shift = Math.floor((clock + (nestId % 4) * 30) / 120);
  if (inc === 'fm') return shift % 4 === 1 ? 'm' : 'f';
  return shift % 2 ? 'm' : 'f';
}

// What a bird of this sex sings or calls: the species' song, the female's own call, or nothing
function songFor(spId, sex) {
  if (sex === 'j') return null;
  const s = SEXES[spId];
  if (!s || !sex) return spId;
  if (sex === 'f' && s.fsong) return s.fsong;
  if (s.sing === 'm') return sex === 'm' ? spId : null;
  if (s.sing === 'f') return sex === 'f' ? spId : null;
  return spId;
}

// A line for the nest screen: who is keeping the eggs warm, or who brings the food
function eggsLine(spId) {
  const s = SEXES[spId] || {};
  if (s.eggs) return s.eggs;
  switch (s.incub) {
    case 'f': return s.mate ? 'She keeps them warm, and he brings her food.' : 'She keeps them warm on her own.';
    case 'fm': return s.mshift ? 'She keeps them warm; he takes over at dawn and dusk.' : 'She does most of the sitting; he takes a turn now and then.';
    case 'one': return 'Only one parent stays to keep them warm.';
    default: return s.night ? 'The parents take turns — ' + (s.night === 'm' ? 'he' : 'she') + ' sits through the night.' : 'The parents take turns keeping them warm.';
  }
}
function chicksLine(spId) {
  const s = SEXES[spId] || {};
  if (s.chicks) return s.chicks;
  switch (s.feed) {
    case 'f': return 'The mother brings nearly all the food.';
    case 'mf': return 'At first he brings the food while she keeps them warm; later both feed them.';
    case 'one': return 'One parent raises them alone.';
    case 'self': return s.care === 'f' ? 'They find their own food; their mother keeps watch.' : 'They find their own food while the parents keep watch.';
    default: return 'Both parents bring food all day.';
  }
}
