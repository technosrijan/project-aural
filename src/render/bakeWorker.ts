/// <reference lib="webworker" />

// Bakes the world's per-vertex light off the main thread and sends back just the light array.
// The map loads with a top-level await, so the handler goes in first and the map code is
// imported inside it: a message that arrives while the map is still loading isn't lost.
const ready = import('./worldDef');
self.onmessage = async () => {
  const { bakeMap } = await ready;
  const w = bakeMap();
  (self as unknown as Worker).postMessage({ light: w.light, vertexCount: w.vertexCount, ms: w.ms }, [w.light.buffer]);
};
// listening now (the map has been fetched): ask for the bake
(self as unknown as Worker).postMessage('ready');
