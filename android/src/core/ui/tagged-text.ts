export interface TaggedPart {
  /** The name of the tag the piece sat in, `null` for plain text. */
  tag: string | null;
  text: string;
}

const TAGGED = /<(\w+)>(.*?)<\/\1>/g;

/**
 * A translated sentence with pieces marked in place, `tu acceptes nos
 * <terms>conditions</terms>`: the sentence stays one key in each language and
 * the screen decides what each tag looks like.
 */
export function splitTagged(sentence: string): TaggedPart[] {
  const parts: TaggedPart[] = [];
  let last = 0;
  for (const match of sentence.matchAll(TAGGED)) {
    if (match.index > last) {
      parts.push({ tag: null, text: sentence.slice(last, match.index) });
    }
    parts.push({ tag: match[1], text: match[2] });
    last = match.index + match[0].length;
  }
  if (last < sentence.length) {
    parts.push({ tag: null, text: sentence.slice(last) });
  }
  return parts;
}

/** What a screen reader says: the sentence without its tags. */
export function stripTags(sentence: string): string {
  return sentence.replace(TAGGED, "$2");
}
