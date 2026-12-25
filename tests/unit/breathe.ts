import { afterEach } from 'vitest';

// The map tests are one long sum after another. Without a pause between them the worker can't answer the test
// runner for a minute on a slow machine, and the runner then calls the whole run failed though every test passed.
afterEach(() => new Promise((done) => setTimeout(done, 0)));
