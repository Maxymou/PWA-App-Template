export type Action = 'check' | 'update' | 'restart' | 'backup';

export type Operation = {
  id: string;
  action: Action;
  state: 'running' | 'succeeded' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  output: string;
};

/** Écrit par scripts/update.sh, y compris quand il est lancé à la main sur le serveur. */
export type LastUpdate = {
  state: 'running' | 'success' | 'failed' | 'rolled-back';
  message: string;
  from: string;
  to: string;
  updatedAt: string;
};

export type Container = { service: string; state: string; health: string; status: string };

export type SystemStatus = {
  backend: {
    version: string;
    revision: string;
    environment: string;
    nodeVersion: string;
    uptimeSeconds: number;
    memoryBytes: number;
  };
  database: { sizeBytes: number; users: number; sessions: number };
  host:
    | { state: 'disabled' }
    | { state: 'unreachable'; error: string }
    | { state: 'ok'; details: { containers: Container[]; lastUpdate: LastUpdate | null } };
};
