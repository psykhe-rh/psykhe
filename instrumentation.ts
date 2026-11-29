// Runs once at server boot: refund orphan holds, start the deposit watcher, the media balance guard and the purge.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { releaseOrphanHolds } = await import("./lib/billing");
  const released = releaseOrphanHolds(); // before any new call can start
  if (released) console.log(`[billing] released ${released} hold(s) left open by the last run`);
  const { startChainWatcher } = await import("./lib/chain");
  startChainWatcher();
  if (process.env.KIE_API_KEY) {
    const { refreshKieCredits } = await import("./lib/kie");
    void refreshKieCredits();
    setInterval(() => void refreshKieCredits(), 5 * 60_000).unref();
  }
  if (process.env.NVIDIA_API_KEY && process.env.MOCK_UPSTREAM !== "1") {
    const { probeChatModels } = await import("./lib/nvidia");
    const { MODELS } = await import("./lib/models");
    const run = () => probeChatModels(MODELS).catch((e) => console.error("[probe]", e));
    setTimeout(run, 3000).unref();
    setInterval(run, 10 * 60_000).unref();
  }
  const { purgeOldCalls } = await import("./lib/db");
  purgeOldCalls();
  setInterval(() => { try { purgeOldCalls(); } catch (e) { console.error("[purge]", e); } }, 3600_000).unref();
}
