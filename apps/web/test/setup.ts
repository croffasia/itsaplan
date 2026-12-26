// Set outright: a parallel worker loads the local .env, whose API_URL would win over a default.
process.env.API_URL = 'http://api.test';

// better-auth removes its window listeners a second after the last reader of the session
// unmounts. The test has removed its window by then, and the error fails whichever test runs
// next. These stand in for the objects that listen, so there is nothing to remove.
const listensToNothing = { subscribe: () => () => {}, setup: () => () => {} };
Object.assign(globalThis, {
  [Symbol.for('better-auth:broadcast-channel')]: { ...listensToNothing, post() {} },
  [Symbol.for('better-auth:focus-manager')]: listensToNothing,
  [Symbol.for('better-auth:online-manager')]: { ...listensToNothing, isOnline: true },
});
