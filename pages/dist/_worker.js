// ulugame.pages.dev: Pages serves the page itself; _routes.json sends only /api/ here, on to the `ulu` Worker.
export default { fetch: (request, env) => env.ULU.fetch(request) };
