/*
 * Site settings.
 *
 * managerSalt / managerHash : the Manager passcode, stored only as a salted hash.
 *                             The passcode itself is NOT in this file.
 * pairDiscount              : pesos taken off for every PAIR of two different flavours
 *                             (300 + 300 = 600, minus 100 = 500).
 * supabaseUrl / supabaseKey: connect the shop database (see SETUP-DATABASE.md). Leave both
 *                             empty to stay in demo mode (data saved only in each browser).
 *                             The key is the public "anon" key - it is safe in a website.
 * managerChatUrl            : (optional) your Messenger / Facebook chat link, e.g.
 *                             "https://m.me/YourPageName". When set, customers get a
 *                             "Send to manager" button after they tap Buy or Reserve.
 */
var PZ_CONFIG = {
  managerSalt: "697eeb0a746d3b9dee46130474fafd44",
  managerHash: "966956bf372bb90282e9dd072c120511edae55a4f9a872aded3518e981025ef9",
  pairDiscount: 100,
  supabaseUrl: "",
  supabaseKey: "",
  managerChatUrl: ""
};
