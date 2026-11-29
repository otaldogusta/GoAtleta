import { handleUnitPlaces } from "./handler.ts";

Deno.serve(req => handleUnitPlaces(req));
