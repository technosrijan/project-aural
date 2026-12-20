/// <reference lib="webworker" />
import { bakeMap } from './worldDef';

// Bakes the world's per-vertex light off the main thread and sends back just the light array.
self.onmessage = () => {
  const w = bakeMap();
  (self as unknown as Worker).postMessage({ light: w.light, vertexCount: w.vertexCount, ms: w.ms }, [w.light.buffer]);
};
// listening now (the map has been fetched): ask for the bake
(self as unknown as Worker).postMessage('ready');
