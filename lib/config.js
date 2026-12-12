export const MAX_PICKS = 3;

// Starting categories. Wildcard categories can be added on /admin during the party.
export const DEFAULT_CATEGORIES = {
  main: { emoji: '🍖', title: 'The Huddle Feast', sub: 'Best Main Dish', color: '#e63946' },
  dessert: { emoji: '🍰', title: 'Sweet Hammers', sub: 'Best Dessert', color: '#2a9d8f' },
  sweater: { emoji: '🎅', title: 'Layout of the Year', sub: 'Ugliest Christmas Sweater', color: '#ffb703' },
};
export const WILDCARD_COLORS = ['#8ecae6', '#c77dff', '#ff8fab', '#90be6d', '#f9844a'];

// Hype buttons on phones; they float up the TV screen.
// Emoji, plus the organizers' faces ("c:<key>", see public/cast.js).
export const REACTIONS = ['c:pres', 'c:checkin', 'c:rudolph', 'c:security', '🔥', '🥏', '😂', '🎄'];

// Shown when one device tries to log in as a second person.
// {real} = the name this device already used, {fake} = the name just typed.
export const FOUL_CALLS = [
  { call: 'TRAVEL!', text: "Whoa whoa whoa. This phone has been jogging around as {real} all night and just tried to pivot into {fake}. That's a travel, and the Commissioner brought a sword to call it." },
  { call: 'PICK!', text: '{real} is setting a pick so {fake} can sneak a vote in. The whole sideline saw it. The Commissioner saw it. Your grandmother saw it.' },
  { call: 'DOUBLE TEAM!', text: "One phone, one marker. This phone is already guarding {real}. {fake} can get open on their own phone, thank you very much." },
  { call: 'STALL TEN!', text: "Stalling one… two… TEN. {real}, you've held this phone way too long to suddenly become {fake}. Turnover. Please don't make the man with the sword come over there." },
  { call: 'SPIRIT FOUL!', text: "Ultimate is self-refereed, {real}. We trusted you. Santa trusted you. And you tried to vote as {fake}? The Spirit of the Game is crying into its eggnog." },
  { call: 'NAUGHTY LIST!', text: "Santa checked the list twice. This phone is on it as {real} AND as {fake}. That's not how lists work. That's how coal works." },
  { call: 'OFFSIDES!', text: "{fake}'s vote lives in {fake}'s pocket, {real}. Back to your own end zone. Slowly. Hands where the Commissioner can see them." },
  { call: 'HAMMER DENIED!', text: "Cute upside-down throw, {real}, but you can't hammer a vote in as {fake}. This phone remembers everything. So does the guy with the sword." },
  { call: 'ET TU?!', text: "Et tu, {real}? Voting as {fake} at a CHRISTMAS party? The Centurion has unsheathed for far less." },
  { call: 'LAYOUT FAIL!', text: "{real} went full layout for {fake}'s ballot and landed face-first in the cookie table. Crumbs everywhere. No vote." },
];

// Shown when a private/incognito tab looks like a phone that recently voted as someone else.
// It might be an innocent lookalike phone, so these tease rather than accuse.
export const INCOGNITO_CALLS = [
  { call: 'INCOGNITO!', text: 'Sunglasses at night, {fake}? 🕶️ This private tab looks a LOT like the phone {real} used {mins} ago.' },
  { call: 'NICE DISGUISE!', text: "Fake mustache, private tab… but the refs think they recognise {real}'s phone from {mins} ago." },
  { call: 'JERSEY SWAP?', text: 'Changing jerseys at halftime? This private tab looks just like the phone {real} played on {mins} ago.' },
  { call: 'UNDERCOVER ELF!', text: "Going incognito at a Christmas party, {fake}? Santa sees you. He also saw {real} on a phone just like this {mins} ago." },
];

// Superlatives the TV hands out at the end of the night (computed from what already happened).
export const AWARD_TITLES = {
  fastest: { emoji: '⚡', title: 'Fastest Hands', blurb: 'First ballot of the night' },
  stalled: { emoji: '🐢', title: 'Most Stalled', blurb: 'Last to throw their first vote. Stall nine… stall ten…' },
  spirit: { emoji: '🚩', title: 'Least Spirited Player', blurb: 'Most fouls called on their phone' },
  kingmaker: { emoji: '👑', title: 'Kingmaker', blurb: 'Voted for the winner in every category' },
  oracle: { emoji: '🔮', title: 'The Oracle', blurb: 'Most correct winner predictions' },
  sneaky: { emoji: '🕶️', title: 'Secret Agent', blurb: 'Went incognito. We noticed.' },
  selfpass: { emoji: '🪞', title: 'Self-Pass Specialist', blurb: 'Voted for their own entry. Illegal in ultimate.' },
  corrupt: { emoji: '🍪', title: 'Most Corrupt', blurb: 'Most attempts to bribe the Commissioner' },
};

// How many podium places each award reveals. Anything not listed (wildcards) gets 3.
export const PODIUM_PLACES = { main: 3, dessert: 2, sweater: 2 };
export const placesFor = (key, cat) => Number(cat?.places) || PODIUM_PLACES[key] || 3;

// Bribe the Commissioner: what you offered, and why it was refused. Always refused.
export const BRIBE_GIFTS = [
  'a cookie', 'a suspiciously large tray of baklava', 'a half-eaten candy cane', 'two Timbits and a smile',
  'a hand-knitted ugly sweater', 'free frisbee lessons', '$3 and a gum wrapper', 'a homemade ornament',
  'the last slice of kunafa', 'a "World\'s Best Commissioner" mug',
];
export const BRIBE_REFUSALS = [
  'The Commissioner only accepts baklava. Real baklava.',
  'Denied. The Spirit of the Game cannot be bought. Rented, maybe.',
  'The sword is not for sale.',
  "He'd love to, but Santa is watching. Santa is ALWAYS watching.",
  'Bribes must be submitted in triplicate to the North Pole.',
  'Nice try. The Commissioner is lactose intolerant to corruption.',
  "Rejected. That's a travel. You can't run with a bribe.",
  'The Commissioner has been offered better bribes by actual reindeer.',
  "Your bribe has been forwarded to the Naughty List department.",
  'Denied. Also, he told everyone. Look at the TV.',
];

// Every third bribe a person tries goes all the way up to the President.
export const PRES_VETOES = [
  "President Kero has vetoed this bribe. He's offended you didn't bring enough for everyone.",
  'VETOED. The President only accepts bribes that include the whole team. Inclusivity first.',
  'President Kero read your offer, laughed, and signed a veto. Then he added you to the group chat anyway.',
  'Executive decision: no. The President is incorruptible. Also already full.',
  'The President has vetoed your bribe and scheduled a team-building exercise. Attendance mandatory.',
];
