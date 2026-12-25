import type { ComponentRuntimeRecord } from "../registry/registry";

/** Throws if any component's `contract.never` predicate matches the app. */
export function assertContracts<Snapshot>(
  components: ReadonlySet<ComponentRuntimeRecord>,
  takeSnapshot: () => Snapshot,
): void {
  const constrained = Array.from(components).filter(
    ({ contract }) => (contract?.never?.length ?? 0) > 0,
  );
  if (constrained.length === 0) return;

  const snapshot = takeSnapshot();
  for (const { name, contract } of constrained) {
    const violated = contract!.never!.findIndex((isForbidden) =>
      isForbidden(snapshot),
    );
    if (violated !== -1) {
      throw new Error(
        `POLYPH_CONTRACT: Component "${name}" violated contract.never[${violated}].`,
      );
    }
  }
}
