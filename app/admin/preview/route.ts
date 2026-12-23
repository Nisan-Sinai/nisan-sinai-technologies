import { previewReturnTarget } from "@/lib/preview-sign-in";

/** Passes an admin sign-in or password reset on to the preview it started from. See lib/preview-sign-in.ts. */
export function GET(request: Request) {
  return new Response(null, {
    status: 307,
    headers: {
      Location: previewReturnTarget(request.url, process.env),
      "Cache-Control": "private, no-store",
    },
  });
}
