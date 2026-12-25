import { splitTagged, stripTags } from "./tagged-text";

describe("splitTagged", () => {
  it("cuts a sentence at its tags and keeps their names", () => {
    expect(
      splitTagged("Si un compte existe avec <b>lea@exemple.ch</b>, tu vas"),
    ).toEqual([
      { tag: null, text: "Si un compte existe avec " },
      { tag: "b", text: "lea@exemple.ch" },
      { tag: null, text: ", tu vas" },
    ]);
  });

  it("handles two different tags and a sentence that ends on one", () => {
    expect(
      splitTagged("nos <terms>CGU</terms> et notre <privacy>charte</privacy>"),
    ).toEqual([
      { tag: null, text: "nos " },
      { tag: "terms", text: "CGU" },
      { tag: null, text: " et notre " },
      { tag: "privacy", text: "charte" },
    ]);
  });

  it("closes each tag at its own end when the same tag comes twice", () => {
    expect(splitTagged("<b>un</b> puis <b>deux</b>")).toEqual([
      { tag: "b", text: "un" },
      { tag: null, text: " puis " },
      { tag: "b", text: "deux" },
    ]);
  });

  it("returns plain text untouched", () => {
    expect(splitTagged("Rien à marquer")).toEqual([
      { tag: null, text: "Rien à marquer" },
    ]);
  });
});

describe("stripTags", () => {
  it("leaves only the words", () => {
    expect(stripTags("avec <b>lea@exemple.ch</b>.")).toBe(
      "avec lea@exemple.ch.",
    );
  });
});
