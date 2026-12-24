import { finishGoogleLogin } from "@/server/auth/handlers";
import { authRoute } from "@/server/auth/route";

export const GET = authRoute(finishGoogleLogin);
