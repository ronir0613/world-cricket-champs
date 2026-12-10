/* ==========================================================================
   Story Mode brands. Every company, product and channel in the story world
   is invented here (checked against real companies in the same trade), so
   the world feels lived in without naming anyone real. Change a name here
   and it changes everywhere: the script, the phone, the boards.
   ========================================================================== */

export const BRANDS = {
  bakery: "Kettleby's Bakery",          /* Jake's early shifts, Blackburn Road; Accrington's shirt sponsor */
  bats: "Marrick Willow",               /* the Bolton bat maker in Priya's first deal */
  drink: "Fettle Fuel",                 /* the sports drink in every dressing-room fridge */
  boots: "Stridewell",                  /* boots */
  tv: "Pennine Sport",                  /* the TV channel that shows the Roses */
  podcast: "The Long Handle",           /* Nadia Brook's cricket podcast */
  social: "Clipline",                   /* the social app on Jake's phone */
  league: "Moorside Building Society",  /* the league cup's sponsor */
  buses: "Redrose Runner",              /* the buses Dad drives, Accrington to Manchester */
  agency: "Sandhu Sports Management"    /* Priya's agency */
};

export const BRAND_NAMES = Object.values(BRANDS);

/* boundary boards at the story grounds (world.js design.boards): short,
   upper-case, the way they read from the far side */
export const STORY_BOARDS = {
  thorneyholme: [BRANDS.bakery, BRANDS.league, BRANDS.buses, "ACCRINGTON CC", BRANDS.drink],
  "old-trafford": [BRANDS.bats, BRANDS.drink, BRANDS.boots, "LANCASHIRE", BRANDS.tv, BRANDS.agency],
  headingley: [BRANDS.tv, BRANDS.drink, BRANDS.boots, "THE ROSES", BRANDS.bats, BRANDS.podcast]
};
