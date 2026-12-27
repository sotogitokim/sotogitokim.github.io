import { adminEndpoint } from "../_shared/auth.ts";
Deno.serve(adminEndpoint(() => Response.json({ admin: true })));
