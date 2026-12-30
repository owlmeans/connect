import type { QueueAppend } from '@owlmeans/queue'

/** The producer context the part builds: its queues, and what it releases on close. */
export interface ProducerContext {
  jobs: QueueAppend['jobs']
  close: () => Promise<void>
}
