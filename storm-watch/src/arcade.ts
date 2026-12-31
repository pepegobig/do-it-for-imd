// What the arcade hears. It counts coins and tasks again by its own rules and pays them. Outside the arcade nobody listens.
export function report(what: "start" | "coin" | "task" | "end") { if (window.parent !== window) window.parent.postMessage({ playToEarn: what, n: 1 }, "*"); }
