import { withUser } from "@/server/auth/handlers";
import { authRoute } from "@/server/auth/route";

export const GET = authRoute((request, context) =>
  withUser(request, context, (user) =>
    Response.json(user, { headers: { "Cache-Control": "no-store" } }),
  ),
);
