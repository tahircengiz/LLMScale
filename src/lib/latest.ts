// Overlapping requests, of which only the newest may answer. A slow Hub reply to
// a model someone has already moved on from used to land on top of their new choice.

export interface Latest {
  /** Start a request. The returned check says whether it is still the newest one. */
  begin(): () => boolean;
  /** Something newer than any running request was chosen without one. */
  cancel(): void;
}

export function latest(): Latest {
  let newest = 0;
  return {
    begin() {
      const id = ++newest;
      return () => id === newest;
    },
    cancel() {
      newest++;
    },
  };
}

/** The model on screen: a page's opening read and its picker compete for the same
 *  place, and one page is mounted at a time, so they share one. */
export const modelRequest = latest();
