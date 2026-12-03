/**
 * The Sample_Feed: the invented posts of `feed-data.ts` as a scrolling region inside the
 * Phone_Screen, with Avatars and Feed_Photos painted in code and shown as `data:` images,
 * so the Phone_Renderer sees an ordinary feed and its image reveal applies.
 *
 * DOM module. Nodes are built with `createElement` and text is set through `textContent`
 * only. Nothing here scrolls the feed (Requirement 11.8) or focuses anything.
 */

import { createEl } from '../content/shared/dom';
import { avatarShapes } from './avatar';
import { SAMPLE_POSTS } from './feed-data';
import { paintShapes } from './painter';
import { PHOTO_SIZE, photoShapes } from './photo';
import type { Shape } from './shapes';

/** The Avatar raster size in pixels: twice its 40 px box, so it stays crisp on 2× screens. */
const AVATAR_PX = 80;

/** The Avatar's box in CSS pixels. */
const AVATAR_CSS_PX = 40;

/** The built Sample_Feed. */
export interface SampleFeed {
  /** The Sample_Feed: the Phone_Renderer's Feed_Region. */
  readonly region: HTMLElement;
  /** The Feed_Photos, in feed order. */
  readonly photos: readonly HTMLImageElement[];
}

/** Paints shapes from the unit box onto a scratch canvas and returns a PNG `data:` URL, or "". */
function pictureUrl(canvas: HTMLCanvasElement, shapes: readonly Shape[], width: number, height: number): string {
  try {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return '';
    ctx.clearRect(0, 0, width, height);
    paintShapes(ctx, shapes, width, height);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

/**
 * Builds the Sample_Feed.
 *
 * Invariants:
 * - the region is a `div` with class `feed`, `role="region"`, `aria-label="Sample feed"`
 *   and `tabindex="0"`, scrolled by its own `overflow-y: auto` (styles.css), so pointer,
 *   touch, wheel and, once focused, the arrow and page keys scroll it;
 * - it holds one `article` per Sample_Post, in SAMPLE_POSTS order: a 40 × 40 Avatar `img`
 *   with `alt=""` (the name is beside it), the account name, the handle, the age, the text
 *   as a `p`, and, for a post with a photo, an `img` with class `feed-photo`, its
 *   `photoAlt`, and width and height attributes of 480 × 360;
 * - every picture is painted once with `paintShapes` on one scratch canvas and set as
 *   `canvas.toDataURL('image/png')`; a picture that cannot be painted keeps no `src`;
 * - `photos` lists the Feed_Photo images in feed order; nothing scrolls the region.
 */
export function buildSampleFeed(doc: Document): SampleFeed {
  const scratch = doc.createElement('canvas');
  const region = createEl(doc, 'div', {
    className: 'feed',
    attrs: { role: 'region', 'aria-label': 'Sample feed', tabindex: '0' },
  });
  const photos: HTMLImageElement[] = [];

  for (const post of SAMPLE_POSTS) {
    const article = createEl(doc, 'article', { className: 'post' });

    const avatar = createEl(doc, 'img', {
      className: 'post-avatar',
      attrs: { alt: '', width: String(AVATAR_CSS_PX), height: String(AVATAR_CSS_PX) },
    });
    const avatarSrc = pictureUrl(scratch, avatarShapes(post.handle), AVATAR_PX, AVATAR_PX);
    if (avatarSrc !== '') avatar.src = avatarSrc;

    const who = createEl(doc, 'div', { className: 'post-who' });
    who.append(
      createEl(doc, 'span', { className: 'post-name', text: post.name }),
      createEl(doc, 'span', { className: 'post-handle', text: post.handle }),
    );
    const head = createEl(doc, 'div', { className: 'post-head' });
    head.append(avatar, who, createEl(doc, 'span', { className: 'post-age', text: post.age }));

    article.append(head, createEl(doc, 'p', { className: 'post-text', text: post.text }));

    if (post.photo !== null) {
      const photo = createEl(doc, 'img', {
        className: 'feed-photo',
        attrs: {
          alt: post.photoAlt ?? '',
          width: String(PHOTO_SIZE.width),
          height: String(PHOTO_SIZE.height),
          decoding: 'async',
        },
      });
      const src = pictureUrl(scratch, photoShapes(post.photo), PHOTO_SIZE.width, PHOTO_SIZE.height);
      if (src !== '') photo.src = src;
      photos.push(photo);
      article.append(photo);
    }

    region.append(article);
  }

  return { region, photos };
}
