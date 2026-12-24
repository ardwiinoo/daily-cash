/**
 * True for the real deployment. The end-to-end suite runs the production build over plain http on
 * localhost and sets KAS_E2E=1 to accept an http Origin; the deployment never sets it.
 */
export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production" && env.KAS_E2E !== "1";
}
