/** Makes the spaces of French punctuation non-breaking, so no line starts with a sign. */
export function frenchSpaces(text: string): string {
  return text.replace(/ (?=[:;!?»%])/g, "\u00a0").replace(/« /g, "«\u00a0");
}
