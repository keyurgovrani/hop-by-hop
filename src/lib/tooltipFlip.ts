// A term's tooltip opens to the right of the term. It flips to open leftwards when the right edge of the viewport would cut it off.
export function shouldFlipTip({ left, tipWidth, viewportWidth }: { left: number; tipWidth: number; viewportWidth: number }): boolean {
  return left + tipWidth > viewportWidth;
}
