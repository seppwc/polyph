import type * as CoreModule from "polyph";
import type { MockRuntimeFactoryPort } from "../domain/ports";
import type { ContractFuzzer } from "../domain/fuzzer";
import type { MockPolicy } from "../domain/mock-policy";
import type { SequenceRunner } from "../domain/types";
import type { TestableComponent } from "./example-runner";

export class FuzzSequenceRunnerFactory {
  constructor(
    private readonly mockPolicy: MockPolicy,
    private readonly mockRuntimeFactory: MockRuntimeFactoryPort,
    private readonly fuzzer: ContractFuzzer,
  ) {}

  create(comp: TestableComponent, coreMod: typeof CoreModule): SequenceRunner {
    return async (sequence) => {
      const firstExample = comp.examples?.[0];
      const mocks = this.mockPolicy.validate(firstExample?.mocks);
      const mocked = this.mockRuntimeFactory.create(mocks, coreMod);
      const prevCache = coreMod.getDefaultQueryCache();
      coreMod.setDefaultQueryCache(mocked.queryCache);

      const app = coreMod.mount(
        () => comp((firstExample?.props ?? {}) as Record<string, never>),
        {
          stores: firstExample?.stores,
          queryCache: mocked.queryCache,
        },
      );

      try {
        await Promise.resolve();
        await app.flush();

        let snap = app.snapshot();
        const initialViolation = this.fuzzer.findViolation(comp, snap);
        if (initialViolation !== null) {
          return {
            violationIndex: initialViolation.index,
            eventLog: app.log(),
            snapshot: snap,
          };
        }

        for (const step of sequence) {
          app.send(step.event, step.payload);
          await app.flush();
          snap = app.snapshot();
          const violation = this.fuzzer.findViolation(comp, snap);
          if (violation !== null) {
            return {
              violationIndex: violation.index,
              eventLog: app.log(),
              snapshot: snap,
            };
          }
        }

        return {
          violationIndex: null,
          eventLog: app.log(),
          snapshot: snap,
        };
      } finally {
        app.unmount();
        coreMod.setDefaultQueryCache(prevCache);
        mocked.restore();
      }
    };
  }
}
