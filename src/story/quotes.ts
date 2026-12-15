/**
 * Passages shown in a box when the wraith first enters a room.
 * Move them between rooms freely; at most one per room. Numbers past the last room
 * (there are 29) never show: those passages are waiting for a place.
 *
 * - `heading`: for passages written for Tapestry (shown above the text). None use it now: the four that
 *   did (Life, Destiny, Fate, Death) were replaced on 2026-12-15 with shorter public-domain quotations.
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
    text: 'The mind is its own place, and in itself\nCan make a Heav’n of Hell, a Hell of Heav’n.',
    attribution: 'John Milton, Paradise Lost',
  },
  {
    room: 7,
    text:
      'Time was a trickle of chilling blood. Red went brown. Brown went black. Memory fell apart. Sense fell apart. He saw nothing, heard nothing, felt nothing, and knew nothing except that he saw nothing, heard nothing, and felt nothing. Hope fell apart …',
    attribution: 'R.A. MacAvoy, Damiano',
  },
  {
    room: 10,
    text:
      'Time is like a river made up of the events which happen, and a violent stream; for as soon as a thing has been seen, it is carried away, and another comes in its place, and this will be carried away too.',
    attribution: 'Marcus Aurelius, Meditations (trans. George Long)',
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
    text: 'Why, this is hell, nor am I out of it.',
    attribution: 'Christopher Marlowe, Doctor Faustus',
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
    text:
      'The thing that hath been, it is that which shall be; and that which is done is that which shall be done: and there is no new thing under the sun.',
    attribution: 'Ecclesiastes 1:9',
  },
];
