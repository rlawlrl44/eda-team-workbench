const databaseName = "eda-portfolio";
const viewStore = "workspace-view";
const fileStore = "workspace-csv";
const writes = new Map();
let connection;

function openDatabase() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(viewStore);
        request.result.createObjectStore(fileStore);
      };
      request.onblocked = () => reject(new Error("브라우저에 저장 공간을 열 수 없어요."));
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

function completed(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error ?? new Error("작업을 저장하지 못했어요."));
  });
}

async function packCsv(file) {
  if (!file || file.size < 1024 * 1024 || typeof CompressionStream !== "function") return file;
  const compressed = await new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  if (compressed.size >= file.size) return file;
  return { compressed, name: file.name, type: file.type, lastModified: file.lastModified };
}

async function unpackCsv(file) {
  if (!file?.compressed) return file ?? null;
  const content = await new Response(file.compressed.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
  return new File([content], file.name, { type: file.type, lastModified: file.lastModified });
}

export async function readWorkspace(key) {
  const db = await openDatabase();
  const transaction = db.transaction([viewStore, fileStore], "readonly");
  const finished = completed(transaction);
  const saved = transaction.objectStore(viewStore).get(key);
  const csv = transaction.objectStore(fileStore).get(key);
  await finished;
  if (!saved.result) return null;
  if (saved.result.sourceId && !csv.result) throw new Error("저장된 CSV를 읽을 수 없어요.");
  return { ...saved.result, file: await unpackCsv(csv.result) };
}

async function commitWorkspace(key, record, replaceFile) {
  const { file, ...settings } = record;
  const packed = replaceFile ? await packCsv(file) : null;
  const db = await openDatabase();
  const stores = replaceFile ? [viewStore, fileStore] : [viewStore];
  const transaction = db.transaction(stores, "readwrite");
  const finished = completed(transaction);
  const views = transaction.objectStore(viewStore);
  let sourceChanged = false;
  if (replaceFile) {
    views.put(settings, key);
    const files = transaction.objectStore(fileStore);
    if (packed) files.put(packed, key);
    else files.delete(key);
  } else {
    const stored = views.get(key);
    stored.onsuccess = () => {
      if ((stored.result?.sourceId ?? null) !== settings.sourceId) {
        sourceChanged = true;
        transaction.abort();
        return;
      }
      views.put(settings, key);
    };
  }
  try {
    await finished;
  } catch (error) {
    if (sourceChanged) throw new Error("저장된 CSV와 현재 CSV가 달라요.");
    throw error;
  }
}

export function writeWorkspace(key, record, replaceFile) {
  const previous = writes.get(key) ?? Promise.resolve();
  const write = previous.catch(() => {}).then(() => commitWorkspace(key, record, replaceFile));
  writes.set(key, write);
  const forget = () => {
    if (writes.get(key) === write) writes.delete(key);
  };
  write.then(forget, forget);
  return write;
}
