// 截圖暫存：用 IndexedDB 存 Blob（chrome.storage.local 有 ~10MB 上限，長頁面 PNG 一定爆）。
// 只喺 popup 同 viewer 兩個擴充功能頁面使用，唔會注入任何網頁。
const GFP_STORE = (() => {
  const open = () => new Promise((resolve, reject) => {
    const rq = indexedDB.open("gofullpage-pro-clean", 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore("captures");
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction("captures", mode);
      const req = fn(t.objectStore("captures"));
      t.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
      t.onerror = t.onabort = () => { db.close(); reject(t.error || new Error("IndexedDB 失敗")); };
    });
  };
  return {
    save: (record) => run("readwrite", (s) => s.put(record, "last")),
    load: () => run("readonly", (s) => s.get("last"))
  };
})();
