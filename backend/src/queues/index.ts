import { Queue, FlowProducer } from 'bullmq';
import { bullmqRedis } from '../lib/redis.js';

let anchorTasksQueue: Queue;
let legendMergeQueue: Queue;
let contextUpdatesQueue: Queue;
let flowProducer: FlowProducer;

export async function getQueues() {
  if (!anchorTasksQueue) {
    anchorTasksQueue = new Queue('anchor-tasks', { connection: bullmqRedis });
    legendMergeQueue = new Queue('legend-merge', { connection: bullmqRedis });
    contextUpdatesQueue = new Queue('context-updates', { connection: bullmqRedis });
    flowProducer = new FlowProducer({ connection: bullmqRedis });
  }
  return { anchorTasksQueue, legendMergeQueue, contextUpdatesQueue, flowProducer };
}

export async function closeQueues(): Promise<void> {
  await anchorTasksQueue?.close();
  await legendMergeQueue?.close();
  await contextUpdatesQueue?.close();
  await flowProducer?.close();
}
