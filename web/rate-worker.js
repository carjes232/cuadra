import { fetchRate } from "./daily-rate.js";

// A short-lived worker is the only context allowed to reach the rate service.
self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await fetchRate(data));
  } catch {
    self.postMessage(null);
  }
};
