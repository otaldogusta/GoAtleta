import { fieldScrollOffset } from "../keyboard-field-scroll";

describe("Android focus scrolling", () => {
  it("reveals the entire box with enough space before the bottom of the form", () => {
    expect(fieldScrollOffset(350, 60, 30, 350, 8)).toBe(68);
  });

  it("leaves the scroll position when the box already fits", () => {
    expect(fieldScrollOffset(150, 60, 30, 350, 8)).toBe(30);
  });

  it("reveals a box above the current viewport", () => {
    expect(fieldScrollOffset(40, 60, 80, 350, 8)).toBe(32);
  });

  it("never scrolls above the start of the content", () => {
    expect(fieldScrollOffset(3, 60, 80, 350, 8)).toBe(0);
  });

  it("reduces the margin to fit a box that is almost as tall as the viewport", () => {
    expect(fieldScrollOffset(150, 95, 20, 100, 8)).toBe(147.5);
  });

  it("keeps the start of a multiline box visible when the entire box cannot fit", () => {
    expect(fieldScrollOffset(150, 180, 20, 100, 8)).toBe(142);
  });
});
