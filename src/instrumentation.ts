export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return
  const { syncRegistration } = await import("./lib/event-management")
  const tick = async () => {
    try {
      await syncRegistration()
    } catch (error) {
      console.error("Registration schedule failed", error)
    } finally {
      setTimeout(tick, 30000).unref()
    }
  }
  setTimeout(tick, 1000).unref()
}
