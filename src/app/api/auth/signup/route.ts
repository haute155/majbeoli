import { signUp } from "@/server/auth/handlers";
import { authRoute } from "@/server/auth/route";

export const POST = authRoute(signUp);
