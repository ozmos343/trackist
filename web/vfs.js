// IndexedDB Virtual Filesystem for Tracker Songs and User Files
// Schema designed for local persistence and future remote synchronization

const DB_NAME = 'TrackerVirtualFS';
const DB_VERSION = 1;
const STORE_NAME = 'files';

export class VirtualFS {
  constructor() {
    this.db = null;
    this.initPromise = null;
  }

  async init() {
    if (this.db) return this.db;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          // Future sync note: schema includes stable 'id', 'path', 'format', and 'modifiedAt'
          // allowing a future sync layer to map virtual paths to remote backend storage.
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'path' });
          store.createIndex('id', 'id', { unique: true });
          store.createIndex('modifiedAt', 'modifiedAt', { unique: false });
          store.createIndex('format', 'format', { unique: false });
        }
      };

      request.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(this.db);
      };

      request.onerror = (e) => {
        console.error('VirtualFS IndexedDB open error:', e.target.error);
        reject(e.target.error);
      };
    });

    return this.initPromise;
  }

  async saveFile(filePath, uint8Array, meta = {}) {
    await this.init();
    const normalizedPath = this.normalizePath(filePath);
    const fileName = normalizedPath.split('/').pop();
    const ext = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : 'xrns';

    const record = {
      id: meta.id || `file_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      path: normalizedPath,
      name: fileName,
      format: ext,
      size: uint8Array.byteLength,
      modifiedAt: new Date().toISOString(),
      createdAt: meta.createdAt || new Date().toISOString(),
      title: meta.title || fileName,
      artist: meta.artist || 'User',
      data: uint8Array.buffer.slice(uint8Array.byteOffset, uint8Array.byteOffset + uint8Array.byteLength)
    };

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);

      req.onsuccess = () => resolve(record);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async readFile(filePath) {
    await this.init();
    const normalizedPath = this.normalizePath(filePath);

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_NAME], 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(normalizedPath);

      req.onsuccess = () => {
        const record = req.result;
        if (!record) {
          resolve(null);
          return;
        }
        resolve({
          ...record,
          bytes: new Uint8Array(record.data)
        });
      };
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async fileExists(filePath) {
    await this.init();
    const normalizedPath = this.normalizePath(filePath);

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_NAME], 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.count(normalizedPath);

      req.onsuccess = () => resolve(req.result > 0);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async deleteFile(filePath) {
    await this.init();
    const normalizedPath = this.normalizePath(filePath);

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(normalizedPath);

      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async renameFile(oldPath, newPath) {
    await this.init();
    const normOld = this.normalizePath(oldPath);
    const normNew = this.normalizePath(newPath);

    const existing = await this.readFile(normOld);
    if (!existing) {
      throw new Error(`File not found: ${normOld}`);
    }

    // Delete old path first to avoid unique constraint collision on 'id' index
    await this.deleteFile(normOld);

    const newFileName = normNew.split('/').pop();

    try {
      await this.saveFile(normNew, existing.bytes, {
        id: existing.id,
        createdAt: existing.createdAt,
        title: newFileName,
        artist: existing.artist
      });
    } catch (err) {
      // Restore old file if saving new path fails
      await this.saveFile(normOld, existing.bytes, {
        id: existing.id,
        createdAt: existing.createdAt,
        title: existing.title,
        artist: existing.artist
      });
      throw err;
    }

    return true;
  }

  async listFiles() {
    await this.init();

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_NAME], 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        const records = (req.result || []).map(r => ({
          id: r.id,
          path: r.path,
          name: r.name,
          format: r.format,
          size: r.size,
          modifiedAt: r.modifiedAt,
          createdAt: r.createdAt,
          title: r.title,
          artist: r.artist
        }));
        resolve(records);
      };
      req.onerror = (e) => reject(e.target.error);
    });
  }

  normalizePath(p) {
    let cleaned = (p || '').replace(/\\/g, '/').trim();
    if (!cleaned.startsWith('/')) cleaned = '/' + cleaned;
    // Remove trailing slash unless root
    if (cleaned.length > 1 && cleaned.endsWith('/')) {
      cleaned = cleaned.slice(0, -1);
    }
    return cleaned;
  }
}

export const vfs = new VirtualFS();
