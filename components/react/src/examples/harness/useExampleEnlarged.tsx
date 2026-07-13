import { createContext, useContext } from "react";

/**
 * True while an example is rendered in the enlarged (near-fullscreen) dialog from
 * {@link ExampleCard}. An example can read it to fill the larger area — e.g. drop a
 * fixed preview height (`h-[32rem]`) in favour of `h-full` so a big component like
 * the image editor can actually be tried out at size.
 */
const ExampleEnlargedContext = createContext(false);

export const ExampleEnlargedProvider = ExampleEnlargedContext.Provider;

export const useExampleEnlarged = (): boolean => useContext(ExampleEnlargedContext);
