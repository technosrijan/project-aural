import base from './playwright.config';
export default { ...base, testDir: 'tests/gpu', workers: 1 };
