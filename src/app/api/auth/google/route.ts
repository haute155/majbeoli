import { startGoogleLogin } from "@/server/auth/handlers";
import { authRoute } from "@/server/auth/route";

export const GET = authRoute((_request, context) => startGoogleLogin(context));
