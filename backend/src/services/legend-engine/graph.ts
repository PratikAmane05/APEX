export interface GraphTask {
  id: string;
  status: string;
  dependsOn?: string[] | null;
  depends_on?: string[];
}

/** Returns a cycle path if the depends_on graph is cyclic, otherwise null. */
export function detectCycle(tasks: GraphTask[]): string[] | null {
  const ids = new Set(tasks.map((t) => t.id));
  const adj = new Map(
    tasks.map((t) => [t.id, (t.depends_on ?? []).filter((d) => ids.has(d))]),
  );
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];

  function dfs(node: string): string[] | null {
    if (visiting.has(node)) {
      const start = stack.indexOf(node);
      return [...stack.slice(start), node];
    }
    if (visited.has(node)) return null;
    visiting.add(node);
    stack.push(node);
    for (const dep of adj.get(node) ?? []) {
      const cycle = dfs(dep);
      if (cycle) return cycle;
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
    return null;
  }

  for (const task of tasks) {
    const cycle = dfs(task.id);
    if (cycle) return cycle;
  }
  return null;
}

/** Pending tasks whose every dependency is `done`. */
export function selectReadyTaskIds(tasks: GraphTask[]): string[] {
  const status = new Map(tasks.map((t) => [t.id, t.status]));
  return tasks
    .filter((t) => {
      if (t.status !== 'pending') return false;
      const deps = t.dependsOn ?? [];
      return deps.every((d) => status.get(d) === 'done');
    })
    .map((t) => t.id);
}

/** Pending tasks blocked by a failed or skipped dependency (direct or transitive). */
export function selectSkipTaskIds(tasks: GraphTask[]): string[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const skip = new Set<string>();

  function blocked(id: string, seen = new Set<string>()): boolean {
    if (skip.has(id)) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    const task = byId.get(id);
    if (!task) return false;
    if (task.status === 'failed' || task.status === 'skipped') return true;
    return (task.dependsOn ?? []).some((d) => blocked(d, seen));
  }

  for (const task of tasks) {
    if (task.status === 'pending' && blocked(task.id)) skip.add(task.id);
  }
  return [...skip];
}
