// One line after every roll. Short, credited, and picked by how the roll went.
export type Mood = 'high' | 'low' | 'any';
export interface Quote { text: string; by: string }
const q = (text: string, by: string): Quote => ({ text, by });
const DM = 'The Dungeon Master';

export const QUOTES: Record<Mood, Quote[]> = {
  high: [
    q('My friends, you bow to no one.', 'Aragorn, The Return of the King'),
    q('Even the smallest person can change the course of the future.', 'Galadriel, The Fellowship of the Ring'),
    q('Great, kid. Don’t get cocky.', 'Han Solo, Star Wars'),
    q('Impressive. Most impressive.', 'Darth Vader, The Empire Strikes Back'),
    q('The Force will be with you. Always.', 'Obi-Wan Kenobi, Star Wars'),
    q('Random chance seems to have operated in our favor.', 'Spock, Star Trek'),
    q('Things are only impossible until they’re not.', 'Jean-Luc Picard, Star Trek: The Next Generation'),
    q('Go for the eyes, Boo! Go for the eyes!', 'Minsc, Baldur’s Gate'),
    q('Praise the sun!', 'Solaire of Astora, Dark Souls'),
    q('Inconceivable!', 'Vizzini, The Princess Bride'),
    q('Describe how you finish it.', DM),
    q('The table goes quiet. Then it goes very loud.', DM),
    q('The bard is already writing the song.', DM),
  ],
  low: [
    q('Fool of a Took!', 'Gandalf, The Fellowship of the Ring'),
    q('Fly, you fools!', 'Gandalf, The Fellowship of the Ring'),
    q('I have no memory of this place.', 'Gandalf, The Fellowship of the Ring'),
    q('It’s a trap!', 'Admiral Ackbar, Return of the Jedi'),
    q('I find your lack of faith disturbing.', 'Darth Vader, Star Wars'),
    q('I have a bad feeling about this.', 'Everyone, Star Wars'),
    q('It is possible to commit no mistakes and still lose. That is not weakness, that is life.', 'Jean-Luc Picard, Star Trek: The Next Generation'),
    q('I’m a doctor, not a bricklayer.', 'Leonard McCoy, Star Trek'),
    q('I used to be an adventurer like you. Then I took an arrow in the knee.', 'A guard, Skyrim'),
    q('’Tis but a scratch.', 'The Black Knight, Monty Python and the Holy Grail'),
    q('Don’t panic.', 'The Hitchhiker’s Guide to the Galaxy'),
    q('Your sword leaves your hand. It was a good sword.', DM),
    q('The goblin looks embarrassed for you.', DM),
    q('The rope was not tied to anything.', DM),
  ],
  any: [
    q('All we have to decide is what to do with the time that is given us.', 'Gandalf, The Fellowship of the Ring'),
    q('Not all those who wander are lost.', 'J.R.R. Tolkien, The Fellowship of the Ring'),
    q('One does not simply walk into Mordor.', 'Boromir, The Fellowship of the Ring'),
    q('There is always hope.', 'Aragorn, The Two Towers'),
    q('And my axe!', 'Gimli, The Fellowship of the Ring'),
    q('Never tell me the odds.', 'Han Solo, The Empire Strikes Back'),
    q('Do. Or do not. There is no try.', 'Yoda, The Empire Strikes Back'),
    q('In my experience, there’s no such thing as luck.', 'Obi-Wan Kenobi, Star Wars'),
    q('This is the way.', 'The Mandalorian'),
    q('Make it so.', 'Jean-Luc Picard, Star Trek: The Next Generation'),
    q('Live long and prosper.', 'Spock, Star Trek'),
    q('Fascinating.', 'Spock, Star Trek'),
    q('Resistance is futile.', 'The Borg, Star Trek: The Next Generation'),
    q('You must gather your party before venturing forth.', 'Baldur’s Gate'),
    q('It’s dangerous to go alone! Take this.', 'An old man, The Legend of Zelda'),
    q('Stay awhile and listen.', 'Deckard Cain, Diablo'),
    q('Fear is the mind-killer.', 'Frank Herbert, Dune'),
    q('Are you sure you want to do that?', DM),
    q('The door was unlocked the whole time.', DM),
    q('The chest blinks.', DM),
    q('You all meet in a tavern. Again.', DM),
  ],
};

/** Same seed, same quote, so a shared roll shows it too. Never the same line twice in a row. */
export function pickQuote(mood: Mood, seed: number, last?: string): Quote {
  const list = QUOTES[mood];
  const i = (Math.imul(seed ^ (seed >>> 13), 0x9e3779b1) >>> 0) % list.length;
  return list[i].text === last ? list[(i + 1) % list.length] : list[i];
}

/** How a roll went: a natural 20 or 1, or every kept die on its best or worst face. */
export function moodOf(natural: string | undefined, dice: { value: number; sides: number }[]): Mood {
  if (natural === 'crit') return 'high';
  if (natural === 'fumble') return 'low';
  if (dice.length && dice.every((d) => d.value === d.sides)) return 'high';
  if (dice.length && dice.every((d) => d.value === 1)) return 'low';
  return 'any';
}
