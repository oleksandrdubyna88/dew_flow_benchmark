// What the two verbs of the published registry share (plan §6.5): the exit codes and the one way a refusal is said.
export const EXIT = Object.freeze({ done: 0, config: 4, failed: 5 });

/** Says `published: <reason>` and answers the refusal's exit code. */
export const refused = (io, reason) => { io.say(`published: ${reason}`); return EXIT.config; };
