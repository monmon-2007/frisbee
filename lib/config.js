export const MAX_PICKS = 3;

// Starting categories. Wildcard categories can be added on /admin during the party.
export const DEFAULT_CATEGORIES = {
  main: { emoji: '🍖', title: 'The Huddle Feast', sub: 'Best Main Dish', color: '#e63946' },
  dessert: { emoji: '🍰', title: 'Sweet Hammers', sub: 'Best Dessert', color: '#2a9d8f' },
  sweater: { emoji: '🎅', title: 'Layout of the Year', sub: 'Ugliest Christmas Sweater', color: '#ffb703' },
};
export const WILDCARD_COLORS = ['#8ecae6', '#c77dff', '#ff8fab', '#90be6d', '#f9844a'];

// Hype buttons on phones; they float up the TV screen.
export const REACTIONS = ['🔥', '🥏', '🎅', '😂', '👏', '🎄'];

// Shown when one device tries to log in as a second person.
// {real} = the name this device already used, {fake} = the name just typed.
export const FOUL_CALLS = [
  { call: 'TRAVEL!', text: 'This phone already threw a disc as {real}. Pivot back to your own name, {fake} will vote from their own phone.' },
  { call: 'PICK!', text: 'Play stops. {real} is setting a pick for {fake} and the whole sideline saw it.' },
  { call: 'DOUBLE TEAM!', text: 'One device, one marker. This one is already guarding {real}.' },
  { call: 'STALL TEN!', text: "You've been holding this phone as {real} for too long to suddenly become {fake}. Turnover." },
  { call: 'SPIRIT FOUL!', text: "Ultimate is self-officiated, {real}. We trusted you. Santa trusted you. The Spirit of the Game is weeping." },
  { call: 'NAUGHTY LIST!', text: "Santa checked the list twice. This phone shows up as {real} AND {fake}. That's not how lists work." },
  { call: 'OFFSIDES!', text: "{fake}'s vote is in {fake}'s pocket, not yours, {real}. Back to your own end zone." },
  { call: 'HAMMER DENIED!', text: "Nice try with the upside-down throw, {real}, but this device has a memory longer than Rudolph's nose." },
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
};
