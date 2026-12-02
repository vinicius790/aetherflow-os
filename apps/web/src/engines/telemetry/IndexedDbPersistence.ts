import type {
  CFDPresetId,
  SolverTelemetrySnapshot,
} from '@aether/shared-types';

export type AetherStoreName = 'kv_state' | 'cfd_snapshots' | 'offline_outbox';

export const AETHER_IDB_STORES: readonly AetherStoreName[] = [
  'kv_state',
  'cfd_snapshots',
  'offline_outbox',
] as const;

export interface KvStateRecord<T = unknown> {
  key: string;
  value: T;
  updatedAtIso: string;
}

export interface PersistedCfdSnapshot {
  id: string;
  presetId: CFDPresetId;
  label?: string;
  savedAtIso: string;
  /** Stored as plain array alongside typed snapshot fields for cross-runtime serialization safety */
  scalarField: number[];
  snapshot: Omit<SolverTelemetrySnapshot, 'scalarField'>;
}

export type OutboxEntryStatus = 'PENDING' | 'DISPATCHED' | 'FAILED';

export interface OfflineOutboxEntry<T = unknown> {
  id: string;
  type: string;
  payload: T;
  createdAtIso: string;
  retryCount: number;
  status: OutboxEntryStatus;
  lastError?: string;
}

export interface IndexedDbPersistenceOptions {
  dbName?: string;
  dbVersion?: number;
  forceMemoryFallback?: boolean;
}

type KeyedRecord = { key: string } | { id: string };

/**
 * Typed asynchronous IndexedDB wrapper with automatic, SSR/Node-safe in-memory Map fallback.
 * Manages `kv_state`, `cfd_snapshots`, and `offline_outbox` object stores.
 */
export class IndexedDbPersistence {
  private readonly dbName: string;
  private readonly dbVersion: number;
  private readonly forceMemoryFallback: boolean;

  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private usingMemoryFallback = false;

  private readonly memoryStores: Record<AetherStoreName, Map<string, unknown>> = {
    kv_state: new Map<string, unknown>(),
    cfd_snapshots: new Map<string, unknown>(),
    offline_outbox: new Map<string, unknown>(),
  };

  constructor(options: IndexedDbPersistenceOptions = {}) {
    this.dbName = options.dbName ?? 'aetherflow_telemetry_db';
    this.dbVersion = options.dbVersion ?? 1;
    this.forceMemoryFallback = options.forceMemoryFallback ?? false;
  }

  public isUsingMemoryFallback(): boolean {
    return this.usingMemoryFallback || this.forceMemoryFallback || !this.hasNativeIndexedDb();
  }

  private hasNativeIndexedDb(): boolean {
    return (
      !this.forceMemoryFallback &&
      typeof globalThis !== 'undefined' &&
      typeof globalThis.indexedDB !== 'undefined' &&
      globalThis.indexedDB !== null
    );
  }

  private async getDatabase(): Promise<IDBDatabase | null> {
    if (!this.hasNativeIndexedDb()) {
      this.usingMemoryFallback = true;
      return null;
    }

    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const request = globalThis.indexedDB.open(this.dbName, this.dbVersion);

        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('kv_state')) {
            db.createObjectStore('kv_state', { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains('cfd_snapshots')) {
            const snapStore = db.createObjectStore('cfd_snapshots', { keyPath: 'id' });
            snapStore.createIndex('by_preset', 'presetId', { unique: false });
          }
          if (!db.objectStoreNames.contains('offline_outbox')) {
            const outboxStore = db.createObjectStore('offline_outbox', { keyPath: 'id' });
            outboxStore.createIndex('by_status', 'status', { unique: false });
          }
        };

        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };

        request.onerror = () => {
          this.usingMemoryFallback = true;
          resolve(null);
        };

