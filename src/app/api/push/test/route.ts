import { sendTest } from "@/lib/api/push-handlers";
export const dynamic = "force-dynamic";
export const POST = (req: Request) => sendTest(req);
