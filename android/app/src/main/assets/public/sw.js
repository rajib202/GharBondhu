/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-43e44e5a'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "a213248b66559446c28eb92f39be799e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "783d0bc130a4da296d723c4bde5b66fd"
  }, {
    "url": "pwa-192x192.png",
    "revision": "b8a1020b320e3da2d5e4200f536acf5d"
  }, {
    "url": "offline.html",
    "revision": "e246abcb3b674e22f8f749caff378b09"
  }, {
    "url": "index.html",
    "revision": "0aafdfb5533909b21d2f6f56da8cf320"
  }, {
    "url": "icon.svg",
    "revision": "f404cf6303b46c0f2bff03c2fa807afd"
  }, {
    "url": "favicon.ico",
    "revision": "ce4e4e582f75dc6801bd979cf76316c2"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "c9419394192fb1133122e7d4e8d7d764"
  }, {
    "url": "assets/web-DW6fHIDB.js",
    "revision": null
  }, {
    "url": "assets/web-D9KihCP2.js",
    "revision": null
  }, {
    "url": "assets/web-CfuQuFXN.js",
    "revision": null
  }, {
    "url": "assets/web-C8vtCMJ4.js",
    "revision": null
  }, {
    "url": "assets/web-2VrM-h7y.js",
    "revision": null
  }, {
    "url": "assets/index-DDCE6x-y.css",
    "revision": null
  }, {
    "url": "assets/index-CLrd_Qhc.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "c9419394192fb1133122e7d4e8d7d764"
  }, {
    "url": "favicon.ico",
    "revision": "ce4e4e582f75dc6801bd979cf76316c2"
  }, {
    "url": "icon.svg",
    "revision": "f404cf6303b46c0f2bff03c2fa807afd"
  }, {
    "url": "offline.html",
    "revision": "e246abcb3b674e22f8f749caff378b09"
  }, {
    "url": "pwa-192x192.png",
    "revision": "b8a1020b320e3da2d5e4200f536acf5d"
  }, {
    "url": "pwa-512x512.png",
    "revision": "783d0bc130a4da296d723c4bde5b66fd"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "a213248b66559446c28eb92f39be799e"
  }, {
    "url": "manifest.webmanifest",
    "revision": "6a0f492a45f4b89e00445d0b7addbd59"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//, /^\/uploads\//, /^\/offline\.html$/]
  }));
  workbox.registerRoute(({
    url
  }) => url.pathname.startsWith("/api/"), new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(({
    url
  }) => url.pathname.startsWith("/uploads/"), new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
