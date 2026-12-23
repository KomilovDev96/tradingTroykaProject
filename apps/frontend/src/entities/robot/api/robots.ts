import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, buildUrl, getJson, sendJson } from '../../../shared/api/httpClient';

export interface RobotInfo {
  strategy: string;
  fileName: string;
  size: number;
  enabled: boolean;
  updatedAt: number;
}

/** The same limit and file types as the server. */
export const ROBOT_MAX_BYTES = 5 * 1024 * 1024;
export const ROBOT_ACCEPT = '.mq4,.mq5,.ex4,.ex5,.zip';

const KEY = 'robots';

/** What users can download now: only the robots the super admin switched on. */
export function useRobots() {
  return useQuery({ queryKey: [KEY, 'public'], queryFn: () => getJson<{ robots: RobotInfo[] }>('/api/robots'), staleTime: 60_000 });
}

/** Super admin: every attached file, switched on or not. */
export function useAdminRobots() {
  return useQuery({ queryKey: [KEY, 'admin'], queryFn: () => getJson<{ robots: RobotInfo[] }>('/api/admin/robots') });
}

export const robotUrl = (strategy: string) => buildUrl(`/api/strategies/${strategy}/robot`);
export const adminRobotUrl = (strategy: string) => buildUrl(`/api/admin/robots/${strategy}/file`);

function useRobotMutation<TArgs>(fn: (args: TArgs) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: [KEY] }) });
}

/** The file goes as the raw request body, so it is not inflated by base64. */
export const useUploadRobot = () =>
  useRobotMutation(async ({ strategy, file }: { strategy: string; file: File }) => {
    const url = buildUrl(`/api/admin/robots/${strategy}/file`, { name: file.name });
    const res = await fetch(url, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(res.status, typeof body.error === 'string' ? body.error : undefined);
    }
  });
export const useSetRobotEnabled = () => useRobotMutation(({ strategy, enabled }: { strategy: string; enabled: boolean }) => sendJson('PATCH', `/api/admin/robots/${strategy}`, { enabled }));
export const useDeleteRobot = () => useRobotMutation((strategy: string) => sendJson('DELETE', `/api/admin/robots/${strategy}`));
