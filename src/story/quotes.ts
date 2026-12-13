/**
 * Passages shown in a box when the wraith first enters a room.
 * Move them between rooms freely; at most one per room. Numbers past the last room
 * (there are 18) never show: those passages are waiting for a place.
 *
 * - `heading`: for passages written for Tapestry (shown above the text).
 * - `attribution`: for quotations from other authors (shown below the text).
 * - Line breaks in `text` are kept (useful for verse).
 */
export interface Quote {
  /** 1-based room number. */
  room: number;
  heading?: string;
  text: string;
  attribution?: string;
}

export const QUOTES: Quote[] = [
  {
    room: 1,
    text:
      'The dead have highways … They have turnpikes and intersections. It is at these intersections, where the crowds of dead mingle and cross, that this forbidden highway is most likely to spill through into our world. Here the barriers that separate one reality from the next are worn thin with the passage of innumerable feet.',
    attribution: 'Clive Barker, The Book of Blood',
  },
  {
    room: 4,
    heading: 'Life',
    text:
      'You ask as if “life” were a thing. No, my friend, life is a process, not a thing in and of itself. It is in many ways akin to a force moving inexorably along a pattern of continuous action. Although, while process means change, change does not necessarily mean growth; it can also mean decay … or annihilation.',
  },
  {
    room: 7,
    text:
      'Time was a trickle of chilling blood. Red went brown. Brown went black. Memory fell apart. Sense fell apart. He saw nothing, heard nothing, felt nothing, and knew nothing except that he saw nothing, heard nothing, and felt nothing. Hope fell apart …',
    attribution: 'R.A. MacAvoy, Damiano',
  },
  {
    room: 10,
    heading: 'Destiny',
    text:
      'Destiny is just a term. People like to think their destiny is shaped by their choices. But destiny does not shape you. Destiny is nothing more than a chance combination of environment and circumstances, coupled with the unique abilities of a given person. Those abilities give rise to choices, it is true. What the choices determine, however, is your fate: both the choices you have already made … and the ones you have yet to make.',
  },
  {
    room: 13,
    text:
      'This is a place of punishment, Timothy. Those who believe they must atone inflict this place and its tortures upon themselves … Until they realize that THEY, and only they — not gods or demons — create their hell; and by this they are freed, and take their leave … This place is evil, Timothy, but perhaps a necessary evil.',
    attribution: 'Neil Gaiman, The Books of Magic',
  },
  {
    room: 16,
    text: 'Maybe if you spend your whole life worrying, then the only way your life will have meaning is if what you fear becomes real.',
    attribution: 'Sublime (2007 film)',
  },
  {
    room: 18,
    heading: 'Fate',
    text:
      'A person’s character is, ultimately, his fate. People move steadily from the womb to the grave. It matters very little where someone enters the world or where they leave it. What matters is the route in between. That route is your fate — but that fate is determined by your character.',
  },
  {
    room: 22,
    text:
      'Very few beings really seek knowledge in this world. Mortal or immortal, few really ask. On the contrary, they try to wring from the unknown the answers they have already shaped in their own minds — justifications, confirmations, forms of consolation without which they can’t go on. To really ask is to open the door to the whirlwind. The answer may annihilate the question and the questioner.',
    attribution: 'Anne Rice, The Vampire Lestat',
  },
  {
    room: 25,
    text: 'Hell is oneself,\nHell is alone, the other figures in it\nMerely projections. There is nothing to escape from\nAnd nothing to escape to. One is always alone.',
    attribution: 'T.S. Eliot',
  },
  {
    room: 27,
    text: 'The angel’s expression might have been called ironical, if irony were a thing that could be built on a foundation of pity …',
    attribution: 'R.A. MacAvoy, Damiano',
  },
  {
    room: 29,
    heading: 'Death',
    text:
      'I have had long to think about this concept you call “death” and I believe it is in some ways the final truth. Rather, the moment of final truth comes when you humans gaze into that unknown. People seem to know when the masquerade has ended, the posturing and swaggering is done … the party is over, as I believe one of your sayings would have it. With death gazing upon them, every person sees the end of their dreams. All of the “maybes” and “might-have-beens” have run out of time … and the person sits alone with precisely what he has become, no more and no less. That is that person’s fate. You may think of it as the … savings account of the soul at full maturity.',
  },
];
