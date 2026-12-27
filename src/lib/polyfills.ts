// Runtime polyfills required by @opencode/client's shared event stream
// (Promise.withResolvers — ES2024; missing in Node 20 and older browsers).
// Imported first from main.tsx so it lands before any subscribe() call.

interface WithResolversResult<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

const promiseCtor = Promise as PromiseConstructor & {
  withResolvers?: <T>() => WithResolversResult<T>;
};

if (typeof promiseCtor.withResolvers !== 'function') {
  promiseCtor.withResolvers = function withResolvers<T>(): WithResolversResult<T> {
    let resolve!: WithResolversResult<T>['resolve'];
    let reject!: WithResolversResult<T>['reject'];
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

export {};
