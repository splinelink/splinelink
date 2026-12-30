/** The port and address of the built site under test. `npm run e2e:split` gives each half a port of its own. */
export const PORT = Number(process.env.E2E_PORT ?? 4173);
export const BASE = `http://127.0.0.1:${PORT}/`;
