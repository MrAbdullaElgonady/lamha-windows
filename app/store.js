/* لمحة — تخزين الصور محليًا (IndexedDB) */
(function (global) {
  'use strict';
  var DB_NAME = 'lamha-db', STORE = 'shots', dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          var s = db.createObjectStore(STORE, { keyPath: 'id' });
          s.createIndex('ts', 'ts');
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbp;
  }

  function tx(mode) {
    return open().then(function (db) { return db.transaction(STORE, mode).objectStore(STORE); });
  }

  function add(shot) {
    return tx('readwrite').then(function (s) {
      return new Promise(function (res, rej) {
        var r = s.put(shot);
        r.onsuccess = function () { res(shot); };
        r.onerror = function () { rej(r.error); };
      });
    });
  }

  function all() {
    return tx('readonly').then(function (s) {
      return new Promise(function (res, rej) {
        var out = [];
        var r = s.openCursor();
        r.onsuccess = function () {
          var c = r.result;
          if (c) { out.push(c.value); c.continue(); }
          else { out.sort(function (a, b) { return b.ts - a.ts; }); res(out); }
        };
        r.onerror = function () { rej(r.error); };
      });
    });
  }

  function get(id) {
    return tx('readonly').then(function (s) {
      return new Promise(function (res, rej) {
        var r = s.get(id);
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
    });
  }

  function del(id) {
    return tx('readwrite').then(function (s) {
      return new Promise(function (res, rej) {
        var r = s.delete(id);
        r.onsuccess = function () { res(true); };
        r.onerror = function () { rej(r.error); };
      });
    });
  }

  global.LamhaStore = { add: add, all: all, get: get, del: del };
})(window);
