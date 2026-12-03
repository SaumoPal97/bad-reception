/**
 * The Sample_Post data: nine invented posts from the invented town of Hollowmere, the same
 * town as the Broadcast. `feed.ts` turns them into `article` elements, `avatar.ts` draws
 * each Avatar from the handle and `photo.ts` draws each Feed_Photo from its kind.
 *
 * Plain data only: no DOM, Chrome, timer, clock or random source.
 */

/** The four Feed_Photo pictures `photo.ts` can draw. */
export type PhotoKind = 'moon-over-roofs' | 'loaf' | 'kite' | 'cat-on-sill';

/**
 * One invented post.
 *
 * - `name`: the account name, made up so it reads as no real person or brand.
 * - `handle`: lower case, starting with `@`, unique in SAMPLE_POSTS.
 * - `age`: a short age shown as page text, such as "2m" or "1h".
 * - `text`: at most 140 characters, with no link, like count or real-site name.
 * - `photo`: the Feed_Photo kind, or `null` for a text-only post.
 * - `photoAlt`: the `alt` text describing the Feed_Photo; non-empty exactly when `photo`
 *   is not `null`, and `null` otherwise.
 */
export interface SamplePost {
  readonly name: string;
  readonly handle: string;
  readonly age: string;
  readonly text: string;
  readonly photo: PhotoKind | null;
  readonly photoAlt: string | null;
}

/**
 * The nine Sample_Posts in feed order, newest first, as in the design's table.
 *
 * Invariants: exactly nine posts, five of them with a Feed_Photo covering all four
 * PhotoKinds (Requirement 11.1); every name and handle invented, every handle lower case,
 * starting with `@` and unique; every text at most 140 characters with no URL, like count
 * or real broadcaster, phone maker, network, social network or video site name
 * (Requirement 11.2, 18.4); `photoAlt` is a non-empty description exactly when `photo` is
 * set (Requirement 11.7).
 */
export const SAMPLE_POSTS: readonly SamplePost[] = [
  {
    name: 'Pip Gloamwhistle',
    handle: '@pip.gloamwhistle',
    age: '2m',
    text: "Moon's enormous tonight. Went up on the roof with a flask of cocoa and forgot to come down.",
    photo: 'moon-over-roofs',
    photoAlt: 'A full moon over a row of crooked roofs',
  },
  {
    name: 'Crumbcatcher Bakes',
    handle: '@crumbcatcher.bakes',
    age: '9m',
    text: 'Pumpkin seed loaf is out of the oven. Twelve left, and the thirteenth is already gone.',
    photo: 'loaf',
    photoAlt: 'A round loaf of bread scattered with pumpkin seeds',
  },
  {
    name: 'Agnes Thimbleby-Cray',
    handle: '@agnes.thimbleby',
    age: '14m',
    text: "Reminder: the library's lantern walk starts at the old bridge at seven. Bring a scarf.",
    photo: null,
    photoAlt: null,
  },
  {
    name: 'Wobbly Kite Co-op',
    handle: '@wobblykite.coop',
    age: '31m',
    text: 'Wind finally turned. Six kites up over the common and only one in a tree.',
    photo: 'kite',
    photoAlt: 'Diamond-shaped kites flying high over a green common',
  },
  {
    name: 'Dr Ozias Fernwick',
    handle: '@fernwick.observes',
    age: '1h',
    text: 'Counted forty-one bats over the mill pond at dusk. Last week it was thirty-eight.',
    photo: null,
    photoAlt: null,
  },
  {
    name: 'Bramble the Cat',
    handle: '@bramble.the.cat',
    age: '2h',
    text: 'I have chosen this windowsill. The windowsill has not been consulted.',
    photo: 'cat-on-sill',
    photoAlt: 'A cat sitting on a windowsill against the night sky',
  },
  {
    name: 'Tamsin Owlbury',
    handle: '@tamsin.owlbury',
    age: '3h',
    text: "Is anyone else's radio picking up a choir at three in the morning, or just mine?",
    photo: null,
    photoAlt: null,
  },
  {
    name: 'Sock Drawer Monthly',
    handle: '@sockdrawer.monthly',
    age: '5h',
    text: 'This month: odd socks, and the people who refuse to throw them away.',
    photo: null,
    photoAlt: null,
  },
  {
    name: 'Hollowmere Lantern Club',
    handle: '@lantern.club',
    age: '8h',
    text: 'Forty lanterns finished. Thank you to everyone who brought glue and patience.',
    photo: 'moon-over-roofs',
    photoAlt: 'The moon rising over the rooftops of Hollowmere',
  },
];
