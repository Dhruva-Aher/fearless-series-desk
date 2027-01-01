import {
  searchRepairs,
  type CounterfactualWorkerRequest,
} from "@/lib/coaching/search";

self.addEventListener("message", (event: MessageEvent<CounterfactualWorkerRequest>) => {
  self.postMessage(searchRepairs(event.data));
});