        request.onblocked = () => {
          this.usingMemoryFallback = true;
          resolve(null);
        };
      } catch {
        this.usingMemoryFallback = true;
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private extractRecordKey(store: AetherStoreName, record: KeyedRecord): string {
    if (store === 'kv_state') {
      return (record as { key: string }).key;
    }
    return (record as { id: string }).id;
  }

  private async runStoreRead<T>(
    storeName: AetherStoreName,
    op: (store: IDBObjectStore) => IDBRequest<T>,
    fallback: () => T
  ): Promise<T> {
    const db = await this.getDatabase();
    if (!db) {
      return fallback();
    }

    return new Promise<T>((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = op(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error(`IndexedDB read error on ${storeName}`));
      } catch (err) {
        this.usingMemoryFallback = true;
        resolve(fallback());
        void err;
      }
    });
  }

  private async runStoreWrite<R>(
    storeName: AetherStoreName,
    op: (store: IDBObjectStore) => IDBRequest<R>,
    fallback: () => void
  ): Promise<void> {
    const db = await this.getDatabase();
    if (!db) {
      fallback();
      return;
    }

    return new Promise<void>((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        op(store);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB write error on ${storeName}`));
        tx.onabort = () => reject(tx.error ?? new Error(`IndexedDB transaction aborted on ${storeName}`));
      } catch {
        this.usingMemoryFallback = true;
        fallback();
        resolve();
      }
    });
  }

  // --------------------------------------------------------------------------
  // Generic Store Operations
  // --------------------------------------------------------------------------

  public async getRecord<T extends KeyedRecord>(
    storeName: AetherStoreName,
    key: string
  ): Promise<T | null> {
    const result = await this.runStoreRead<T | undefined>(
      storeName,
      (store) => store.get(key) as IDBRequest<T | undefined>,
      () => this.memoryStores[storeName].get(key) as T | undefined
    );
    return result ?? null;
  }

  public async putRecord<T extends KeyedRecord>(
    storeName: AetherStoreName,
    record: T
  ): Promise<void> {
    const key = this.extractRecordKey(storeName, record);
    await this.runStoreWrite(
      storeName,
      (store) => store.put(record),
      () => {
        this.memoryStores[storeName].set(key, record);
      }
    );
  }

  public async deleteRecord(storeName: AetherStoreName, key: string): Promise<void> {
    await this.runStoreWrite(
      storeName,
      (store) => store.delete(key),
      () => {
        this.memoryStores[storeName].delete(key);
      }
    );
  }

  public async getAllRecords<T>(storeName: AetherStoreName): Promise<T[]> {
    return this.runStoreRead<T[]>(
      storeName,
      (store) => store.getAll() as IDBRequest<T[]>,
      () => Array.from(this.memoryStores[storeName].values()) as T[]
    );
  }

  public async clearStore(storeName: AetherStoreName): Promise<void> {
    await this.runStoreWrite(
      storeName,
      (store) => store.clear(),
      () => {
        this.memoryStores[storeName].clear();
      }
    );
  }

  // --------------------------------------------------------------------------
  // Store 1: kv_state
  // --------------------------------------------------------------------------

  public async getKv<T = unknown>(key: string): Promise<T | null> {
    const rec = await this.getRecord<KvStateRecord<T>>('kv_state', key);
    return rec ? rec.value : null;
  }

  public async setKv<T = unknown>(key: string, value: T): Promise<void> {
    const record: KvStateRecord<T> = {
      key,
      value,
      updatedAtIso: new Date().toISOString(),
    };
    await this.putRecord('kv_state', record);
  }

  public async deleteKv(key: string): Promise<void> {
    await this.deleteRecord('kv_state', key);
  }

  // --------------------------------------------------------------------------
  // Store 2: cfd_snapshots
  // --------------------------------------------------------------------------

  public async saveSnapshot(
    presetId: CFDPresetId,
    snapshot: SolverTelemetrySnapshot,
    options?: { id?: string; label?: string }
  ): Promise<PersistedCfdSnapshot> {
    const { scalarField, ...rest } = snapshot;
    const record: PersistedCfdSnapshot = {
      id: options?.id ?? `snap-${presetId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      presetId,
      label: options?.label,
      savedAtIso: new Date().toISOString(),
      scalarField: Array.from(scalarField),
      snapshot: {
        ...rest,
        stats: { ...rest.stats },
        residualHistory: rest.residualHistory.map((sample) => ({ ...sample })),
      },
    };
    await this.putRecord('cfd_snapshots', record);
    return record;
  }

  public async getSnapshot(id: string): Promise<PersistedCfdSnapshot | null> {
    return this.getRecord<PersistedCfdSnapshot>('cfd_snapshots', id);
  }

  public async listSnapshots(presetId?: CFDPresetId): Promise<PersistedCfdSnapshot[]> {
    const all = await this.getAllRecords<PersistedCfdSnapshot>('cfd_snapshots');
    const filtered = presetId ? all.filter((s) => s.presetId === presetId) : all;
    return filtered.sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
  }

  public async deleteSnapshot(id: string): Promise<void> {
    await this.deleteRecord('cfd_snapshots', id);
  }

  public static hydrateSolverSnapshot(persisted: PersistedCfdSnapshot): SolverTelemetrySnapshot {
    return {
      ...persisted.snapshot,
      scalarField: Float64Array.from(persisted.scalarField),
    };
  }

  // --------------------------------------------------------------------------
  // Store 3: offline_outbox
  // --------------------------------------------------------------------------

  public async enqueueOutbox<T = unknown>(
    type: string,
    payload: T,
    id?: string
  ): Promise<OfflineOutboxEntry<T>> {
    const entry: OfflineOutboxEntry<T> = {
      id: id ?? `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      payload,
      createdAtIso: new Date().toISOString(),
      retryCount: 0,
      status: 'PENDING',
    };
    await this.putRecord('offline_outbox', entry);
    return entry;
  }

  public async listOutbox(status?: OutboxEntryStatus): Promise<OfflineOutboxEntry[]> {
    const all = await this.getAllRecords<OfflineOutboxEntry>('offline_outbox');
    const filtered = status ? all.filter((e) => e.status === status) : all;
    return filtered.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  }

  public async updateOutboxStatus(
    id: string,
    status: OutboxEntryStatus,
    options?: { incrementRetry?: boolean; lastError?: string }
  ): Promise<OfflineOutboxEntry | null> {
    const existing = await this.getRecord<OfflineOutboxEntry>('offline_outbox', id);
    if (!existing) return null;

    const updated: OfflineOutboxEntry = {
      ...existing,
      status,
      retryCount: options?.incrementRetry ? existing.retryCount + 1 : existing.retryCount,
      lastError: options?.lastError ?? existing.lastError,
    };
    await this.putRecord('offline_outbox', updated);
    return updated;
  }

  public async removeOutbox(id: string): Promise<void> {
    await this.deleteRecord('offline_outbox', id);
  }

  public async close(): Promise<void> {
    if (this.dbPromise) {
      const db = await this.dbPromise;
      db?.close();
      this.dbPromise = null;
    }
  }
}
